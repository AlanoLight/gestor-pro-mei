'use strict';
// Diagnóstico local de configuração. Nunca imprime valores nem lê segredos do Google Cloud.
const fs=require('node:fs');
const path=require('node:path');
const {parseEnv}=require('node:util');
const publicos=['BILLING_V2_ENABLED','MERCADOPAGO_PUBLIC_KEY','MERCADOPAGO_PLAN_ID','MERCADOPAGO_COLLECTOR_ID'];
const privados=['MERCADOPAGO_ACCESS_TOKEN','MERCADOPAGO_WEBHOOK_SECRET'];
function diagnostico(ambiente,arquivo={}){
  const fonte=Object.fromEntries(publicos.map(k=>[k,ambiente[k]??arquivo[k]]));
  const faltam=publicos.filter(k=>!fonte[k]?.trim());
  const ausentes=privados.filter(k=>!ambiente[k]?.trim());
  const oferta=fonte.BILLING_V2_ENABLED==='true';
  const modo=(ambiente.MERCADOPAGO_TEST_SELLER_MODE??arquivo.MERCADOPAGO_TEST_SELLER_MODE)==='true';
  const id=ambiente.MERCADOPAGO_TEST_SELLER_ID??arquivo.MERCADOPAGO_TEST_SELLER_ID;
  const live=(ambiente.MERCADOPAGO_LIVE_MODE??arquivo.MERCADOPAGO_LIVE_MODE)==='true';
  const compativel=(live ? !modo && !id && /^[1-9]\d{0,19}$/.test(fonte.MERCADOPAGO_COLLECTOR_ID) : modo && /^[1-9]\d{0,19}$/.test(id) && id===fonte.MERCADOPAGO_COLLECTOR_ID)
    && /^APP_USR-[\w-]+$/.test(ambiente.MERCADOPAGO_ACCESS_TOKEN||'')
    && /^APP_USR-[\w-]+$/.test(fonte.MERCADOPAGO_PUBLIC_KEY||'');
  return {faltam,ausentes,oferta,modo,live,compativel,pronto:!faltam.length&&!ausentes.length&&oferta&&compativel};
}
if(require.main===module){
  const local=path.join(__dirname,'../functions/.env.gestor-financeiro-diarias');
  let arquivo={};
  try{if(fs.existsSync(local))arquivo=parseEnv(fs.readFileSync(local,'utf8'));}
  catch{console.error('Falha na leitura da configuração local.');process.exit(1);}
  const d=diagnostico(process.env,arquivo);
  console.log('Verificação local. Firebase e Mercado Pago não foram consultados.');
  console.log(d.faltam.length?'Parâmetros ausentes neste computador: '+d.faltam.join(', '):'Parâmetros públicos presentes.');
  console.log(d.oferta?'Oferta habilitada na configuração local.':'Oferta desativada ou não definida neste computador.');
  if(d.ausentes.length)console.log('Segredos não disponíveis no processo local. Verifique separadamente no Secret Manager.');
  if(d.live)console.log('Modo de produção selecionado. Confirme o vendedor antes de habilitar vendas.');
  if(!d.live&&!d.modo)console.log('Assinaturas exige o modo vendedor de teste. Use Credenciais de produção na aplicação da conta fictícia.');
  else if(!d.ausentes.length&&!d.compativel)console.log('Confira o ID do vendedor, o coletor e as chaves da mesma aplicação.');
  console.log(d.pronto?'Parâmetros locais preenchidos. Homologação externa ainda necessária.':'Verificação local incompleta. Isso não indica falha na nuvem.');
  if(!d.pronto)process.exitCode=1;
}
module.exports={diagnostico};
