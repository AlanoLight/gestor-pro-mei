const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const html=fs.readFileSync(path.join(__dirname,'..','GestorPro.html'),'utf8');

test('diarias sao agrupadas pela previsao e mantem tabela responsiva',()=>{
  assert.match(html,/function renderDiariasGroups\(\)/);
  assert.match(html,/const chave=d\.dataRecebimento\|\|'sem-previsao'/);
  assert.match(html,/class="recebimento-group"/);
  assert.match(html,/class="table-wrap responsive-cards"/);
  assert.match(html,/Recebimento em \$\{formatDate\(data\)\}/);
});

test('previsao manual e data efetiva fazem parte do formulario',()=>{
  assert.match(html,/id="diariaPrevisao" required/);
  assert.match(html,/id="btnRestaurarPrevisao"/);
  assert.match(html,/id="diariaRecebidoEm"/);
  assert.match(html,/dataRecebimento, recebidoEm:recebidoEm\|\|undefined/);
  assert.match(html,/A mesma previsão será aplicada a todas/);
});

test('conta consolidada permite definir o saldo exato e limita o historico',()=>{
  assert.match(html,/BusinessRules\.saldoConsolidado\(APP\.diarias,APP\.contasFixas,APP\.caixa\)/);
  assert.match(html,/id="btnAjustarSaldo"/);
  assert.match(html,/id="modalHistoricoSaldo"/);
  assert.match(html,/APP\.caixa\.ajustes\.length>=500/);
  assert.match(html,/>Alterar valor<\/button>/);
  assert.match(html,/const diferenca=Math\.round\(\(novoSaldo-saldoAtual\)\*100\)\/100/);
  assert.match(html,/Saldo alterado manualmente de/);
  assert.doesNotMatch(html,/id="ajusteSaldoTipo"/);
  assert.match(html,/function parseMoneyBR\(valor\)/);
  assert.match(html,/parseMoneyBR\(campoSaldo\.value\)/);
  assert.match(html,/placeholder="Ex: 1\.500,00"/);
  assert.match(html,/c\.pagoEm = c\.status==='pago' \? toISODate\(new Date\(\)\) : undefined/);
  assert.match(html,/APP\.caixa\.ajustes=APP\.caixa\.ajustes\.slice\(0,500\)/);
  assert.match(html,/dados\.caixa\.ajustes\.length>500/);
});

test('edicao legada nao transforma previsao ou vencimento em data real',()=>{
  assert.match(html,/diaria && diaria\.recebidoEm \? diaria\.recebidoEm : ''/);
  assert.match(html,/conta && conta\.pagoEm \? conta\.pagoEm : ''/);
  assert.doesNotMatch(html,/diaria\.recebidoEm \? diaria\.recebidoEm : \(diaria\.dataRecebimento/);
  assert.doesNotMatch(html,/conta\.pagoEm \? conta\.pagoEm : \(conta\.vencimento/);
});

test('conta de gastos diarios acumula valor e permanece nas competencias',()=>{
  assert.match(html,/function contaGastosDiarios\(conta\)/);
  assert.match(html,/function contaPertenceCompetencia\(conta,competencia\)/);
  assert.match(html,/function contaVenceNaData\(conta,data\)/);
  assert.match(html,/id="modalGastoDiario"/);
  assert.match(html,/title="Adicionar gasto"/);
  assert.match(html,/conta\.valor=Math\.round\(\(Number\(conta\.valor\|\|0\)\+valor\)\*100\)\/100/);
  assert.match(html,/id="contaGastosDiariosHistorico" style="display:none"/);
  assert.match(html,/conta\.gastosDiarios\.length>=500/);
});

test('contas podem ser escolhidas individualmente para o mes seguinte',()=>{
  assert.match(html,/id="btnCopiarContas">Copiar do mês anterior/);
  assert.match(html,/id="modalCopiarContas"/);
  assert.match(html,/name="contaParaCopiar"/);
  assert.match(html,/function competenciaAnterior\(competencia\)/);
  assert.match(html,/function vencimentoNaCompetencia\(vencimento,competencia\)/);
  assert.match(html,/status:'pendente'/);
  assert.match(html,/As contas escolhidas já existem no mês de destino/);
  assert.match(html,/!contaGastosDiarios\(c\)/);
});

test('envio ao Firestore omite datas indefinidas e conserva datas efetivas',()=>{
  const vm=require('node:vm');
  const funcao=html.slice(html.indexOf('function dadosParaNuvem()'),html.indexOf('let filaSalvamento'));
  const APP={
    diarias:[{status:'pendente',recebidoEm:undefined},{status:'parcial',recebidoEm:'2026-12-08'}],
    contasFixas:[{status:'pago',pagoEm:'2026-12-07'}],
    eventos:[],clientes:[],perfil:{},recursos:{},onboarding:{}
  };
  const contexto={APP,SCHEMA_VERSION:1,BusinessRules:require('../business-rules.js'),
    firebase:{firestore:{FieldValue:{serverTimestamp:()=>42}}}};
  const enviar=vm.runInNewContext(funcao+';dadosParaNuvem',contexto);
  const primeiro=enviar();
  assert.equal(Object.hasOwn(primeiro.diarias[0],'recebidoEm'),false);
  assert.equal(primeiro.diarias[1].recebidoEm,'2026-12-08');
  assert.equal(primeiro.contasFixas[0].pagoEm,'2026-12-07');
  Object.assign(APP.contasFixas[0],{status:'pendente',pagoEm:undefined});
  const segundo=enviar();
  assert.equal(Object.hasOwn(segundo.contasFixas[0],'pagoEm'),false);
  assert.equal(primeiro.contasFixas[0].pagoEm,'2026-12-07');
});

test('consulta mensal, retomada por usuário e recebimentos agrupados',()=>{
  const vm=require('node:vm');
  const regras=require('../business-rules.js');
  const storage=new Map();
  const APP={currentPage:'diarias',clientes:[{id:'a',nome:'Cliente A'}],diarias:[
    {id:'1',clienteId:'a',local:'Evento A',data:'2026-11-28',dataRecebimento:'2026-12-05',valor:350,status:'pendente'},
    {id:'2',clienteId:'a',local:'Evento B',data:'2026-11-29',dataRecebimento:'2026-12-05',valor:350,valorRecebido:100,status:'parcial'},
    {id:'3',clienteId:'b',local:'Evento A',data:'2026-12-01',dataRecebimento:'2026-12-05',valor:90,status:'pendente'},
    {id:'4',clienteId:'a',local:'Evento A',data:'2026-11-30',dataRecebimento:'2026-12-05',valor:20,status:'pago'}
  ]};
  const CLOUD={uid:'testeA',pronto:true};
  const ctx=vm.createContext({APP,CLOUD,PAGE_TITLES:{diarias:true},valorPendente:regras.valorPendente,sessionStorage:{
    setItem:(key,v)=>storage.set(key,v),getItem:key=>storage.get(key)
  }});
  const run=code=>vm.runInContext(code,ctx);
  run(html.slice(html.indexOf('let diariasFilterStatus'),html.indexOf('function renderDiariasRows')));
  run(html.slice(html.indexOf('function agruparProximosRecebimentos'),html.indexOf('function renderDashboard')));
  run("criterioMes='trabalho'; diariasFilterMes='2026-11'");
  assert.equal(run('diariasFiltradas().length'),3);
  run("criterioMes='recebimento'");
  assert.equal(run('diariasFiltradas().length'),0);
  run("diariasFilterMes=''; diariasFilterStatus='parcial'; diariasSearch='Evento B'; guardarVista()");
  CLOUD.uid='testeB';
  run('restaurarVista()');
  assert.equal(APP.currentPage,'dashboard');
  assert.equal(run('diariasSearch'),'');
  CLOUD.uid='testeA';
  run('restaurarVista()');
  assert.equal(APP.currentPage,'diarias');
  assert.equal(run('diariasFilterMes'),'');
  assert.equal(run('diariasSearch'),'Evento B');
  assert.equal(run('diariasFilterStatus'),'parcial');
  const grupos=run('agruparProximosRecebimentos(APP.diarias)');
  assert.equal(grupos.length,2);
  const grupo=grupos.find(g=>g.itens.length===2);
  assert.equal(grupo.centavos,60000);
  assert.equal(grupo.local,'Cliente A');
});
