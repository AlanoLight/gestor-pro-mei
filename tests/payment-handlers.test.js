const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const crypto=require('node:crypto');
const req=require('node:module').createRequire(path.resolve('functions/package.json'));
const {WebhookSignatureValidator}=req('mercadopago');
const source=fs.readFileSync('functions/index.js','utf8');
const SECRET='local-test-secret-not-a-credential';

function harness(options={}){
  const writes=[],calls=[],fetches=[],params={};
  let dependency;
  const subscription={id:'mp-test',external_reference:'owner',status:'pending',reason:'GestorPro MEI - Plano mensal',auto_recurring:{transaction_amount:59.90,currency_id:'BRL',frequency:1,frequency_type:'months'},...options.subscription};
  const data={assinatura:{plano:'teste',mpPreapprovalId:'mp-test',...options.stored}};
  const snapshot=()=>({exists:true,data:()=>data});
  const reference={get:async()=>snapshot()};
  const db={collection:name=>({doc:()=>reference,where:(field,op,value)=>{
    assert.equal(name,'billingInvoices');assert.equal(field,'paymentId');assert.equal(op,'==');assert.equal(value,'mp-test');
    return {get:async()=>({docs:(options.invoices||[]).map(id=>({id}))})};
  }}),runTransaction:async fn=>fn({get:async()=>snapshot(),update:(ref,fields)=>{
    writes.push(fields);
    for(const [key,value] of Object.entries(fields)) data.assinatura[key.slice(11)]=value;
  }})};
  class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
  const modules={
    'firebase-admin/app':{initializeApp(){}},
    'firebase-admin/firestore':{getFirestore:()=>db,FieldValue:{serverTimestamp:()=>0},Timestamp:{}},
    'firebase-functions/params':{
      defineSecret:name=>({value:()=>name==='MERCADOPAGO_ACCESS_TOKEN' ? options.token||'TEST-fake' : options.webhookSecrets||SECRET}),
      defineString:(name,config)=>{params[name]=config.default;return {value:()=>options.strings?.[name]??config.default};},
      defineBoolean:(name,config)=>{params[name]=config.default;return {value:()=>name==='MERCADOPAGO_LIVE_MODE' ? options.live??config.default : name==='MERCADOPAGO_TEST_SELLER_MODE' ? options.testSellerMode??config.default : config.default};}
    },
    'firebase-functions/v2/https':{onCall:(options,fn)=>fn,onRequest:(options,fn)=>fn,HttpsError},
    mercadopago:{WebhookSignatureValidator},
    './billing-v2':{createBillingV2:input=>{dependency=input;return Object.fromEntries(['getOffer','activate','reconcile','cancel','syncPreapproval','syncInvoice'].map(name=>[name,async request=>{calls.push([name,request]);if(options.factoryFailure)throw Error('provider failed');return {method:name};}]));}}
  };
  const context={exports:{},AbortSignal,console:{error(){}},require:name=>{if(!modules[name])throw Error('Unexpected dependency '+name);return modules[name];},fetch:async(url,request)=>{fetches.push({url,request});
    if(options.providerStatus) return {ok:false,status:options.providerStatus,json:async()=>({})};
    return {ok:true,status:200,json:async()=>url.endsWith('/users/me')?options.seller:subscription};}};
  vm.runInNewContext(source,context);
  async function webhook({method='POST',valid=true,type='subscription_preapproval',body=null,secret=SECRET}={}){
    const ts=String(Math.floor(Date.now()/1000));
    const hash=crypto.createHmac('sha256',secret).update(`id:mp-test;request-id:test-request;ts:${ts};`).digest('hex');
    const request={method,query:body?{}:{type,'data.id':'mp-test'},body:body||{},headers:{'x-request-id':'test-request','x-signature':`ts=${ts},v1=${valid?hash:'invalid'}`}};
    const response={code:200,status(code){this.code=code;return this;},send(body){this.body=body;return this;}};
    await context.exports.webhookMercadoPago(request,response);
    return response;
  }
  return {webhook,writes,fetches,calls,params,dependency,data,handlers:context.exports};
}
test('old checkout rejects unauthenticated and authenticated accounts without provider calls',async()=>{
  const h=harness();
  await assert.rejects(h.handlers.criarAssinaturaMercadoPago({}),e=>e.code==='unauthenticated');
  await assert.rejects(h.handlers.criarAssinaturaMercadoPago({auth:{uid:'owner'}}),e=>e.code==='failed-precondition');
  assert.equal(h.fetches.length,0);
});
test('callables delegate with sales disabled by default',async()=>{
  const h=harness(), request={auth:{uid:'owner'}};
  await h.handlers.obterOfertaAssinatura(request);
  await h.handlers.ativarTesteComCartao(request);
  await h.handlers.reconciliarAssinaturaMercadoPago(request);
  await h.handlers.cancelarAssinaturaMercadoPago(request);
  assert.deepEqual(h.calls.map(c=>c[0]),['getOffer','activate','reconcile','cancel']);
  assert.ok(h.calls.every(c=>c[1]===request));
  assert.equal(h.dependency.config().enabled,false);
  assert.equal(h.params.MERCADOPAGO_PLAN_ID,'');
});
test('method and real HMAC validation precede routing and reads',async()=>{
  const h=harness();
  assert.equal((await h.webhook({method:'GET'})).code,405);
  for(const type of ['subscription_preapproval','subscription_authorized_payment','payment','unknown']) assert.equal((await h.webhook({valid:false,type})).code,401);
  assert.equal(h.fetches.length,0);assert.equal(h.calls.length,0);
});
test('legacy product, amount, currency and recurrence mismatches are ignored',async()=>{
  const invalid=[{reason:'other'},...[{transaction_amount:1},{currency_id:'USD'},{frequency:2},{frequency_type:'days'}].map(change=>({auto_recurring:{transaction_amount:59.90,currency_id:'BRL',frequency:1,frequency_type:'months',...change}}))];
  for(const subscription of invalid){const h=harness({subscription});assert.equal((await h.webhook()).body,'ignored');assert.equal(h.writes.length,0);}
});
test('legacy mismatched id/reference and unknown events are ignored',async()=>{
  for(const subscription of [{id:'other'},{external_reference:'bad/uid'}]){const h=harness({subscription});await h.webhook();assert.equal(h.writes.length,0);}
  const h=harness();assert.equal((await h.webhook({type:'unknown'})).body,'ignored');assert.equal(h.fetches.length,0);
});
test('legacy authorization only updates metadata; cancel and pause remove old entitlement',async()=>{
  for(const status of ['pending','authorized']){
    const h=harness({subscription:{status}});await h.webhook();
    assert.equal(h.data.assinatura.plano,'teste');assert.equal(h.data.assinatura.mpStatus,status);assert.equal(h.writes[0]['assinatura.plano'],undefined);
  }
  for(const status of ['cancelled','paused']){const h=harness({subscription:{status}});await h.webhook();assert.equal(h.data.assinatura.plano,'inativo');}
});
test('v2 preapproval routes without legacy entitlement changes',async()=>{
  const h=harness({stored:{versao:2},subscription:{status:'authorized',reason:'new offer'}});
  assert.equal((await h.webhook()).body,'ok');assert.deepEqual(h.calls,[['syncPreapproval','mp-test']]);assert.equal(h.writes.length,0);
});
test('invoice and refund events route through invoice reconciliation',async()=>{
  const invoice=harness();assert.equal((await invoice.webhook({type:'subscription_authorized_payment'})).body,'ok');assert.deepEqual(invoice.calls,[['syncInvoice','mp-test']]);
  const payment=harness({invoices:['invoice1','invoice2']});await payment.webhook({type:'payment'});assert.deepEqual(payment.calls,[['syncInvoice','invoice1'],['syncInvoice','invoice2']]);
  const unknown=harness();assert.equal((await unknown.webhook({type:'payment'})).body,'ignored');
});
test('reconciliation failures return retryable server response',async()=>{
  const h=harness({factoryFailure:true});assert.equal((await h.webhook({type:'subscription_authorized_payment'})).code,500);
});
test('v2 provider refuses non-test credentials before any request',async()=>{
  const h=harness({token:'APP_USR-not-a-real-token'});
  await assert.rejects(h.dependency.provider.get('/preapproval/test'),e=>e.code==='failed-precondition');
  await assert.rejects(h.dependency.provider.post('/preapproval',{},'key'),e=>e.code==='failed-precondition');
  await assert.rejects(h.dependency.provider.put('/preapproval/test',{}),e=>e.code==='failed-precondition');
  assert.equal(h.fetches.length,0);
});
test('credencial de vendedor ficticio exige modo de teste e ID correspondente',async()=>{
  const refused=harness({token:'APP_USR-fixture',testSellerMode:true,strings:{MERCADOPAGO_COLLECTOR_ID:'111222',MERCADOPAGO_TEST_SELLER_ID:'333444'}});
  await assert.rejects(refused.dependency.provider.get('/preapproval/test'),e=>e.code==='failed-precondition');
  const settings={token:'APP_USR-fixture',testSellerMode:true,strings:{MERCADOPAGO_COLLECTOR_ID:'111222',MERCADOPAGO_TEST_SELLER_ID:'111222',MERCADOPAGO_PUBLIC_KEY:'APP_USR-public'}};
  for(const seller of [undefined,{id:111222,tags:[]},{id:333444,tags:['test_user']},{id:111222,tags:'test_user'}]){
    const blocked=harness({...settings,seller});
    await assert.rejects(blocked.dependency.provider.post('/preapproval',{},'key'),e=>e.code==='failed-precondition');
    assert.deepEqual(blocked.fetches.map(f=>f.url),['https://api.mercadopago.com/users/me']);
    assert.equal(blocked.writes.length,0);
  }
  for(const token of ['TEST-fake','invalid']){
    const invalid=harness({...settings,token});
    await assert.rejects(invalid.dependency.provider.get('/preapproval/test'),e=>e.code==='failed-precondition');
    assert.equal(invalid.fetches.length,0);
  }
  const allowed=harness({...settings,seller:{id:111222,tags:['test_user']}});
  await allowed.dependency.provider.get('/preapproval/test');
  assert.deepEqual(allowed.fetches.map(f=>f.url),['https://api.mercadopago.com/users/me','https://api.mercadopago.com/preapproval/test']);
  assert.equal(allowed.fetches[0].request.headers.Authorization,'Bearer APP_USR-fixture');
});
test('webhook aceita a chave antiga e a nova da conta ficticia sem abrir assinatura invalida',async()=>{
  const h=harness({webhookSecrets:`${SECRET}\nnew-test-app-secret`});
  assert.equal((await h.webhook({secret:'new-test-app-secret'})).code,200);
  assert.equal((await h.webhook({secret:'wrong-secret'})).code,401);
});
test('provider uses timeout, JSON and durable idempotency header',async()=>{
  const h=harness();await h.dependency.provider.post('/preapproval',{status:'authorized'},'attempt1');const sent=h.fetches[0];
  assert.equal(sent.url,'https://api.mercadopago.com/preapproval');assert.equal(sent.request.method,'POST');assert.equal(sent.request.headers['X-Idempotency-Key'],'attempt1');
  assert.deepEqual(JSON.parse(sent.request.body),{status:'authorized'});assert.ok(sent.request.signal instanceof AbortSignal);
});

test('simulador de pagamento sem fatura confirma entrega sem conceder acesso',async()=>{
  const h=harness();
  const body={type:'payment',action:'payment.updated',live_mode:false,data:{id:'mp-test'}};
  const result=await h.webhook({body});
  assert.equal(result.code,200);
  assert.equal(result.body,'ignored');
  assert.equal(h.writes.length,0);
  assert.equal(h.calls.length,0);
});
test('assinatura ficticia inexistente retorna 200 sem alterar o plano',async()=>{
  const h=harness({providerStatus:404});
  const body={type:'subscription_preapproval',entity:'preapproval',action:'updated',data:{id:'mp-test'}};
  const result=await h.webhook({body});
  assert.equal(result.code,200);
  assert.equal(result.body,'ignored');
  assert.equal(h.fetches.length,1);
  assert.equal(h.writes.length,0);
  assert.equal(h.calls.length,0);
});
test('cobranca recorrente so e conciliada quando o ID no corpo confere com a assinatura',async()=>{
  const h=harness();
  const type='subscription_authorized_payment';
  const bad=await h.webhook({body:{type,data:{id:'different'}}});
  assert.equal(bad.code,401);
  assert.equal(h.calls.length,0);
  const good=await h.webhook({body:{type,data:{id:'mp-test'}}});
  assert.equal(good.code,200);
  assert.deepEqual(h.calls,[['syncInvoice','mp-test']]);
});

test('production requires verified Brazilian seller and rejects mixed credentials',async()=>{
  const opts={live:true,token:'APP_USR-fake',strings:{MERCADOPAGO_COLLECTOR_ID:'123',MERCADOPAGO_PUBLIC_KEY:'APP_USR-public'},seller:{id:123,tags:[],site_id:'MLB'}};
  for(const override of [{testSellerMode:true},{token:'TEST-fake'},{seller:{...opts.seller,id:456}},{seller:{...opts.seller,tags:['test_user']}},{seller:undefined}]){
    const h=harness({...opts,...override});
    await assert.rejects(h.dependency.provider.post('/preapproval',{},'key'),e=>e.code==='failed-precondition');
    assert.ok(h.fetches.every(f=>f.url.endsWith('/users/me')));
  }
  const h=harness(opts);
  await h.dependency.provider.get('/preapproval/test');
  assert.equal(h.fetches.length,2);
  assert.equal(h.dependency.config().liveMode,true);
});
