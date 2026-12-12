const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const storage=new Map();
const valoresCss=new Map();
const rootElement={dataset:{},style:{colorScheme:'',setProperty:(k,v)=>valoresCss.set(k,v),removeProperty:k=>valoresCss.delete(k)}};
const document={
  documentElement:rootElement,
  querySelector:()=>null,
  createElement:()=>({}),
  head:{appendChild:()=>{}},
  dispatchEvent:()=>{}
};
const window={document,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},matchMedia:()=>({matches:true,addEventListener:()=>{}}),CustomEvent:function(){}};
const contexto={window,document,localStorage:window.localStorage,CustomEvent:window.CustomEvent};
vm.createContext(contexto);
vm.runInContext(fs.readFileSync('theme-engine.js','utf8'),contexto);
const tema=window.ThemeEngine;

assert.equal(tema.normalizar('claro'),'claro');
assert.equal(tema.normalizar('sistema'),'sistema');
assert.equal(tema.normalizar('azul'),'escuro');
assert.equal(tema.aplicar('sistema').tema,'claro');
assert.equal(rootElement.dataset.theme,'claro');
assert.equal(storage.get(tema.storageKey),'sistema');
assert.equal(tema.alternarRapido().escolha,'escuro');
assert.equal(rootElement.dataset.theme,'escuro');

assert.equal(tema.hexValido('#22D3EE'),true);
assert.equal(tema.hexValido('red'),false);
assert.deepEqual(JSON.parse(JSON.stringify(tema.normalizarPersonalizacao({preset:'invalido',corPrincipal:'red',intensidade:500}))),{schemaVersion:1,preset:'moderno',corPrincipal:'#22D3EE',intensidade:100});
const derivada=tema.derivarPersonalizacao({preset:'clean',corPrincipal:'#FFFFFF',intensidade:45});
assert.ok(derivada.contrastRatio>=4.5);
assert.ok(derivada.surfaceContrast>=4.5);
for(const escolha of ['claro','escuro']){
  tema.aplicar(escolha,{persistir:false});
  for(const cor of ['#FFFFFF','#F8FAFC','#777777','#000000','#070B1C']){
    const acessivel=tema.derivarPersonalizacao({preset:'moderno',corPrincipal:cor,intensidade:70});
    assert.ok(acessivel.contrastRatio>=4.5,`${cor} precisa de texto legivel em ${escolha}`);
    assert.ok(acessivel.surfaceContrast>=4.5,`${cor} precisa aparecer na superficie ${escolha}`);
  }
}
tema.aplicarPersonalizacao({preset:'neon',corPrincipal:'#A855F7',intensidade:90});
assert.equal(valoresCss.get('--primary'),'#A855F7');
assert.equal(rootElement.dataset.proCustomization,'neon');
tema.limparPersonalizacao();
assert.equal(valoresCss.has('--primary'),false);
assert.equal(rootElement.dataset.proCustomization,undefined);

console.log('Theme Engine: temas gratuitos, personalizacao PRO e contraste aprovados.');
