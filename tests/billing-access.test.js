'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('GestorPro.html','utf8');
const accessSource=html.slice(html.indexOf('function lerDataNuvem('),html.indexOf('function mostrarTelaPlano('));
const day=86400000;
function state(assinatura,claim=false){
  const ctx=vm.createContext({CLOUD:{uid:'owner',assinatura,isentoTrial:claim},Date});
  vm.runInContext(accessSource,ctx);
  return ctx.estadoAssinatura();
}
test('v2 pendente e autorizacao sem trial nao liberam acesso',()=>{
  assert.equal(state({versao:2,plano:'aguardando_cartao'}).ativo,false);
  assert.equal(state({versao:2,plano:'aguardando_cartao',mpStatus:'authorized'}).ativo,false);
});
test('v2 trial exige janela de no maximo sete dias e expira',()=>{
  const now=Date.now();
  const base={versao:2,plano:'teste',testeIniciadoEm:new Date(now-day),testeTerminaEm:new Date(now+6*day)};
  assert.equal(state(base).ativo,true);
  assert.equal(state({...base,testeTerminaEm:new Date(now+7*day)}).ativo,false);
  assert.equal(state({...base,testeTerminaEm:new Date(now-1000)}).ativo,false);
  assert.equal(state({...base,testeIniciadoEm:new Date(now+day)}).ativo,false);
  assert.equal(state({...base,testeTerminaEm:null}).ativo,false);
});
test('v2 pago tem fim obrigatorio; cancelar preserva somente periodo concedido',()=>{
  assert.equal(state({versao:2,plano:'mensal'}).ativo,false);
  assert.equal(state({versao:2,plano:'mensal',acessoAte:new Date(Date.now()-1)}).ativo,false);
  assert.equal(state({versao:2,plano:'mensal',mpStatus:'cancelled',acessoAte:new Date(Date.now()+day)}).ativo,true);
  assert.equal(state({versao:2,plano:'inativo',acessoAte:new Date(Date.now()+day)}).ativo,false);
});
test('legado preserva 24h e mensal; claim nao muda assinatura',()=>{
  assert.equal(state({plano:'mensal'}).ativo,true);
  assert.equal(state({plano:'teste',testeIniciadoEm:new Date(Date.now()-day/2)}).ativo,true);
  assert.equal(state({plano:'teste',testeIniciadoEm:new Date(Date.now()-day*2)}).ativo,false);
  assert.equal(state({plano:'inativo',testeIniciadoEm:new Date()}).ativo,false);
  const pending={versao:2,plano:'aguardando_cartao'};
  assert.equal(state(pending,true).plano,'isento');
  assert.equal(pending.plano,'aguardando_cartao');
});
test('snapshot de assinatura sem nova revisao atualiza acesso; sessao antiga ignorada',()=>{
  let callback,updates=0,starts=0;
  const CLOUD={geracao:1,pronto:true,revisao:7,assinatura:{ativo:false}};
  const ctx=vm.createContext({CLOUD,salvamentoPendente:false,
    estadoAssinatura:()=>({ativo:CLOUD.assinatura?.ativo===true}),
    atualizarAcessoComercial:()=>updates++,iniciarOnboardingUsuario:()=>starts++,
    aplicarDadosNuvem:()=>{throw new Error('Nao deve substituir arrays na mesma revisao');}
  });
  const source=html.slice(html.indexOf('function iniciarEscutaNuvem('),html.indexOf('function normalizarDiaria('));
  vm.runInContext(source,ctx);
  ctx.iniciarEscutaNuvem({onSnapshot:fn=>{callback=fn;return ()=>{};}});
  callback({exists:true,metadata:{hasPendingWrites:false},data:()=>({revisao:7,assinatura:{ativo:true}})});
  assert.equal(updates,1); assert.equal(starts,1);
  CLOUD.geracao=2;
  callback({exists:true,metadata:{hasPendingWrites:false},data:()=>({revisao:8,assinatura:{ativo:false}})});
  assert.equal(updates,1); assert.equal(CLOUD.assinatura.ativo,true);
});
