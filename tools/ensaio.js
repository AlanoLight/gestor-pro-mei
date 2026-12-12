// Laboratório de migração. A fonte não é modificada e nenhuma conexão externa é aceita.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const nomes=['diarias','clientes','eventos','contasFixas'];
function separar(d){
  const perfil={...d},colecoes={};
  for(const nome of nomes){
    const lista=d[nome];assert.ok(Array.isArray(lista));
    const ids=new Set();
    colecoes[nome]=lista.map((registro,posicao)=>{
      assert.ok(typeof registro.id==='string' && registro.id && !ids.has(registro.id),'ID ausente ou repetido em '+nome);
      ids.add(registro.id);
      return {chave:createHash('sha256').update(registro.id).digest('hex'),registro,posicao};
    });
    delete perfil[nome];
  }
  return {perfil,colecoes};
}
function recompor({perfil,colecoes}){
  const d={...perfil};
  for(const nome of nomes)d[nome]=colecoes[nome].slice().sort((a,b)=>a.posicao-b.posicao).map(x=>x.registro);
  return d;
}
async function ensaio(db,uid){
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
  const {doc,getDoc,setDoc,getDocs,collection,writeBatch}=require('firebase/firestore');
  const origem=doc(db,'usuarios',uid);
  const antes=(await getDoc(origem)).data();
  const {perfil,colecoes}=separar(antes);
  const raiz=doc(db,'ensaio',uid);
  await setDoc(raiz,perfil);
  const lido={perfil:(await getDoc(raiz)).data(),colecoes:{}};
  for(const nome of nomes){
    const destino=collection(raiz,nome);
    for(let i=0;i<colecoes[nome].length;i+=100){
      const lote=writeBatch(db);
      for(const item of colecoes[nome].slice(i,i+100))lote.set(doc(destino,item.chave),item);
      await lote.commit();
    }
    lido.colecoes[nome]=(await getDocs(destino)).docs.map(x=>x.data());
  }
  assert.deepEqual(recompor(lido),antes);
  assert.deepEqual((await getDoc(origem)).data(),antes);
}
module.exports={separar,recompor,ensaio};
