// Executar em terminal autorizado via IAM. Nenhuma rota administrativa no site.
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const project='gestor-financeiro-diarias';
function resumir(contas,agora=Date.now()){
  const resultado={contas:0,aguardando:0,teste:0,mensal:0,legado:0,revisar:0,pertoDoLimite:0};
  for(const {fields:d} of contas){
    resultado.contas++;
    if(Buffer.byteLength(JSON.stringify(d))>800000)resultado.pertoDoLimite++;
    const a=d.assinatura?.mapValue?.fields;
    if(!a){resultado.revisar++;continue;}
    if(!a.versao){resultado.legado++;continue;}
    const plano=a.plano?.stringValue;
    if(a.versao.integerValue!=='2'){resultado.revisar++;continue;}
    if(plano==='aguardando_cartao'||a.status?.stringValue==='aguardando_cartao')resultado.aguardando++;
    else if(plano==='mensal'&&Date.parse(a.acessoAte?.timestampValue)>agora)resultado.mensal++;
    else if(plano==='teste'&&Date.parse(a.testeIniciadoEm?.timestampValue)<=agora&&Date.parse(a.testeTerminaEm?.timestampValue)>agora&&Date.parse(a.testeTerminaEm.timestampValue)-Date.parse(a.testeIniciadoEm.timestampValue)<=604800000)resultado.teste++;
    else resultado.revisar++;
  }
  return resultado;
}
async function painel(){
  const token=execFileSync('gcloud',['auth','print-access-token'],{encoding:'utf8'}).trim();
  const url=new URL('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/usuarios');
  url.searchParams.set('pageSize','25');
  let totais=resumir([]);
  do{
    const r=await fetch(url,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});
    if(!r.ok)throw Error('Firestore HTTP '+r.status);
    const pagina=await r.json();
    const n=resumir(pagina.documents||[]);
    for(const k in n)totais[k]+=n[k];
    if(!pagina.nextPageToken)break;
    url.searchParams.set('pageToken',pagina.nextPageToken);
  }while(true);
  console.table(totais);
  const labels=['Contas','Aguardando cartão','Testes em curso','Plano mensal vigente','Modelo antigo','Conferir acesso','Revisar tamanho'];
  const html='<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Operação • Gestor</title><style>body{background:#101416;color:#fafafa;font:16px system-ui;margin:6vw auto;max-width:850px;padding:20px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}section{padding:24px;border:1px solid #343a40;border-radius:16px;background:#191d21}b{display:block;font-size:38px;color:#8de6bb}p{color:#abbcc8}</style><h1>Gestor de Diárias</h1><p>Operação · '+new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' · Brasília</p><main>'+Object.values(totais).map((v,i)=>'<section>'+labels[i]+'<b>'+v+'</b></section>').join('')+'</main><p>Retrato das assinaturas registradas. Isenções de acesso e receitas não entram na contagem. Tamanho estimado pelo JSON da API, alerta a partir de 800 kB.</p></html>';
  fs.mkdirSync('tmp',{recursive:true});
  fs.writeFileSync('tmp/painel.html',html,{mode:0o600});
}
if(require.main===module)painel().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={resumir};
