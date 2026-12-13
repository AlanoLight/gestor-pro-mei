'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {createBillingV2,nextMonth}=require('../functions/billing-v2');
const DAY=86400000;
const timestamp=value=>({toMillis:()=>value});
function harness(options={}){
  const now=Date.now(), calls=[];
  const deleted=Symbol('deleted');
  const documents=new Map([['usuarios/owner',{schemaVersion:1,assinatura:{versao:2,oferta:'trial7-v1',plano:'aguardando_cartao',...options.subscription}}]]);
  const sub={id:'sub1',external_reference:'owner',preapproval_plan_id:'plan1',collector_id:123,live_mode:false,status:'authorized',card_id:'card1',date_created:new Date(now).toISOString(),auto_recurring:{frequency:1,frequency_type:'months',transaction_amount:59.90,currency_id:'BRL'},next_payment_date:new Date(now+8*DAY).toISOString(),...options.providerSubscription};
  const plan={id:'plan1',status:'active',collector_id:123,live_mode:false,auto_recurring:{...sub.auto_recurring,free_trial:{frequency:7,frequency_type:'days'}},payment_methods_allowed:{payment_types:[{id:'credit_card'}]},...options.plan};
  const invoice={id:'invoice1',preapproval_id:'sub1',payment:{id:17},status:'processed',debit_date:new Date(now-DAY).toISOString(),...options.invoice};
  const payment={id:17,collector_id:123,live_mode:false,status:'approved',transaction_amount:59.90,currency_id:'BRL',payment_type_id:'credit_card',transaction_amount_refunded:0,...options.payment};
  const snapshot=ref=>({exists:documents.has(ref.path),data:()=>documents.get(ref.path)});
  const reference=path=>({path,get:async()=>snapshot({path})});
  let queue=Promise.resolve();
  const db={collection:collection=>({doc:id=>reference(`${collection}/${id}`)}),runTransaction:fn=>{
    const run=queue.then(async()=>{
      const writes=[];
      const result=await fn({get:async ref=>snapshot(ref),update:(ref,fields)=>writes.push(()=>{
        const doc=documents.get(ref.path);
        for(const [key,value] of Object.entries(fields)){
          const parts=key.split('.');
          if(parts.length===2){if(value===deleted)delete doc[parts[0]][parts[1]];else doc[parts[0]][parts[1]]=value;}
          else doc[key]=value;
        }
      }),set:(ref,data)=>writes.push(()=>documents.set(ref.path,{...documents.get(ref.path),...data}))});
      writes.forEach(write=>write());
      return result;
    });
    queue=run.catch(()=>{});
    return run;
  }};
  const provider={get:async path=>{calls.push(['get',path]);
    if(path==='/preapproval_plan/plan1') return plan;
    if(path==='/preapproval/sub1') return sub;
    if(path.startsWith('/preapproval/search?')) return {results:options.searchResults||[]};
    if(path===`/authorized_payments/${invoice.id}`) return invoice;
    if(path===`/v1/payments/${payment.id}`) return payment;
    throw Error('Unexpected path '+path);
  },post:async(path,body,key)=>{calls.push(['post',path,body,key]);if(options.failure){const error=Error('provider');if(options.definitiveFailure)error.ambiguous=false;throw error;}return sub;},put:async(path,body)=>{calls.push(['put',path,body]);Object.assign(sub,body);return sub;}};
  class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
  const api=createBillingV2({db,provider,FieldValue:{serverTimestamp:()=>timestamp(Date.now()),delete:()=>deleted},Timestamp:{fromMillis:timestamp},HttpsError,config:{enabled:true,publicKey:'TEST-public',planId:'plan1',collectorId:'123',liveMode:false,...options.config}});
  const request={auth:{uid:'owner'},data:{cardTokenId:'token1',payerEmail:'test@example.test',aceite:'trial7-v1'}};
  return {api,request,calls,sub,plan,payment,invoice,documents,state:()=>documents.get('usuarios/owner').assinatura};
}
const existing={mpPreapprovalId:'sub1',testeIniciadoEm:timestamp(Date.now()-10*DAY),testeTerminaEm:timestamp(Date.now()-3*DAY),plano:'teste'};

test('offer disabled by default and production blocked with test key',async()=>{
  for(const config of [{enabled:false},{liveMode:true},{collectorId:''}]){
    const h=harness({config});
    assert.equal((await h.api.getOffer(h.request)).enabled,false);
    await assert.rejects(h.api.activate(h.request));
    assert.equal(h.calls.length,0);
  }
});
test('authentication, acceptance, card and legacy accounts are required',async()=>{
  const h=harness();
  await assert.rejects(h.api.activate({}),e=>e.code==='unauthenticated');
  for(const data of [{},{...h.request.data,aceite:'other'},{...h.request.data,cardTokenId:''}]) await assert.rejects(h.api.activate({...h.request,data}));
  const legacy=harness({subscription:{versao:undefined}});
  await assert.rejects(legacy.api.activate(legacy.request),/migracao/);
  assert.equal(legacy.calls.filter(c=>c[0]==='post').length,0);
});
test('plan price, trial, seller and card restrictions fail closed',async()=>{
  for(const plan of [{collector_id:999},{auto_recurring:{}},{payment_methods_allowed:undefined},{payment_methods_allowed:{payment_types:[{id:'debit_card'}]}}]){
    const h=harness({plan});
    await assert.rejects(h.api.activate(h.request));
    assert.equal(h.calls.filter(c=>c[0]==='post').length,0);
  }
});
test('authorized grants exactly 7 trial days and never monthly; duplicate creates once',async()=>{
  const h=harness();
  const result=await h.api.activate(h.request);
  assert.equal(result.plano,'teste');
  assert.equal(h.state().testeTerminaEm.toMillis()-h.state().testeIniciadoEm.toMillis(),7*DAY);
  assert.equal(h.state().testeIniciadoEm.toMillis(),Date.parse(h.sub.date_created));
  await h.api.activate(h.request);
  assert.equal(h.calls.filter(c=>c[0]==='post').length,1);
  assert.equal(h.state().acessoAte,undefined);
  assert.equal(JSON.stringify(h.state()).includes('token1'),false);
});
test('concurrent attempts and unknown failure never create a second contract',async()=>{
  const h=harness({failure:true});
  const results=await Promise.allSettled([h.api.activate(h.request),h.api.activate(h.request)]);
  assert.ok(results.every(r=>r.status==='rejected'));
  await assert.rejects(h.api.activate(h.request));
  assert.equal(h.calls.filter(c=>c[0]==='post').length,1);
  assert.ok(h.state().checkoutTentativaId);
  assert.equal(h.state().reconciliacaoNecessaria,true);
});
test('definitive provider refusal clears only the failed attempt',async()=>{
  const h=harness({failure:true,definitiveFailure:true});
  await assert.rejects(h.api.activate(h.request),e=>e.code==='invalid-argument');
  assert.equal(h.state().checkoutTentativaId,undefined);
  assert.equal(h.state().reconciliacaoNecessaria,undefined);
});
test('reconciliation requires two empty checks and then safely releases an old attempt',async()=>{
  const old=timestamp(Date.now()-20*60*1000);
  const h=harness({subscription:{checkoutTentativaId:'attempt1',checkoutEstado:'creating',checkoutIniciadoEm:old,checkoutPayerEmail:'test@example.test',reconciliacaoNecessaria:true}});
  const first=await h.api.reconcile({auth:{uid:'owner',token:{email:'ignored@example.test'}},data:{uid:'other'}});
  assert.equal(first.aguarde,true);assert.equal(h.state().checkoutTentativaId,'attempt1');
  h.state().reconciliacaoConsultadaEm=timestamp(Date.now()-6*60*1000);
  const second=await h.api.reconcile({auth:{uid:'owner'}});
  assert.equal(second.liberada,true);assert.equal(h.state().checkoutTentativaId,undefined);
});
test('reconciliation links only the exact account subscription',async()=>{
  const checkout=timestamp(Date.now()-60000);
  const base={checkoutTentativaId:'attempt1',checkoutEstado:'creating',checkoutIniciadoEm:checkout,checkoutPayerEmail:'test@example.test',reconciliacaoNecessaria:true};
  const h=harness({subscription:base,searchResults:[]});
  h.sub.date_created=new Date(Date.now()-30000).toISOString();
  h.sub.next_payment_date=new Date(Date.now()+8*DAY).toISOString();
  h.providerSubscription=h.sub;
  h.state();
  const exact={...h.sub};
  h.api;
  const found=harness({subscription:base,searchResults:[exact],providerSubscription:exact});
  const result=await found.api.reconcile({auth:{uid:'owner'}});
  assert.equal(result.plano,'teste');assert.equal(found.state().mpPreapprovalId,'sub1');
});
test('early debit and pending authorization cannot grant trial',async()=>{
  const h=harness({providerSubscription:{next_payment_date:new Date(Date.now()+DAY).toISOString()}});
  assert.equal((await h.api.activate(h.request)).reconciliacaoNecessaria,true);
  assert.equal(h.state().plano,'aguardando_cartao');
  const pending=harness({providerSubscription:{status:'pending'}});
  await pending.api.activate(pending.request);
  assert.equal(pending.state().testeIniciadoEm,undefined);
});
test('cancel confirms provider cancellation and preserves deadline on repeated calls',async()=>{
  const h=harness({subscription:existing});
  const before=h.state().testeTerminaEm.toMillis();
  assert.equal((await h.api.cancel(h.request)).cancelado,true);
  await h.api.cancel(h.request);
  assert.equal(h.state().testeTerminaEm.toMillis(),before);
  assert.equal(h.calls.filter(c=>c[0]==='put').length,1);
  h.sub.status='authorized';
  await h.api.syncPreapproval('sub1');
  assert.equal(h.state().mpStatus,'cancelled');
});
test('approved monthly payment uses invoice debit date, repeats do not extend',async()=>{
  const h=harness({subscription:existing});
  await h.api.syncInvoice('invoice1');
  assert.equal(h.state().plano,'mensal');
  assert.equal(h.state().acessoAte.toMillis(),nextMonth(Date.parse(h.invoice.debit_date)));
  const deadline=h.state().acessoAte.toMillis();
  await h.api.syncInvoice('invoice1');
  assert.equal(h.state().acessoAte.toMillis(),deadline);
});
test('calendar renewal clamps Jan 31 to February 28 and leap day',()=>{
  assert.equal(new Date(nextMonth(Date.parse('2026-01-31T12:00:00Z'))).toISOString(),'2026-02-28T12:00:00.000Z');
  assert.equal(new Date(nextMonth(Date.parse('2028-01-31T12:00:00Z'))).toISOString(),'2028-02-29T12:00:00.000Z');
});
test('wrong payment status, value, seller, currency, mode or card cannot grant monthly',async()=>{
  for(const payment of [{status:'pending'},{status:'rejected'},{transaction_amount:1},{currency_id:'USD'},{collector_id:999},{live_mode:true},{payment_type_id:'debit_card'}]){
    const h=harness({subscription:existing,payment});
    await h.api.syncInvoice('invoice1');
    assert.equal(h.state().plano,'teste');
  }
});
test('invoice linkage, premature invoice and incomplete processing do not grant access',async()=>{
  for(const invoice of [{preapproval_id:'other'},{payment:{id:'other'}},{status:'scheduled'},{debit_date:new Date(Date.now()-4*DAY).toISOString()}]){
    const h=harness({subscription:existing,invoice});
    await h.api.syncInvoice('invoice1').catch(()=>{});
    assert.equal(h.state().plano,'teste');
  }
  const unrelated=harness({subscription:{...existing,mpPreapprovalId:'other'}});
  await unrelated.api.syncInvoice('invoice1');
  assert.equal(unrelated.state().plano,'teste');
});
test('wrong subscription identity, seller and plan cannot activate',async()=>{
  for(const providerSubscription of [{external_reference:'someone_else'},{collector_id:999},{preapproval_plan_id:'other'},{live_mode:true}]){
    const h=harness({providerSubscription});
    await assert.rejects(h.api.activate(h.request));
    assert.equal(h.state().plano,'aguardando_cartao');
    assert.equal(h.state().reconciliacaoNecessaria,true);
  }
});
test('revocation removes current payment and older approved event cannot reopen it',async()=>{
  const h=harness({subscription:existing});
  await h.api.syncInvoice('invoice1');
  h.payment.status='refunded';
  await h.api.syncInvoice('invoice1');
  assert.equal(h.state().plano,'inativo');
  assert.equal(h.state().acessoAte.toMillis(),0);
  h.payment.status='approved';
  await h.api.syncInvoice('invoice1');
  assert.equal(h.state().plano,'inativo');
});
test('old refunded payment preserves newer paid access and old debit cannot shorten it',async()=>{
  const end=Date.now()+30*DAY;
  const h=harness({subscription:{...existing,plano:'mensal',ultimoPagamentoId:'newer',ultimoDebitoEm:timestamp(Date.now()),acessoAte:timestamp(end)}});
  await h.api.syncInvoice('invoice1');
  assert.equal(h.state().acessoAte.toMillis(),end);
  h.payment.status='charged_back';
  await h.api.syncInvoice('invoice1');
  assert.equal(h.state().acessoAte.toMillis(),end);
});
test('new approved invoice restores access after current payment refund',async()=>{
  const h=harness({subscription:existing});
  await h.api.syncInvoice('invoice1');
  h.payment.status='refunded';
  await h.api.syncInvoice('invoice1');
  assert.equal(h.state().acessoAte.toMillis(),0);
  Object.assign(h.invoice,{id:'invoice2',debit_date:new Date(Date.now()-1000).toISOString(),payment:{id:18}});
  Object.assign(h.payment,{id:18,status:'approved'});
  await h.api.syncInvoice('invoice2');
  assert.equal(h.state().plano,'mensal');
  assert.equal(h.state().ultimoPagamentoId,'18');
});
test('disabled sales and missing public key still allow cancellation and payment sync',async()=>{
  const h=harness({subscription:existing,config:{enabled:false,publicKey:''}});
  assert.equal((await h.api.getOffer(h.request)).enabled,false);
  await h.api.syncInvoice('invoice1');
  assert.equal(h.state().plano,'mensal');
  await h.api.syncPreapproval('sub1');
  assert.equal((await h.api.cancel(h.request)).cancelado,true);
});
test('subscription live_mode may be absent but payment mode is mandatory',async()=>{
  const h=harness({providerSubscription:{live_mode:undefined}});
  assert.equal((await h.api.activate(h.request)).plano,'teste');
  const payment=harness({subscription:existing,payment:{live_mode:undefined}});
  await payment.api.syncInvoice('invoice1');
  assert.equal(payment.state().plano,'teste');
});
test('initial card/date/schedule missing or implausible cannot grant trial',async()=>{
  for(const providerSubscription of [{card_id:undefined},{date_created:undefined},{date_created:new Date(Date.now()-DAY).toISOString()},{date_created:new Date(Date.now()+DAY).toISOString()},{next_payment_date:undefined}]){
    const h=harness({providerSubscription});
    assert.equal((await h.api.activate(h.request)).reconciliacaoNecessaria,true);
    assert.equal(h.state().testeIniciadoEm,undefined);
  }
});
test('later next_payment_date cannot rescue an invalid initial schedule or pending creation',async()=>{
  for(const providerSubscription of [{next_payment_date:new Date(Date.now()+DAY).toISOString()},{status:'pending'}]){
    const h=harness({providerSubscription});
    await h.api.activate(h.request);
    Object.assign(h.sub,{status:'authorized',next_payment_date:new Date(Date.now()+30*DAY).toISOString()});
    await h.api.syncPreapproval('sub1');
    assert.equal(h.state().testeIniciadoEm,undefined);
    assert.equal(h.state().reconciliacaoNecessaria,true);
  }
});

test('plano inativo ou sem situação confirmada bloqueia oferta e criação antes do cartão',async()=>{
  for(const status of [undefined,'inactive','cancelled','paused']){
    const h=harness({plan:{status}});
    await assert.rejects(h.api.getOffer(h.request),e=>e.code==='failed-precondition');
    await assert.rejects(h.api.activate(h.request),e=>e.code==='failed-precondition');
    assert.equal(h.calls.filter(c=>c[0]==='post').length,0);
    assert.equal(h.state().checkoutTentativaId,undefined);
  }
});
test('plano ativo retornado sem live_mode segue compatível com a homologação',async()=>{
  const h=harness({plan:{live_mode:undefined}});
  const oferta=await h.api.getOffer(h.request);
  assert.equal(oferta.enabled,true);
  assert.equal(oferta.liveMode,false);
  assert.equal(oferta.price,59.90);
  assert.equal(oferta.trialDays,7);
});
test('diagnóstico separa parâmetros locais dos segredos e respeita desativação explícita',()=>{
  const {diagnostico}=require('../tools/comercial');
  const arquivo={BILLING_V2_ENABLED:'true',MERCADOPAGO_PUBLIC_KEY:'publica',MERCADOPAGO_PLAN_ID:'p',MERCADOPAGO_COLLECTOR_ID:'1',
    MERCADOPAGO_ACCESS_TOKEN:'TEST-exemplo',MERCADOPAGO_WEBHOOK_SECRET:'segredo-simulado'};
  const local=diagnostico({},arquivo);
  assert.deepEqual(local.faltam,[]);
  assert.equal(local.ausentes.length,2);
  assert.equal(local.pronto,false);
  assert.equal(diagnostico(arquivo).pronto,false);
  const seller={...arquivo,MERCADOPAGO_TEST_SELLER_MODE:'true',MERCADOPAGO_TEST_SELLER_ID:'1',
    MERCADOPAGO_PUBLIC_KEY:'APP_USR-public',MERCADOPAGO_ACCESS_TOKEN:'APP_USR-fixture'};
  assert.equal(diagnostico(seller).pronto,true);
  const real={...seller,MERCADOPAGO_LIVE_MODE:'true'};
  assert.equal(diagnostico(real).pronto,false);
  assert.equal(diagnostico({...real,MERCADOPAGO_TEST_SELLER_MODE:'false',MERCADOPAGO_TEST_SELLER_ID:''}).pronto,true);
  assert.equal(diagnostico({...seller,MERCADOPAGO_TEST_SELLER_ID:'2'}).pronto,false);
  assert.equal(diagnostico({...seller,MERCADOPAGO_ACCESS_TOKEN:'TEST-fixture'}).pronto,false);
  assert.equal(diagnostico({...seller,MERCADOPAGO_PUBLIC_KEY:'TEST-public'}).pronto,false);
  assert.ok(!JSON.stringify(diagnostico(seller)).includes('APP_USR-'));
  assert.equal(diagnostico({...arquivo,MERCADOPAGO_ACCESS_TOKEN:'producao'}).pronto,false);
  assert.equal(diagnostico({BILLING_V2_ENABLED:'false'},arquivo).oferta,false);
  assert.ok(!JSON.stringify(diagnostico(arquivo)).includes('segredo-simulado'));
});

test('production offer rejects sandbox plans',async()=>{
  const config={liveMode:true,publicKey:'APP_USR-public'};
  const bad=harness({config});
  await assert.rejects(bad.api.getOffer(bad.request),e=>e.code==='failed-precondition');
  const ok=harness({config,plan:{live_mode:true}});
  assert.equal((await ok.api.getOffer(ok.request)).liveMode,true);
});
