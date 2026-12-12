(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  root.ValidationRules=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  function digitos(valor){ return String(valor||'').replace(/\D/g,''); }

  function validarCPF(valor){
    const numero=digitos(valor);
    if(numero.length!==11 || /^(\d)\1+$/.test(numero)) return false;
    const calcular=tamanho=>{
      let soma=0;
      for(let i=0;i<tamanho;i++) soma+=Number(numero[i])*(tamanho+1-i);
      const resto=(soma*10)%11;
      return resto===10?0:resto;
    };
    return calcular(9)===Number(numero[9]) && calcular(10)===Number(numero[10]);
  }

  function validarCNPJ(valor){
    const numero=String(valor||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
    if(!/^[A-Z0-9]{12}[0-9]{2}$/.test(numero) || /^(\d)\1+$/.test(numero)) return false;
    const valorCaractere=caractere=>caractere.charCodeAt(0)-48;
    const calcular=tamanho=>{
      const pesos=tamanho===12?[5,4,3,2,9,8,7,6,5,4,3,2]:[6,5,4,3,2,9,8,7,6,5,4,3,2];
      const soma=numero.slice(0,tamanho).split('').reduce((total,caractere,i)=>total+valorCaractere(caractere)*pesos[i],0);
      const resto=soma%11;
      return resto<2?0:11-resto;
    };
    return calcular(12)===Number(numero[12]) && calcular(13)===Number(numero[13]);
  }

  function validarDocumento(valor){
    if(!String(valor||'').trim()) return true;
    const documento=String(valor).toUpperCase().replace(/[^A-Z0-9]/g,'');
    return /^\d{11}$/.test(documento)?validarCPF(documento):validarCNPJ(documento);
  }

  function validarTelefone(valor){
    const texto=String(valor||'').trim();
    if(!texto) return true;
    if(texto.startsWith('+') && !texto.startsWith('+55')) return false;
    let numero=digitos(valor);
    if((numero.length===12 || numero.length===13) && numero.startsWith('55')) numero=numero.slice(2);
    if(numero.length!==10 && numero.length!==11) return false;
    const dddsValidos=new Set(['11','12','13','14','15','16','17','18','19','21','22','24','27','28','31','32','33','34','35','37','38','41','42','43','44','45','46','47','48','49','51','53','54','55','61','62','63','64','65','66','67','68','69','71','73','74','75','77','79','81','82','83','84','85','86','87','88','89','91','92','93','94','95','96','97','98','99']);
    return dddsValidos.has(numero.slice(0,2));
  }

  function validarPix(valor){
    const chave=String(valor||'').trim();
    if(!chave) return true;
    if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(chave)) return true;
    if(/^\+55\d{10,11}$/.test(chave)) return true;
    if(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(chave)) return true;
    return validarCPF(chave) || validarCNPJ(chave);
  }

  return {digitos,validarCPF,validarCNPJ,validarDocumento,validarTelefone,validarPix};
});
