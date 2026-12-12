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
  const compativel=/^TEST-\S+$/.test(ambiente.MERCADOPAGO_ACCESS_TOKEN||'');
  return {faltam,ausentes,oferta,compativel,pronto:!faltam.length&&!ausentes.length&&oferta&&compativel};
}
if(require.main===module){
  const local=path.join(__dirname,'../functions/.env.gestor-financeiro-diarias');
  let arquivo={};
  try{if(fs.existsSync(local))arquivo=parseEnv(fs.readFileSync(local,'utf8'));}
  catch{console.error('Falha na leitura da configuração local.');process.exit(1);}
  const d=diagnostico(process.env,arquivo);
  console.log('Verificação local. Firebase e Mercado Pago não foram consultados.');
  console.log(d.faltam.length?'Parâmetros ausentes neste computador: '+d.faltam.join(', '):'Parâmetros públicos presentes.');
  console.log(d.oferta?'Oferta de teste habilitada na configuração local.':'Oferta desativada ou não definida neste computador.');
  if(d.ausentes.length)console.log('Segredos não disponíveis no processo local. Verifique separadamente no Secret Manager.');
  else if(!d.compativel)console.log('Token incompatível com o adaptador atual.');
  console.log(d.pronto?'Parâmetros locais preenchidos. Homologação externa ainda necessária.':'Verificação local incompleta. Isso não indica falha na nuvem.');
  if(!d.pronto)process.exitCode=1;
}
module.exports={diagnostico};
