const {test}=require('node:test');
const assert=require('node:assert/strict');
const {criarFilaGestor,previsaoGestor}=require('../gestor-sync');
const {valorPendente}=require('../business-rules');
const {separar,recompor}=require('../tools/ensaio');
const {resumir}=require('../tools/painel');
function ambiente(){
  const mapa=new Map(), avisos=[];
  const storage={get length(){return mapa.size},key:i=>[...mapa.keys()][i],getItem:k=>mapa.get(k),setItem:(k,v)=>mapa.set(k,v),removeItem:k=>mapa.delete(k)};
  return {uid:'a',origem:'aba',online:()=>true,storage,avisos,avisar:(t,m)=>avisos.push(t),gravar:async()=>{}};
}
test('rascunho sobrevive ao fechamento, isolado por conta',async()=>{
  const a=ambiente();
  const f=criarFilaGestor({...a,online:()=>false});
  assert.equal(await f.enviar({diarias:[1]},3),false);
  f.fechar();
  assert.equal(criarFilaGestor({...a,uid:'b'}).pendencias().length,0);
  const novo=criarFilaGestor({...a,origem:'aba2'});
  assert.deepEqual(novo.pendencias()[0].dados.diarias,[1]);
});
test('falha preserva pendência até nova tentativa confirmada',async()=>{
  let n=0;
  const f=criarFilaGestor({...ambiente(),gravar:async()=>{if(!n++)throw Error();}});
  assert.equal(await f.enviar({v:1},0),false);
  assert.equal(f.pendente(),true);
  assert.equal(await f.tentar(),true);
  assert.equal(f.pendencias().length,0);
});
test('duas alterações na mesma fila avançam revisão sem falso sucesso',async()=>{
  const a=ambiente(), gravados=[];
  const f=criarFilaGestor({...a,gravar:async(d,r)=>gravados.push([d.v,r])});
  const p=f.enviar({v:1},5);f.enviar({v:2},5);
  assert.equal(await p,true);
  assert.deepEqual(gravados,[[1,5],[2,6]]);
  assert.deepEqual(a.avisos,['saving','saving','saved']);
});
test('conflito mantém cópia e nunca força revisão',async()=>{
  const f=criarFilaGestor({...ambiente(),gravar:async()=>{throw {code:'gestor/conflito'}}});
  await f.enviar({v:1},2);await f.tentar();
  assert.equal(f.pendencias()[0].base,2);
});
test('encerrar sessão durante gravação não confirma sucesso em outra conta',async()=>{
  const a=ambiente(),f=criarFilaGestor(a);
  const p=f.enviar({v:1},0);f.fechar();await p;
  assert.ok(!a.avisos.includes('saved'));
});
test('saldo de 500 menos reserva de 120 mais 350 restantes = 730',()=>{
  const d=['2026-12-10','2026-12-15','2027-01-05'].map(dataRecebimento=>({dataRecebimento,valor:650,valorRecebido:300,status:'parcial'}));
  assert.deepEqual(previsaoGestor(d,[{valor:120},{valor:35,status:'pago'}],500,'2026-12-12',valorPendente),
    {despesas:120,entradas:350,atrasado:350,reservado:380,projetado:730});
});
test('migração recupera ordem, caixa e totais sem duplicar itens',()=>{
  const d={diarias:[{id:'a/1',valor:3},{id:'b',valor:50}],clientes:[],eventos:[],contasFixas:[],caixa:{saldoInicial:15},revisao:4};
  const s=separar(d);s.colecoes.diarias.reverse();assert.deepEqual(recompor(s),d);
  assert.throws(()=>separar({...d,diarias:[d.diarias[0],d.diarias[0]]}));
});
test('painel administrativo omite identificadores e não confunde teste com mensal',()=>{
  const a=resumir([{fields:{perfil:{nome:'sigiloso'},assinatura:{mapValue:{fields:{versao:{integerValue:'2'},plano:{stringValue:'aguardando_cartao'}}}}}}]);
  assert.equal(a.aguardando,1);assert.equal(a.mensal,0);assert.ok(!JSON.stringify(a).includes('sigiloso'));
});
