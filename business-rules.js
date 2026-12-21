(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  if(root) root.BusinessRules=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const SCHEMA_VERSION=1;
  function dataISOValida(valor){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(valor||''))) return false;
    const [ano,mes,dia]=String(valor).split('-').map(Number);
    const data=new Date(ano,mes-1,dia);
    return data.getFullYear()===ano&&data.getMonth()===mes-1&&data.getDate()===dia;
  }
  function emCentavos(valor){ return Math.round((Number(valor)||0)*100); }
  function emReais(centavos){ return centavos/100; }
  function toISODate(d){ return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
  function calcRecebimento(dataStr){
    const d=new Date(dataStr+'T00:00:00'),dia=d.getDate(),ano=d.getFullYear(),mes=d.getMonth();
    if(dia<=10) return toISODate(new Date(ano,mes,15));
    if(dia<=20) return toISODate(new Date(ano,mes,25));
    return toISODate(new Date(ano,mes+1,5));
  }
  function valorRecebido(d){ return d.status==='pago'?Number(d.valor||0):Math.min(Number(d.valor||0),Number(d.valorRecebido||0)); }
  function valorPendente(d){ return Math.max(0,Number(d.valor||0)-valorRecebido(d)); }
  function totaisDiarias(lista){ return lista.reduce((t,d)=>{t.total+=Number(d.valor||0);t.recebido+=valorRecebido(d);t.pendente+=valorPendente(d);return t;},{total:0,recebido:0,pendente:0}); }
  function normalizarDiaria(d){
    const item=Object.assign({},d);
    item.valor=Math.max(0,Number(item.valor)||0);
    item.valorRecebido=Math.max(0,Math.min(item.valor,Number(item.valorRecebido)||0));
    if(!['pendente','parcial','pago'].includes(item.status)) item.status=item.valorRecebido>=item.valor&&item.valor>0?'pago':item.valorRecebido>0?'parcial':'pendente';
    if(item.status==='pago') item.valorRecebido=item.valor;
    if(item.status==='pendente') item.valorRecebido=0;
    if(item.status==='parcial'&&(item.valorRecebido<=0||item.valorRecebido>=item.valor)) item.status=item.valorRecebido>=item.valor&&item.valor>0?'pago':'pendente';
    if(!dataISOValida(item.dataRecebimento)){
      if(dataISOValida(item.data)) item.dataRecebimento=calcRecebimento(item.data);
      else delete item.dataRecebimento;
    }
    if(!dataISOValida(item.recebidoEm)) delete item.recebidoEm;
    return item;
  }
  function normalizarConta(c){
    const item=Object.assign({},c);
    item.valor=Math.max(0,Number(item.valor)||0);
    if(!['pendente','pago'].includes(item.status)) item.status='pendente';
    if(!dataISOValida(item.pagoEm)) delete item.pagoEm;
    return item;
  }
  function normalizarCaixa(caixa){
    const origem=caixa&&typeof caixa==='object'&&!Array.isArray(caixa)?caixa:{};
    const normalizado=Object.assign({},origem);
    normalizado.saldoInicial=Number.isFinite(Number(origem.saldoInicial))?Number(origem.saldoInicial):0;
    normalizado.ajustes=(Array.isArray(origem.ajustes)?origem.ajustes:[]).filter(ajuste=>ajuste&&typeof ajuste==='object'&&['entrada','saida'].includes(ajuste.tipo)).map(ajuste=>{
      const item=Object.assign({},ajuste);
      item.valor=Math.max(0,Number(item.valor)||0);
      if(!dataISOValida(item.data)) delete item.data;
      return item;
    });
    return normalizado;
  }
  function agruparDiariasPorRecebimento(lista){
    const grupos=new Map();
    (Array.isArray(lista)?lista:[]).forEach(origem=>{
      const item=normalizarDiaria(origem);
      if(!dataISOValida(item.dataRecebimento)) return;
      if(!grupos.has(item.dataRecebimento)) grupos.set(item.dataRecebimento,[]);
      grupos.get(item.dataRecebimento).push(item);
    });
    return [...grupos.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([data,itens])=>{
      const totais=totaisDiarias(itens);
      return {data,itens,total:totais.total,recebido:totais.recebido,pendente:totais.pendente};
    });
  }
  function movimentosCaixa(diarias,contasFixas,caixa){
    const movimentos=[];
    (Array.isArray(diarias)?diarias:[]).forEach(origem=>{
      const item=normalizarDiaria(origem),centavos=emCentavos(valorRecebido(item));
      if(centavos<=0) return;
      const real=dataISOValida(item.recebidoEm);
      const data=real?item.recebidoEm:(dataISOValida(item.dataRecebimento)?item.dataRecebimento:null);
      movimentos.push({id:`diaria:${item.id||''}`,origem:'diaria',origemId:item.id||'',tipo:'entrada',valor:emReais(centavos),data,estimado:!real});
    });
    (Array.isArray(contasFixas)?contasFixas:[]).forEach(origem=>{
      const item=normalizarConta(origem),centavos=emCentavos(item.valor);
      if(item.status!=='pago'||centavos<=0) return;
      const real=dataISOValida(item.pagoEm);
      const data=real?item.pagoEm:(dataISOValida(item.vencimento)?item.vencimento:null);
      movimentos.push({id:`conta:${item.id||''}`,origem:'conta',origemId:item.id||'',tipo:'saida',valor:emReais(centavos),data,estimado:!real});
    });
    normalizarCaixa(caixa).ajustes.forEach((item,indice)=>{
      const centavos=emCentavos(item.valor);
      if(centavos<=0) return;
      movimentos.push({id:`ajuste:${item.id||indice}`,origem:'ajuste',origemId:item.id||'',tipo:item.tipo,valor:emReais(centavos),data:dataISOValida(item.data)?item.data:null,estimado:false,descricao:item.descricao||''});
    });
    return movimentos.sort((a,b)=>String(a.data||'9999-99-99').localeCompare(String(b.data||'9999-99-99'))||a.id.localeCompare(b.id));
  }
  // Movimento do período, não saldo acumulado. Datas legadas estimadas permanecem identificadas.
  function resumoMovimentos(movimentos,periodo){
    if(typeof periodo!=='string'||!/^\d{4}-(0[1-9]|1[0-2])(?:-\d{2})?$/.test(periodo)||(periodo.length===10&&!dataISOValida(periodo))) throw Error('periodo-invalido');
    let entradas=0,saidas=0,estimados=0;
    for(const m of movimentos){
      if(!dataISOValida(m.data)||!m.data.startsWith(periodo)) continue;
      if(m.tipo==='entrada') entradas+=emCentavos(m.valor);
      else if(m.tipo==='saida') saidas+=emCentavos(m.valor);
      else continue;
      if(m.estimado) estimados++;
    }
    return {entradas:emReais(entradas),saidas:emReais(saidas),resultado:emReais(entradas-saidas),estimados};
  }
  function saldoConsolidado(diarias,contasFixas,caixa){
    const caixaNormalizado=normalizarCaixa(caixa);
    const movimentos=movimentosCaixa(diarias,contasFixas,caixaNormalizado);
    const saldoInicialCentavos=emCentavos(caixaNormalizado.saldoInicial);
    let entradasCentavos=0,saidasCentavos=0;
    movimentos.forEach(item=>{
      if(item.tipo==='saida') saidasCentavos+=emCentavos(item.valor);
      else entradasCentavos+=emCentavos(item.valor);
    });
    return {saldoInicial:emReais(saldoInicialCentavos),entradas:emReais(entradasCentavos),saidas:emReais(saidasCentavos),saldo:emReais(saldoInicialCentavos+entradasCentavos-saidasCentavos),movimentos};
  }
  function migrarDados(dados){
    const origem=dados&&typeof dados==='object'?dados:{};
    if(Number(origem.schemaVersion||0)>SCHEMA_VERSION) throw new Error('versao-dados-incompativel');
    return Object.assign({},origem,{schemaVersion:SCHEMA_VERSION,diarias:(Array.isArray(origem.diarias)?origem.diarias:[]).map(normalizarDiaria),contasFixas:(Array.isArray(origem.contasFixas)?origem.contasFixas:[]).map(normalizarConta),eventos:Array.isArray(origem.eventos)?origem.eventos:[],clientes:Array.isArray(origem.clientes)?origem.clientes:[],perfil:origem.perfil&&typeof origem.perfil==='object'&&!Array.isArray(origem.perfil)?origem.perfil:{},caixa:normalizarCaixa(origem.caixa)});
  }
  return {SCHEMA_VERSION,dataISOValida,toISODate,calcRecebimento,valorRecebido,valorPendente,totaisDiarias,normalizarDiaria,normalizarConta,normalizarCaixa,agruparDiariasPorRecebimento,movimentosCaixa,resumoMovimentos,saldoConsolidado,migrarDados};
});
