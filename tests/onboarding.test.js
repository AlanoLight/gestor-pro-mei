const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const contexto={window:{}};
vm.createContext(contexto);
vm.runInContext(fs.readFileSync('onboarding.js','utf8'),contexto);
const onboarding=contexto.window.OnboardingUI;

assert.deepEqual(
  JSON.parse(JSON.stringify(onboarding.normalizar({concluido:false,etapaAtual:'cliente',relatoriosVisto:false,pausado:true}))),
  {concluido:false,etapaAtual:'cliente',relatoriosVisto:false,pausado:true}
);
assert.equal(onboarding.normalizar({etapaAtual:'etapa-inexistente'}).etapaAtual,'boasVindas');
assert.equal(onboarding.normalizar({concluido:true}).concluido,true);
assert.equal(onboarding.normalizar(null).pausado,false);

console.log('Estado do onboarding: normalizacao e retomada aprovadas.');
