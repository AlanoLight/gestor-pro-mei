'use strict';
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,FieldValue,Timestamp}=require('firebase-admin/firestore');
const {defineSecret,defineBoolean,defineString}=require('firebase-functions/params');
const {onCall,onRequest,HttpsError}=require('firebase-functions/v2/https');
const {WebhookSignatureValidator}=require('mercadopago');
const {createBillingV2}=require('./billing-v2');
initializeApp();
const db=getFirestore();
const accessToken=defineSecret('MERCADOPAGO_ACCESS_TOKEN');
const webhookSecret=defineSecret('MERCADOPAGO_WEBHOOK_SECRET');
const live=defineBoolean('MERCADOPAGO_LIVE_MODE',{default:false});
const salesEnabled=defineBoolean('BILLING_V2_ENABLED',{default:false});
const publicKey=defineString('MERCADOPAGO_PUBLIC_KEY',{default:''});
const planId=defineString('MERCADOPAGO_PLAN_ID',{default:''});
const collectorId=defineString('MERCADOPAGO_COLLECTOR_ID',{default:''});
const testSellerMode=defineBoolean('MERCADOPAGO_TEST_SELLER_MODE',{default:false});
const testSellerId=defineString('MERCADOPAGO_TEST_SELLER_ID',{default:''});
const REGION='southamerica-east1';
const validId=value=>typeof value==='string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value);

async function providerRequest(path,method='GET',body,idempotencyKey,requireTest=true){
  const token=accessToken.value();
  if(live.value()===true){
    const expected=String(collectorId.value()||'');
    if(testSellerMode.value()!==false || testSellerId.value() || !/^[1-9][0-9]{0,19}$/.test(expected)
      || !/^APP_USR-[a-zA-Z0-9_-]+$/.test(token) || !/^APP_USR-[a-zA-Z0-9_-]+$/.test(publicKey.value()))
      throw new HttpsError('failed-precondition','Configuração de produção incompatível.');
    const seller=await requestWithToken(token,'/users/me','GET');
    if(String(seller?.id)!==expected || !Array.isArray(seller.tags) || seller.tags.includes('test_user') || seller.site_id!=='MLB')
      throw new HttpsError('failed-precondition','Vendedor de producao nao confirmado.');
  }else if(testSellerMode.value()===true){
    const expected=String(testSellerId.value()||'');
    if(!/^[1-9]\d{0,19}$/.test(expected) || expected!==String(collectorId.value()) ||
       !/^APP_USR-[\w-]+$/.test(token) || !/^APP_USR-[\w-]+$/.test(publicKey.value())){
      throw new HttpsError('failed-precondition','Confira as credenciais e o ID do vendedor de teste.');
    }
    // IDs de configuração iguais não provam que o token pertence a uma conta fictícia.
    const seller=await requestWithToken(token,'/users/me','GET');
    if(String(seller?.id)!==expected || !Array.isArray(seller.tags) || !seller.tags.includes('test_user')){
      throw new HttpsError('failed-precondition','O Mercado Pago não confirmou o vendedor de teste.');
    }
  }else if(requireTest && !/^TEST-[\w-]+$/.test(token)){
    throw new HttpsError('failed-precondition','A integracao exige credencial de teste durante a homologacao.');
  }
  return requestWithToken(token,path,method,body,idempotencyKey);
}

async function requestWithToken(token,path,method,body,idempotencyKey){
  const headers={Authorization:`Bearer ${token}`};
  if(body!==undefined) headers['Content-Type']='application/json';
  if(idempotencyKey) headers['X-Idempotency-Key']=idempotencyKey;
  const response=await fetch(`https://api.mercadopago.com${path}`,{method,headers,signal:AbortSignal.timeout(15000),...(body!==undefined ? {body:JSON.stringify(body)} : {})});
  if(!response.ok){
    let details={};
    try{details=await response.json();}catch{}
    const route=String(path).split('?')[0];
    const providerCode=String(details.code||details.error||details.status||'unknown').slice(0,80);
    console.error('Mercado Pago recusou a requisicao.',{route,status:response.status,providerCode});
    const error=new Error('Falha na comunicacao com o provedor de pagamentos.');
    error.status=response.status;
    error.providerCode=providerCode;
    error.ambiguous=[408,409,425,429].includes(response.status)||response.status>=500;
    throw error;
  }
  return response.json();
}
const billing=createBillingV2({db,FieldValue,Timestamp,HttpsError,
  config:()=>({enabled:salesEnabled.value(),publicKey:publicKey.value(),planId:planId.value(),collectorId:collectorId.value(),liveMode:live.value()===true}),
  provider:{get:path=>providerRequest(path),post:(path,body,key)=>providerRequest(path,'POST',body,key),put:(path,body)=>providerRequest(path,'PUT',body)}
});
const callableOptions={region:REGION,secrets:[accessToken],enforceAppCheck:false};
exports.obterOfertaAssinatura=onCall(callableOptions,request=>billing.getOffer(request));
exports.ativarTesteComCartao=onCall(callableOptions,request=>billing.activate(request));
exports.reconciliarAssinaturaMercadoPago=onCall(callableOptions,request=>billing.reconcile(request));
exports.cancelarAssinaturaMercadoPago=onCall(callableOptions,request=>billing.cancel(request));
exports.criarAssinaturaMercadoPago=onCall({region:REGION,enforceAppCheck:false},async request=>{
  if(!request.auth?.uid) throw new HttpsError('unauthenticated','Entre na sua conta para assinar.');
  throw new HttpsError('failed-precondition','O checkout antigo foi desativado. Contate o suporte para migracao assistida.');
});

async function syncSubscription(id){
  // Reading an existing legacy contract does not create or modify a provider charge.
  const sub=await providerRequest(`/preapproval/${encodeURIComponent(id)}`,'GET',undefined,undefined,false);
  const uid=sub?.external_reference;
  if(!validId(uid) || sub.id!==id) return false;
  const ref=db.collection('usuarios').doc(uid), snapshot=await ref.get();
  if(!snapshot.exists || snapshot.data()?.assinatura?.mpPreapprovalId!==id) return false;
  if(snapshot.data().assinatura.versao===2){await billing.syncPreapproval(id);return true;}
  const r=sub.auto_recurring||{};
  if(sub.reason!=='GestorPro MEI - Plano mensal' || Number(r.transaction_amount)!==59.90 || r.currency_id!=='BRL' || Number(r.frequency)!==1 || r.frequency_type!=='months') return false;
  return db.runTransaction(async tx=>{
    const fresh=await tx.get(ref), a=fresh.data()?.assinatura;
    if(!fresh.exists || !a || a.versao===2 || a.mpPreapprovalId!==id) return false;
    const status=String(sub.status||'pending');
    const updates={'assinatura.provedor':'mercadopago','assinatura.atualizadoEm':FieldValue.serverTimestamp()};
    if(a.mpStatus!=='cancelled') updates['assinatura.mpStatus']=status;
    if(['cancelled','paused'].includes(status)) updates['assinatura.plano']='inativo';
    // Legacy entitlements are preserved; authorization alone never creates a paid period.
    tx.update(ref,updates);
    return true;
  });
}
exports.webhookMercadoPago=onRequest({region:REGION,secrets:[accessToken,webhookSecret],cors:false,invoker:'public'},async(req,res)=>{
  if(req.method!=='POST'){res.status(405).send('method not allowed');return;}
  const type=String(req.query?.type||req.body?.type||'');
  const id=String(req.query?.['data.id']||req.body?.data?.id||'');
  const signatureInput={xSignature:req.headers['x-signature'],xRequestId:req.headers['x-request-id'],dataId:id};
  const secrets=String(webhookSecret.value()||'').split(/\r?\n/).map(secret=>secret.trim()).filter(Boolean);
  let signatureValid=false;
  for(const secret of secrets){
    try{WebhookSignatureValidator.validate({...signatureInput,secret});signatureValid=true;break;}catch{}
  }
  if(!signatureValid){res.status(401).send('invalid signature');return;}
  if(!validId(id) || !['subscription_preapproval','subscription_authorized_payment','payment'].includes(type)){res.status(200).send('ignored');return;}
  try{
    let processed=true;
    if(type==='subscription_preapproval') processed=await syncSubscription(id);
    else if(type==='subscription_authorized_payment') await billing.syncInvoice(id);
    else{
      const matches=await db.collection('billingInvoices').where('paymentId','==',id).get();
      processed=matches.docs.length>0;
      for(const invoice of matches.docs) await billing.syncInvoice(invoice.id);
    }
    res.status(200).send(processed ? 'ok' : 'ignored');
  }catch(error){
    if(error.status===404){res.status(200).send('ignored');return;}
    console.error('Falha na conciliacao do webhook Mercado Pago.');
    res.status(500).send('error');
  }
});
