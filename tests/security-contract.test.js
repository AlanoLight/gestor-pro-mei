const assert=require('node:assert/strict');
const fs=require('node:fs');

const app=fs.readFileSync('GestorPro.html','utf8');
const landing=fs.readFileSync('index.html','utf8');
const rules=fs.readFileSync('firestore.rules.txt','utf8');
const functions=fs.readFileSync('functions/index.js','utf8');
const billing=fs.readFileSync('functions/billing-v2.js','utf8');
const config=fs.readFileSync('firebase-config.js','utf8');

assert.match(rules,/request\.auth\.uid == uid/);
assert.match(rules,/request\.resource\.data\.assinatura == resource\.data\.assinatura/);
assert.match(rules,/request\.resource\.data\.recursos == resource\.data\.recursos/);
assert.match(rules,/request\.resource\.data\.recursos\.personalizacaoPro == false/);
assert.match(rules,/personalizacaoPermitida\(\)/);
// Contrato textual de compatibilidade; nao substitui execucao no Emulator.
const rulesWithoutComments=rules.replace(/\/\/[^\r\n]*/g,'');
const createRule=rulesWithoutComments.match(/allow create:([\s\S]*?);/)[1];
const updateRule=rulesWithoutComments.match(/allow update:([\s\S]*?);/)[1];
assert.match(createRule,/if dono\(\)/);
assert.match(createRule,/dadosBasicosValidos\(\)/);
assert.match(createRule,/!request\.resource\.data\.keys\(\)\.hasAny\(\['recursos'\]\)\s*\|\| request\.resource\.data\.recursos\.personalizacaoPro == false/);
assert.match(createRule,/testeInicialValido\(request\.resource\.data\)/);
assert.match(updateRule,/recursosProtegidos\(\)/);
assert.match(updateRule,/personalizacaoPermitida\(\)/);
assert.doesNotMatch(rules,/allow (?:create|update): if administrador\(\)/);
assert.doesNotMatch(app+rules,/EMAILS_ADMINISTRADORES|alanolighttec@gmail\.com|zangado@gmail\.com/);
assert.match(rules,/request\.auth\.token\.get\('gestorTrialExempt', false\) == true/);
assert.match(app,/onIdTokenChanged/);
assert.match(app,/const geracao=CLOUD\.geracao/);
assert.match(app,/const uidSessao=CLOUD\.uid/);
assert.match(app,/geracao!==CLOUD\.geracao \|\| uidSessao!==CLOUD\.uid/);
assert.match(app,/onboarding:APP\.onboarding,recursos:APP\.recursos,personalizacao:APP\.personalizacao/);
assert.match(billing,/checkoutTentativaId/);
assert.match(billing,/reconciliacaoNecessaria/);
assert.match(billing,/data\?\.schemaVersion!==1/);
assert.match(billing,/payment\.status==='approved'/);
assert.match(billing,/testeTerminaEm/);
assert.match(billing,/Number\(r\.transaction_amount\)===PRICE/);
assert.match(functions,/WebhookSignatureValidator\.validate/);
assert.match(landing,/recursos:\{personalizacaoPro:false\}/);
assert.doesNotMatch(config+app+landing,/APP_USR-[0-9A-Za-z-]{20,}|MERCADOPAGO_ACCESS_TOKEN\s*[:=]\s*['"][^'"]+/);

console.log('Contratos de sessao, entitlement e pagamento aprovados por inspecao estatica.');
