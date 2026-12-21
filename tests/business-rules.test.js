const assert = require('node:assert/strict');
const api = require('../business-rules.js');

assert.equal(api.calcRecebimento('2026-08-01'), '2026-08-15');
assert.equal(api.calcRecebimento('2026-08-10'), '2026-08-15');
assert.equal(api.calcRecebimento('2026-08-11'), '2026-08-25');
assert.equal(api.calcRecebimento('2026-08-20'), '2026-08-25');
assert.equal(api.calcRecebimento('2026-08-21'), '2026-09-05');
assert.equal(api.calcRecebimento('2026-12-31'), '2027-01-05');
assert.equal(api.dataISOValida('2028-02-29'), true);
assert.equal(api.dataISOValida('2026-02-29'), false);
assert.equal(api.dataISOValida('2026-13-01'), false);

const itens = [
  { valor: 100, status: 'pendente', valorRecebido: 0 },
  { valor: 200, status: 'parcial', valorRecebido: 75 },
  { valor: 300, status: 'pago', valorRecebido: 0 }
];
assert.deepEqual(api.totaisDiarias(itens), { total:600, recebido:375, pendente:225 });
assert.equal(api.valorRecebido({valor:100,status:'parcial',valorRecebido:150}), 100);
assert.equal(api.valorPendente({valor:100,status:'parcial',valorRecebido:40}), 60);

const legado = api.migrarDados({
  diarias:[{data:'2026-08-01',valor:100,valorRecebido:40,status:'antigo'}],
  contasFixas:[{valor:-20,status:'desconhecido'}]
});
assert.equal(legado.schemaVersion, 1);
assert.equal(legado.diarias[0].status, 'parcial');
assert.equal(legado.diarias[0].dataRecebimento, '2026-08-15');
assert.equal(legado.contasFixas[0].valor, 0);
assert.equal(legado.contasFixas[0].status, 'pendente');
assert.throws(()=>api.migrarDados({schemaVersion:2}), /versao-dados-incompativel/);

const preservado=api.migrarDados({
  onboarding:{concluido:true},recursos:{personalizacaoPro:true},personalizacao:{cor:'#123456'},extra:'mantido',
  caixa:{saldoInicial:12.345,apelido:'Principal',ajustes:[{id:'a',tipo:'saida',valor:'2.34',data:'2026-09-08',nota:'x'}]},
  diarias:[{id:'d',data:'2026-09-01',dataRecebimento:'2026-09-30',recebidoEm:'invalida',valor:10,status:'pago',extraDiaria:true}],
  contasFixas:[{id:'c',valor:5,status:'pago',pagoEm:'2026-09-09',extraConta:true}]
});
assert.deepEqual(preservado.onboarding,{concluido:true});
assert.deepEqual(preservado.recursos,{personalizacaoPro:true});
assert.deepEqual(preservado.personalizacao,{cor:'#123456'});
assert.equal(preservado.extra,'mantido');
assert.equal(preservado.caixa.apelido,'Principal');
assert.equal(preservado.caixa.ajustes[0].nota,'x');
assert.equal(preservado.diarias[0].dataRecebimento,'2026-09-30');
assert.equal('recebidoEm' in preservado.diarias[0],false);
assert.equal(preservado.diarias[0].extraDiaria,true);
assert.equal(preservado.contasFixas[0].pagoEm,'2026-09-09');
assert.equal(preservado.contasFixas[0].extraConta,true);

const grupos=api.agruparDiariasPorRecebimento([
  {id:'1',dataRecebimento:'2026-10-05',valor:100,status:'pendente'},
  {id:'2',dataRecebimento:'2026-09-25',valor:200,status:'parcial',valorRecebido:50},
  {id:'3',dataRecebimento:'2026-09-25',valor:300,status:'pago'},
  {id:'4',data:'invalida',valor:400,status:'pago'}
]);
assert.equal(grupos.length,2);
assert.equal(grupos[0].data,'2026-09-25');
assert.deepEqual({total:grupos[0].total,recebido:grupos[0].recebido,pendente:grupos[0].pendente},{total:500,recebido:350,pendente:150});
assert.deepEqual(grupos[0].itens.map(item=>item.id),['2','3']);

const saldo=api.saldoConsolidado([
  {id:'p',valor:100,status:'parcial',valorRecebido:40,recebidoEm:'2026-09-08',dataRecebimento:'2026-09-15'},
  {id:'l',valor:25.55,status:'pago',dataRecebimento:'2026-09-25'},
  {id:'x',valor:999,status:'pendente',dataRecebimento:'2026-09-25'}
],[
  {id:'c1',valor:10.10,status:'pago',pagoEm:'2026-09-09',vencimento:'2026-09-20'},
  {id:'c2',valor:3.33,status:'pago',vencimento:'2026-09-21'},
  {id:'c3',valor:500,status:'pendente',vencimento:'2026-09-21'}
],{saldoInicial:1.01,ajustes:[
  {id:'in',tipo:'entrada',valor:.1,data:'2026-09-10'},
  {id:'out',tipo:'saida',valor:.2,data:'2026-09-11'},
  {id:'zero',tipo:'entrada',valor:0,data:'2026-09-12'}
]});
assert.equal(saldo.entradas,65.65);
assert.equal(saldo.saidas,13.63);
assert.equal(saldo.saldo,53.03);
assert.equal(saldo.movimentos.length,6);
assert.equal(saldo.movimentos.find(item=>item.id==='diaria:p').estimado,false);
assert.equal(saldo.movimentos.find(item=>item.id==='diaria:l').estimado,true);
assert.equal(saldo.movimentos.find(item=>item.id==='conta:c2').estimado,true);
assert.equal(saldo.movimentos.some(item=>item.id==='diaria:x'),false);
assert.equal(api.saldoConsolidado([],[],{saldoInicial:-10,ajustes:[{tipo:'invalido',valor:100}]}).saldo,-10);


// Regressão: mesmo dia em meses diferentes e recebimento parcial em mês posterior.
const periodos=api.movimentosCaixa([
  {id:'a',data:'2026-11-08',valor:350,valorRecebido:150,status:'parcial',recebidoEm:'2026-12-08'},
  {id:'b',data:'2026-11-08',valor:900,status:'pago',recebidoEm:'2026-11-08'},
  {id:'c',data:'2026-12-08',valor:500,status:'pendente',dataRecebimento:'2026-12-08'},
  {id:'d',data:'2026-12-09',valor:20,status:'pago',dataRecebimento:'2026-12-09'}
],[
  {id:'e',valor:100,status:'pago',pagoEm:'2026-12-08',vencimento:'2026-11-08'},
  {id:'f',valor:50,status:'pendente',vencimento:'2026-12-08'}
],{saldoInicial:1000,ajustes:[{id:'g',tipo:'saida',valor:10,data:'2026-12-08'}]});
assert.deepEqual(api.resumoMovimentos(periodos,'2026-12-08'),{entradas:150,saidas:110,resultado:40,estimados:0});
assert.deepEqual(api.resumoMovimentos(periodos,'2026-11'),{entradas:900,saidas:0,resultado:900,estimados:0});
assert.deepEqual(api.resumoMovimentos(periodos,'2026-12'),{entradas:170,saidas:110,resultado:60,estimados:1});
assert.deepEqual(api.resumoMovimentos(periodos,'2027-01'),{entradas:0,saidas:0,resultado:0,estimados:0});
assert.throws(()=>api.resumoMovimentos(periodos,'2026'),/periodo-invalido/);

console.log('Regras financeiras, caixa e migracao: verificacoes aprovadas.');
