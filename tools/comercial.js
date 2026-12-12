// Diagnóstico local, sem exibir credenciais ou acionar cobranças.
const fs=require('node:fs');
const codigo=fs.readFileSync(require.resolve('../functions/index.js'),'utf8');
const campos=['MERCADOPAGO_ACCESS_TOKEN','MERCADOPAGO_WEBHOOK_SECRET','MERCADOPAGO_PUBLIC_KEY','MERCADOPAGO_PLAN_ID','MERCADOPAGO_COLLECTOR_ID'];
const faltam=campos.filter(k=>!process.env[k]?.trim());
if(faltam.length)console.log('Ausentes neste ambiente: '+faltam.join(', '));
const teste=/^TEST-/.test(process.env.MERCADOPAGO_ACCESS_TOKEN||'');
if(!teste)console.log('Credencial de teste indisponível.');
if(process.env.BILLING_V2_ENABLED!=='true')console.log('Ativação de teste desabilitada neste ambiente.');
const pronto=!faltam.length && teste && process.env.BILLING_V2_ENABLED==='true';
console.log(pronto?'Configuração básica presente. Valide o plano, cartão de teste, webhook e cancelamento.':'Homologação pendente.');
console.log(/liveMode:\s*false/.test(codigo)?'Código restrito a testes. Vendas reais bloqueadas.':'Verifique manualmente o modo da integração.');
if(!pronto)process.exitCode=1;
