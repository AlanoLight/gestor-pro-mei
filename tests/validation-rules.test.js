const assert=require('node:assert/strict');
const regras=require('../validation-rules.js');

assert.equal(regras.digitos('(11) 99999-9999'),'11999999999');
assert.equal(regras.validarTelefone('(11) 99999-9999'),true);
assert.equal(regras.validarTelefone('+55 (31) 99999-9999'),true);
assert.equal(regras.validarTelefone('5531999999999'),true);
assert.equal(regras.validarTelefone('+1 202 555 0198'),false);
assert.equal(regras.validarTelefone('9999-9999'),false);
assert.equal(regras.validarTelefone(''),true);
assert.equal(regras.validarCPF('529.982.247-25'),true);
assert.equal(regras.validarCPF('111.111.111-11'),false);
assert.equal(regras.validarCNPJ('04.252.011/0001-10'),true);
assert.equal(regras.validarCNPJ('00.000.000/E08G-12'),true);
assert.equal(regras.validarCNPJ('00.000.000/E08G-13'),false);
assert.equal(regras.validarDocumento('00.000.000/E08G-12'),true);
assert.equal(regras.validarPix('contato@empresa.com.br'),true);
assert.equal(regras.validarPix('chave invalida'),false);

console.log('Validacoes de telefone, documentos e PIX aprovadas.');
