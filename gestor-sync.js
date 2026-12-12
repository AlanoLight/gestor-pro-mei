// One durable draft per tab and account. Never store credentials or entitlements.
function criarFilaGestor({uid, storage, origem, gravar, online, avisar, agora=Date.now}) {
  const prefixo='gestor:pendente:v1:'+encodeURIComponent(uid)+':';
  const chave=prefixo+origem;
  let atual=null, ativa=true, tarefa=null, sequencia=0;
  function ler(k) {
    try { return JSON.parse(storage.getItem(k)); } catch { return null; }
  }
  function salvar(item) {
    try { storage.setItem(chave,JSON.stringify(item)); return true; }
    catch { return false; }
  }
  function pendencias() {
    const lista=[];
    try {
      for(let i=0;i<storage.length;i++){
        const k=storage.key(i);
        if(!k?.startsWith(prefixo)) continue;
        const r=ler(k);
        if(r?.dados && Number.isSafeInteger(r.base)) lista.push({...r,chave:k});
      }
    } catch { avisar('error','Armazenamento local indisponível. Use uma conexão estável.'); }
    return lista.sort((a,b)=>b.quando-a.quando);
  }
  function remover(item) {
    try { if(ler(item.chave)?.id===item.id) storage.removeItem(item.chave); } catch {}
  }
  async function processar() {
    while(ativa && atual){
      const item=atual;
      if(!online()){
        avisar('error',item.persistido?'Sem rede. Rascunho neste dispositivo.':'Sem rede e sem cópia local. Mantenha a tela aberta.');
        return false;
      }
      avisar('saving','Salvando…');
      try { await gravar(item.dados,item.base); }
      catch(e){
        if(!ativa) return false;
        const mensagem=e.code==='gestor/conflito'?'Outra edição chegou. Exporte sua cópia antes de recarregar.':
          e.code==='permission-denied'?'Gravação recusada. Confira sua assinatura e os dados.':'Falha ao salvar. Tente novamente.';
        avisar('error',mensagem+(atual.persistido?'':' Mantenha a tela aberta.'));
        return false;
      }
      if(!ativa)return false;
      if(item!==atual){
        atual.base=item.base+1;
        atual.persistido=salvar(atual);
        continue;
      }
      remover(item);
      atual=null;
      avisar('saved','Salvo às '+new Date(agora()).toLocaleTimeString('pt-BR'));
    }
    return ativa;
  }
  function tentar(){
    if(!tarefa) tarefa=processar().finally(()=>{tarefa=null;});
    return tarefa;
  }
  function enviar(dados,base){
    if(!ativa)return Promise.resolve(false);
    const quando=agora();
    atual={dados:JSON.parse(JSON.stringify(dados)),base:atual?.base??base,quando,chave,id:origem+'-'+quando+'-'+(++sequencia)};
    atual.persistido=salvar(atual);
    return tentar();
  }
  return {enviar,tentar,pendencias,remover,pendente:()=>!!atual,fechar(){ativa=false;}};
}

function previsaoGestor(diarias,contas,saldo,hoje,pendente) {
  const fim=hoje.slice(0,7);
  const centavos=v=>Math.round(Number(v||0)*100);
  const abertas=contas.filter(c=>c.status!=='pago');
  const despesas=abertas.reduce((s,c)=>s+centavos(c.valor),0);
  let entradas=0, atrasado=0;
  for(const d of diarias){
    const valor=centavos(pendente(d));
    if(!d.dataRecebimento || valor<=0)continue;
    if(d.dataRecebimento<hoje)atrasado+=valor;
    else if(d.dataRecebimento.slice(0,7)===fim)entradas+=valor;
  }
  return {despesas:despesas/100,entradas:entradas/100,atrasado:atrasado/100,
    reservado:(centavos(saldo)-despesas)/100,projetado:(centavos(saldo)+entradas-despesas)/100};
}
if(typeof module!=='undefined') module.exports={criarFilaGestor,previsaoGestor};
