(function(root){
  const STORAGE_KEY='gestorPro_theme_v1';
  const VALIDOS=new Set(['sistema','claro','escuro']);
  const PRESETS={moderno:{schemaVersion:1,preset:'moderno',corPrincipal:'#22D3EE',intensidade:70},clean:{schemaVersion:1,preset:'clean',corPrincipal:'#087E8B',intensidade:45},neon:{schemaVersion:1,preset:'neon',corPrincipal:'#A855F7',intensidade:90}};
  const PROPS=['--primary','--primary-hover','--accent','--border','--pro-active','--pro-highlight','--pro-focus','--pro-primary-text'];
  let escolhaAtual='escuro',media=null,ouvindoSistema=false;
  function normalizar(valor){return VALIDOS.has(valor)?valor:(valor==='azul'||valor==='aura'?'escuro':'escuro');}
  function preferenciaSistema(){return root.matchMedia&&root.matchMedia('(prefers-color-scheme: light)').matches?'claro':'escuro';}
  function resolvido(escolha){return escolha==='sistema'?preferenciaSistema():escolha;}
  function atualizarMeta(tema){let meta=document.querySelector('meta[name="theme-color"]');if(!meta){meta=document.createElement('meta');meta.name='theme-color';document.head.appendChild(meta);}meta.content=tema==='claro'?'#f4f7fb':'#070b1c';}
  function aplicar(valor,opcoes={}){escolhaAtual=normalizar(valor);const tema=resolvido(escolhaAtual);document.documentElement.dataset.theme=tema;document.documentElement.dataset.themeChoice=escolhaAtual;document.documentElement.style.colorScheme=tema==='claro'?'light':'dark';atualizarMeta(tema);if(opcoes.persistir!==false){try{localStorage.setItem(STORAGE_KEY,escolhaAtual);}catch(_){}}document.dispatchEvent(new CustomEvent('gestor:themechange',{detail:{escolha:escolhaAtual,tema}}));if(!ouvindoSistema&&root.matchMedia){media=root.matchMedia('(prefers-color-scheme: light)');media.addEventListener?.('change',()=>{if(escolhaAtual==='sistema')aplicar('sistema',{persistir:false});});ouvindoSistema=true;}return {escolha:escolhaAtual,tema};}
  function aplicarSalvo(){let salvo='escuro';try{salvo=localStorage.getItem(STORAGE_KEY)||'escuro';}catch(_){}return aplicar(salvo,{persistir:false});}
  function alternarRapido(){return aplicar(resolvido(escolhaAtual)==='escuro'?'claro':'escuro');}
  function escolha(){return escolhaAtual;}
  function hexValido(valor){return typeof valor==='string'&&/^#[0-9A-F]{6}$/i.test(valor);}
  function limitar(valor,min,max){return Math.min(max,Math.max(min,Number(valor)));}
  function hexRgb(hex){const n=parseInt(hex.slice(1),16);return {r:(n>>16)&255,g:(n>>8)&255,b:n&255};}
  function rgbHex({r,g,b}){return '#'+[r,g,b].map(v=>Math.round(limitar(v,0,255)).toString(16).padStart(2,'0')).join('').toUpperCase();}
  function misturar(a,b,peso){const x=hexRgb(a),y=hexRgb(b),p=limitar(peso,0,1);return rgbHex({r:x.r+(y.r-x.r)*p,g:x.g+(y.g-x.g)*p,b:x.b+(y.b-x.b)*p});}
  function luminancia(hex){return Object.values(hexRgb(hex)).map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);}
  function contraste(a,b){const x=luminancia(a),y=luminancia(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
  function garantirContraste(cor,fundo,minimo){if(contraste(cor,fundo)>=minimo)return cor;const destino=luminancia(fundo)>.45?'#000000':'#FFFFFF';for(let passo=.1;passo<=1;passo+=.1){const ajustada=misturar(cor,destino,passo);if(contraste(ajustada,fundo)>=minimo)return ajustada;}return destino;}
  function normalizarPersonalizacao(valor){const nome=PRESETS[valor?.preset]?valor.preset:'moderno',base=PRESETS[nome];return {schemaVersion:1,preset:nome,corPrincipal:hexValido(valor?.corPrincipal)?valor.corPrincipal.toUpperCase():base.corPrincipal,intensidade:Number.isInteger(valor?.intensidade)?limitar(valor.intensidade,25,100):base.intensidade};}
  function preset(nome){return normalizarPersonalizacao(PRESETS[nome]||PRESETS.moderno);}
  function derivarPersonalizacao(valor){const config=normalizarPersonalizacao(valor),forca=config.intensidade/100,tema=resolvido(escolhaAtual),surface=tema==='claro'?'#FFFFFF':'#0B1230',primary=garantirContraste(config.corPrincipal,surface,4.5),destinoHover=tema==='claro'?'#000000':'#FFFFFF',rgb=Object.values(hexRgb(primary)).join(',');const hover=misturar(primary,destinoHover,.10+.08*forca),active=misturar(primary,destinoHover,.18+.08*forca),accent=garantirContraste(misturar(primary,'#F43F8D',.22+.18*forca),surface,3),border=garantirContraste(misturar(primary,surface,.28),surface,3),primaryText=contraste(primary,'#000000')>=contraste(primary,'#FFFFFF')?'#000000':'#FFFFFF';return {...config,primary,hover,active,accent,border,highlight:`rgba(${rgb},${(.07+.12*forca).toFixed(2)})`,focus:border,primaryText,contrastRatio:Number(contraste(primary,primaryText).toFixed(2)),surfaceContrast:Number(contraste(primary,surface).toFixed(2))};}
  function aplicarPersonalizacao(valor,elemento=document.documentElement){const d=derivarPersonalizacao(valor),props={'--primary':d.primary,'--primary-hover':d.hover,'--accent':d.accent,'--border':d.border,'--pro-active':d.active,'--pro-highlight':d.highlight,'--pro-focus':d.focus,'--pro-primary-text':d.primaryText};Object.entries(props).forEach(([nome,valor])=>elemento.style.setProperty(nome,valor));elemento.dataset.proCustomization=d.preset;return d;}
  function limparPersonalizacao(elemento=document.documentElement){PROPS.forEach(nome=>elemento.style.removeProperty(nome));delete elemento.dataset.proCustomization;}
  root.ThemeEngine={normalizar,resolvido,aplicar,aplicarSalvo,alternarRapido,escolha,normalizarPersonalizacao,derivarPersonalizacao,aplicarPersonalizacao,limparPersonalizacao,preset,hexValido,contraste,storageKey:STORAGE_KEY};
})(window);
