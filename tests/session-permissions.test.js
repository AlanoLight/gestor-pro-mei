const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {test}=require('node:test');
const html=fs.readFileSync('GestorPro.html','utf8');
const source=html.slice(html.indexOf('async function atualizarPermissaoDaSessao('),html.indexOf('function lerDataNuvem('));

function fixture(){
  const CLOUD={uid:'owner',geracao:1,permissaoConsulta:0,isentoTrial:false,auth:{}};
  const user={uid:'owner',getIdTokenResult:async()=>({claims:{}})};
  CLOUD.auth.currentUser=user;
  const context=vm.createContext({CLOUD});
  vm.runInContext(source,context);
  return {CLOUD,user,read:context.atualizarPermissaoDaSessao,beforeAccess:context.atualizarPermissaoAntesDoAcesso};
}

test('somente claim boolean true concede isencao visual',async()=>{
  const {CLOUD,user,read}=fixture();
  for(const value of [undefined,false,'true',1,true]){
    user.getIdTokenResult=async()=>({claims:{gestorTrialExempt:value}});
    assert.equal(await read(user,1),true);
    assert.equal(CLOUD.isentoTrial,value===true);
  }
});

test('falha atual fecha permissao e permite tratamento de erro',async()=>{
  const {CLOUD,user,read}=fixture();
  CLOUD.isentoTrial=true;
  user.getIdTokenResult=async()=>{throw new Error('offline');};
  await assert.rejects(read(user,1),/offline/);
  assert.equal(CLOUD.isentoTrial,false);
});

test('resposta de outra sessao nao concede permissao',async()=>{
  const {CLOUD,user,read}=fixture();
  let finish;
  user.getIdTokenResult=()=>new Promise(resolve=>{finish=resolve;});
  const pending=read(user,1);
  CLOUD.uid='other'; CLOUD.geracao=2; CLOUD.auth.currentUser={uid:'other'};
  finish({claims:{gestorTrialExempt:true}});
  assert.equal(await pending,false);
  assert.equal(CLOUD.isentoTrial,false);
});

test('resposta antiga na mesma sessao nao desfaz revogacao',async()=>{
  const {CLOUD,user,read}=fixture();
  let finish;
  user.getIdTokenResult=()=>new Promise(resolve=>{finish=resolve;});
  const pending=read(user,1);
  user.getIdTokenResult=async()=>({claims:{gestorTrialExempt:false}});
  assert.equal(await read(user,1),true);
  finish({claims:{gestorTrialExempt:true}});
  assert.equal(await pending,false);
  assert.equal(CLOUD.isentoTrial,false);
});

test('falha antiga nao remove permissao de consulta mais recente',async()=>{
  const {CLOUD,user,read}=fixture();
  let fail;
  user.getIdTokenResult=()=>new Promise((resolve,reject)=>{fail=reject;});
  const pending=read(user,1);
  user.getIdTokenResult=async()=>({claims:{gestorTrialExempt:true}});
  await read(user,1);
  fail(new Error('resposta antiga'));
  assert.equal(await pending,false);
  assert.equal(CLOUD.isentoTrial,true);
});

test('renovacao durante carga e consumida antes de liberar acesso',async()=>{
  const {CLOUD,user,read,beforeAccess}=fixture();
  user.getIdTokenResult=async()=>({claims:{gestorTrialExempt:true}});
  await read(user,1);
  let calls=0;
  user.getIdTokenResult=async()=>{
    calls++;
    if(calls===1){
      CLOUD.permissaoPendente=true;
      return {claims:{gestorTrialExempt:true}};
    }
    return {claims:{gestorTrialExempt:false}};
  };
  assert.equal(await beforeAccess(user,1),true);
  assert.equal(calls,2);
  assert.equal(CLOUD.isentoTrial,false);
});
