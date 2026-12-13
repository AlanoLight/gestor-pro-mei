'use strict';

const {randomUUID}=require('node:crypto');
const OFFER='trial7-v1';
const PRICE=59.90;
const TRIAL_MS=7*24*60*60*1000;
const RECONCILE_WAIT_MS=5*60*1000;
const ATTEMPT_MIN_AGE_MS=15*60*1000;
const millis=value=>{
  const parsed=typeof value?.toMillis==='function' ? value.toMillis() : typeof value==='number' ? value : value ? Date.parse(value) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
};
const validId=value=>typeof value==='string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value);

function nextMonth(value){
  const date=new Date(value);
  const day=date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth()+1);
  const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  date.setUTCDate(Math.min(day,last));
  return date.getTime();
}

function createBillingV2({db,provider,FieldValue,Timestamp,config,HttpsError}){
  const fail=(code,message)=>{throw new HttpsError(code,message);};
  const settings=()=>typeof config==='function' ? config() : config;
  function configured(requireEnabled=false){
    const c=settings() || {};
    if((requireEnabled && (c.enabled!==true || !c.publicKey)) || !validId(c.planId) || !String(c.collectorId||'') || (c.liveMode!==false && !(c.liveMode===true && /^APP_USR-[a-zA-Z0-9_-]+$/.test(c.publicKey))))
      fail('failed-precondition','Assinatura com cartao indisponivel. Consulte o suporte.');
    return c;
  }
  function auth(request){
    const uid=request?.auth?.uid;
    if(!validId(uid)) fail('unauthenticated','Entre na sua conta para continuar.');
    return uid;
  }
  function modern(data){
    if(data?.schemaVersion!==1 || data?.assinatura?.versao!==2 || data.assinatura.oferta!==OFFER)
      fail('failed-precondition','Esta conta precisa de migracao assistida antes de aderir a nova oferta.');
    return data.assinatura;
  }
  const user=uid=>db.collection('usuarios').doc(uid);
  const stamp=ms=>Timestamp.fromMillis(ms);
  function recurring(r){
    return r && r.frequency===1 && r.frequency_type==='months' && Number(r.transaction_amount)===PRICE && r.currency_id==='BRL';
  }
  function seller(object,c,requireMode=true){
    return String(object.collector_id)===String(c.collectorId) && ((!requireMode && object.live_mode===undefined) || object.live_mode===c.liveMode);
  }
  async function validatePlan(c){
    const plan=await provider.get(`/preapproval_plan/${encodeURIComponent(c.planId)}`);
    const trial=plan?.auto_recurring?.free_trial;
    const methods=plan?.payment_methods_allowed?.payment_types;
    if(plan?.status!=='active' || String(plan.id)!==c.planId || !recurring(plan.auto_recurring) || trial?.frequency!==7 || trial?.frequency_type!=='days'
      || String(plan.collector_id)!==String(c.collectorId) || (plan.live_mode!==undefined && plan.live_mode!==c.liveMode)
      || !Array.isArray(methods) || methods.length!==1 || methods[0]?.id!=='credit_card')
      fail('failed-precondition','O plano do provedor nao corresponde a oferta de 7 dias e R$ 59,90 mensais.');
    return plan;
  }
  function validateSubscription(sub,id,uid,c){
    if(String(sub?.id)!==id || sub.external_reference!==uid || sub.preapproval_plan_id!==c.planId || !seller(sub,c,false) || !recurring(sub.auto_recurring))
      fail('failed-precondition','A assinatura retornada pelo provedor nao corresponde a esta conta ou oferta.');
  }
  function publicState(a){
    return {oferta:OFFER,plano:a.plano,status:a.mpStatus||'pending',testeTerminaEm:millis(a.testeTerminaEm)||null,acessoAte:millis(a.acessoAte)||null};
  }
  async function getOffer(request){
    auth(request);
    const c=settings()||{};
    try{configured(true);}catch{ return {enabled:false,offerVersion:OFFER,price:PRICE,moeda:'BRL',trialDays:7}; }
    await validatePlan(c);
    return {enabled:true,publicKey:c.publicKey,offerVersion:OFFER,price:PRICE,moeda:'BRL',trialDays:7,liveMode:c.liveMode};
  }
  async function syncPreapproval(id){
    const c=configured();
    if(!validId(id)) fail('invalid-argument','Identificador invalido.');
    const sub=await provider.get(`/preapproval/${encodeURIComponent(id)}`);
    const uid=sub?.external_reference;
    if(!validId(uid)) return {ignored:true};
    validateSubscription(sub,id,uid,c);
    return db.runTransaction(async tx=>{
      const ref=user(uid), snap=await tx.get(ref), data=snap.data();
      if(!snap.exists || data?.assinatura?.versao!==2 || data.assinatura.mpPreapprovalId!==id) return {ignored:true};
      const a=modern(data);
      const updates={'assinatura.atualizadoEm':FieldValue.serverTimestamp()};
      // A cancelled contract is terminal; an older authorization event cannot reopen it.
      if(a.mpStatus!=='cancelled') updates['assinatura.mpStatus']=sub.status;
      if(sub.status==='authorized' && !a.testeIniciadoEm && !a.cancelamentoSolicitadoEm && a.mpStatus!=='cancelled'){
        const start=millis(a.autorizacaoInicialEm), end=start+TRIAL_MS;
        const first=millis(a.primeiraCobrancaPrevistaEm);
        if(!start || !sub.card_id || !first || first<end){
          updates['assinatura.reconciliacaoNecessaria']=true;
          updates['assinatura.mpStatus']='reconciliation_required';
          tx.update(ref,updates);
          return {reconciliacaoNecessaria:true,plano:a.plano};
        }
        Object.assign(updates,{'assinatura.plano':'teste','assinatura.testeIniciadoEm':stamp(start),'assinatura.testeTerminaEm':stamp(end),'assinatura.checkoutEstado':'confirmed'});
      }
      tx.update(ref,updates);
      const next={...a};
      for(const [key,value] of Object.entries(updates)) next[key.slice(11)]=value;
      return publicState(next);
    });
  }
  async function activate(request){
    const uid=auth(request), c=configured(true), input=request.data||{};
    if(input.aceite!==OFFER || !validId(input.cardTokenId) || typeof input.payerEmail!=='string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.payerEmail) || input.payerEmail.length>254)
      fail('invalid-argument','Informe o cartao tokenizado, e-mail do pagador e aceite da oferta.');
    await validatePlan(c);
    const ref=user(uid), attempt=randomUUID();
    const result=await db.runTransaction(async tx=>{
      const snap=await tx.get(ref), a=modern(snap.data());
      if(a.mpPreapprovalId) return {existing:a.mpPreapprovalId};
      if(a.checkoutTentativaId || a.testeIniciadoEm) fail('failed-precondition','Existe uma tentativa em conciliacao. Contate o suporte antes de tentar novamente.');
      if(a.plano!=='aguardando_cartao') fail('failed-precondition','Esta conta nao esta aguardando ativacao.');
      tx.update(ref,{'assinatura.checkoutTentativaId':attempt,'assinatura.checkoutEstado':'creating','assinatura.checkoutIniciadoEm':stamp(Date.now()),'assinatura.checkoutPayerEmail':input.payerEmail.trim().toLowerCase(),'assinatura.aceite':OFFER,'assinatura.aceiteEm':FieldValue.serverTimestamp()});
      return {};
    });
    if(result.existing) return syncPreapproval(result.existing);
    // Persisted attempt is never cleared on an ambiguous provider or database failure.
    let sub;
    try{
      sub=await provider.post('/preapproval',{preapproval_plan_id:c.planId,external_reference:uid,payer_email:input.payerEmail,card_token_id:input.cardTokenId,status:'authorized'},attempt);
    }catch(error){
      if(error?.ambiguous===false){
        await db.runTransaction(async tx=>{
          const snap=await tx.get(ref), a=snap.data()?.assinatura;
          if(a?.checkoutTentativaId===attempt && !a.mpPreapprovalId) tx.update(ref,{
            'assinatura.checkoutTentativaId':FieldValue.delete(),'assinatura.checkoutEstado':FieldValue.delete(),
            'assinatura.checkoutIniciadoEm':FieldValue.delete(),'assinatura.checkoutPayerEmail':FieldValue.delete(),
            'assinatura.reconciliacaoNecessaria':FieldValue.delete()
          });
        });
        fail('invalid-argument','O Mercado Pago recusou os dados. Confira o cartao e tente novamente.');
      }
      await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(snap.data()?.assinatura?.checkoutTentativaId===attempt)tx.update(ref,{'assinatura.reconciliacaoNecessaria':true});});
      fail('unavailable','Nao foi possivel confirmar a ativacao. A tentativa foi preservada para conciliacao; use Verificar tentativa.');
    }
    try{
      if(!validId(sub?.id)) fail('internal','O provedor nao retornou o identificador da assinatura.');
      validateSubscription(sub,sub.id,uid,c);
      await db.runTransaction(async tx=>{
        const snap=await tx.get(ref), a=modern(snap.data());
        if(a.checkoutTentativaId!==attempt) fail('aborted','Tentativa divergente. Contate o suporte.');
        const updates={'assinatura.mpPreapprovalId':sub.id,'assinatura.provedor':'mercadopago','assinatura.checkoutEstado':'created'};
        // Capture the initial schedule once; later next_payment_date values may already be renewals.
        const created=Date.parse(sub.date_created||''), first=Date.parse(sub.next_payment_date||'');
        const checkout=millis(a.checkoutIniciadoEm), now=Date.now();
        if(sub.status==='authorized' && sub.card_id && Number.isFinite(created) && created>=checkout-60000 && created<=now+60000 && now-created<=10*60*1000 && first>=created+TRIAL_MS){
          updates['assinatura.autorizacaoInicialEm']=stamp(created);
          updates['assinatura.primeiraCobrancaPrevistaEm']=stamp(first);
        }else updates['assinatura.reconciliacaoNecessaria']=true;
        tx.update(ref,updates);
      });
      return await syncPreapproval(sub.id);
    }catch(error){
      await db.runTransaction(async tx=>{
        const snap=await tx.get(ref);
        if(snap.data()?.assinatura?.checkoutTentativaId===attempt) tx.update(ref,{'assinatura.reconciliacaoNecessaria':true});
      });
      fail('unavailable','Nao foi possivel confirmar a ativacao. A tentativa foi preservada para conciliacao; contate o suporte.');
    }
  }
  async function reconcile(request){
    const uid=auth(request), c=configured(), ref=user(uid), now=Date.now();
    const before=await ref.get(), a=modern(before.data());
    if(a.mpPreapprovalId) return syncPreapproval(a.mpPreapprovalId);
    if(!validId(a.checkoutTentativaId) || a.plano!=='aguardando_cartao') return {liberada:!a.checkoutTentativaId,...publicState(a)};
    const payer=String(a.checkoutPayerEmail||request?.auth?.token?.email||'').trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payer)) fail('failed-precondition','Nao foi possivel identificar o pagador desta tentativa. Contate o suporte.');
    const query=`/preapproval/search?payer_email=${encodeURIComponent(payer)}&preapproval_plan_id=${encodeURIComponent(c.planId)}&limit=100`;
    const result=await provider.get(query);
    const matches=(Array.isArray(result?.results)?result.results:[]).filter(sub=>validId(sub?.id)&&sub.external_reference===uid&&sub.preapproval_plan_id===c.planId&&seller(sub,c,false)&&recurring(sub.auto_recurring));
    if(matches.length>1) fail('failed-precondition','Foram encontradas assinaturas divergentes. Contate o suporte.');
    if(matches.length===1){
      const sub=matches[0]; validateSubscription(sub,sub.id,uid,c);
      await db.runTransaction(async tx=>{
        const snap=await tx.get(ref), current=modern(snap.data());
        if(current.mpPreapprovalId && current.mpPreapprovalId!==sub.id) fail('aborted','Assinatura divergente.');
        if(current.checkoutTentativaId!==a.checkoutTentativaId) fail('aborted','A tentativa mudou durante a verificacao.');
        const updates={'assinatura.mpPreapprovalId':sub.id,'assinatura.provedor':'mercadopago','assinatura.checkoutEstado':'created'};
        const created=Date.parse(sub.date_created||''), first=Date.parse(sub.next_payment_date||''), checkout=millis(current.checkoutIniciadoEm);
        if(sub.status==='authorized'&&sub.card_id&&Number.isFinite(created)&&created>=checkout-60000&&created<=now+60000&&first>=created+TRIAL_MS){updates['assinatura.autorizacaoInicialEm']=stamp(created);updates['assinatura.primeiraCobrancaPrevistaEm']=stamp(first);}else updates['assinatura.reconciliacaoNecessaria']=true;
        tx.update(ref,updates);
      });
      return syncPreapproval(sub.id);
    }
    const age=now-millis(a.checkoutIniciadoEm), checked=millis(a.reconciliacaoConsultadaEm);
    if(age<ATTEMPT_MIN_AGE_MS || !checked || now-checked<RECONCILE_WAIT_MS){
      await db.runTransaction(async tx=>{const snap=await tx.get(ref),current=modern(snap.data());if(current.checkoutTentativaId===a.checkoutTentativaId&&!current.mpPreapprovalId)tx.update(ref,{'assinatura.reconciliacaoConsultadaEm':stamp(now),'assinatura.reconciliacaoNecessaria':true});});
      return {liberada:false,aguarde:true};
    }
    await db.runTransaction(async tx=>{
      const snap=await tx.get(ref), current=modern(snap.data());
      if(current.checkoutTentativaId!==a.checkoutTentativaId||current.mpPreapprovalId) fail('aborted','A tentativa mudou durante a verificacao.');
      tx.update(ref,{'assinatura.checkoutTentativaId':FieldValue.delete(),'assinatura.checkoutEstado':FieldValue.delete(),'assinatura.checkoutIniciadoEm':FieldValue.delete(),'assinatura.checkoutPayerEmail':FieldValue.delete(),'assinatura.reconciliacaoConsultadaEm':FieldValue.delete(),'assinatura.reconciliacaoNecessaria':FieldValue.delete(),'assinatura.aceite':FieldValue.delete(),'assinatura.aceiteEm':FieldValue.delete()});
    });
    return {liberada:true};
  }
  async function cancel(request){
    const uid=auth(request), c=configured(), ref=user(uid);
    const id=await db.runTransaction(async tx=>{
      const snap=await tx.get(ref), a=modern(snap.data());
      if(!validId(a.mpPreapprovalId)) fail('failed-precondition','Nao ha assinatura identificada. Contate o suporte se houver tentativa pendente.');
      tx.update(ref,{'assinatura.cancelamentoSolicitadoEm':FieldValue.serverTimestamp()});
      return a.mpPreapprovalId;
    });
    const sub=await provider.get(`/preapproval/${encodeURIComponent(id)}`);
    validateSubscription(sub,id,uid,c);
    if(sub.status!=='cancelled') await provider.put(`/preapproval/${encodeURIComponent(id)}`,{status:'cancelled'});
    const confirmed=await provider.get(`/preapproval/${encodeURIComponent(id)}`);
    validateSubscription(confirmed,id,uid,c);
    if(confirmed.status!=='cancelled') fail('unavailable','O provedor ainda nao confirmou o cancelamento. Tente novamente.');
    await db.runTransaction(async tx=>{
      const snap=await tx.get(ref), a=modern(snap.data());
      if(a.mpPreapprovalId!==id) fail('aborted','Assinatura divergente.');
      tx.update(ref,{'assinatura.mpStatus':'cancelled','assinatura.canceladoEm':FieldValue.serverTimestamp()});
    });
    return {...publicState((await ref.get()).data().assinatura),cancelado:true};
  }
  async function syncInvoice(id){
    const c=configured();
    if(!validId(id)) fail('invalid-argument','Identificador invalido.');
    const invoice=await provider.get(`/authorized_payments/${encodeURIComponent(id)}`);
    const subscriptionId=invoice?.preapproval_id;
    const paymentId=String(invoice?.payment?.id || '');
    if(String(invoice?.id)!==id || !validId(subscriptionId) || !validId(paymentId)) return {ignored:true};
    const sub=await provider.get(`/preapproval/${encodeURIComponent(subscriptionId)}`);
    const uid=sub?.external_reference;
    if(!validId(uid)) return {ignored:true};
    validateSubscription(sub,subscriptionId,uid,c);
    const payment=await provider.get(`/v1/payments/${encodeURIComponent(paymentId)}`);
    if(String(payment?.id)!==paymentId || !seller(payment,c) || Number(payment.transaction_amount)!==PRICE || payment.currency_id!=='BRL' || payment.payment_type_id!=='credit_card') return {ignored:true};
    const debit=Date.parse(invoice.debit_date||'');
    if(!Number.isFinite(debit) || debit>Date.now()+60000) return {ignored:true};
    const end=nextMonth(debit), ref=user(uid), ledger=db.collection('billingInvoices').doc(id);
    return db.runTransaction(async tx=>{
      const snap=await tx.get(ref), previous=await tx.get(ledger), data=snap.data();
      if(!snap.exists || data?.assinatura?.versao!==2 || data.assinatura.mpPreapprovalId!==subscriptionId) return {ignored:true};
      const a=modern(data), old=previous.data();
      if(!a.testeTerminaEm || debit<millis(a.testeTerminaEm)) return {ignored:true};
      const revoked=['refunded','charged_back','cancelled'].includes(payment.status) || Number(payment.transaction_amount_refunded||0)>0 || (Array.isArray(payment.refunds) && payment.refunds.length>0);
      const approved=payment.status==='approved' && !revoked && invoice.status==='processed';
      if(old?.revoked || (!approved && !revoked)) return {ignored:true};
      tx.set(ledger,{uid,preapprovalId:subscriptionId,paymentId,debitEm:stamp(debit),acessoAte:stamp(end),revoked,atualizadoEm:FieldValue.serverTimestamp()},{merge:true});
      if(revoked){
        if(a.ultimoPagamentoId===paymentId) tx.update(ref,{'assinatura.acessoAte':stamp(0),'assinatura.plano':'inativo','assinatura.pagamentoRevogado':true});
      }else if(debit>millis(a.ultimoDebitoEm) && end>millis(a.acessoAte)){
        tx.update(ref,{'assinatura.plano':'mensal','assinatura.acessoAte':stamp(end),'assinatura.ultimoDebitoEm':stamp(debit),'assinatura.ultimoPagamentoId':paymentId,'assinatura.pagamentoRevogado':false,'assinatura.atualizadoEm':FieldValue.serverTimestamp()});
      }
      return {processed:true,revoked};
    });
  }
  return {getOffer,activate,reconcile,cancel,syncPreapproval,syncInvoice};
}

module.exports={createBillingV2,nextMonth};
