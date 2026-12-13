// Requer Playwright instalado no ambiente de QA. Usa apenas dados fictícios.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
  const browser=await chromium.launch({headless:true,channel:process.env.GESTOR_BROWSER_CHANNEL||undefined});
  try{
    fs.mkdirSync('tmp/qa',{recursive:true});
    for(const width of [360,390,1366]){
      const page=await browser.newPage({viewport:{width,height:width<700?844:768}});
      page.setDefaultTimeout(45000);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.route('https://**/*',route=>{
        if(width!==360 && route.request().url().startsWith('https://cdn.jsdelivr.net/npm/chart.js'))return route.continue();
        return route.abort();
      });
      const url=pathToFileURL(path.resolve('GestorPro.html')).href;
      await page.goto(url+'?demo=1&pagina=dashboard',{timeout:30000});
      await page.locator('.fechamento').waitFor();
      for(const tela of ['dashboard','diarias','relatorios','mei','projetos','contasfixas','calendario','configuracoes','ajuda']){
        await page.evaluate(t=>navigateTo(t),tela);
        assert.ok(await page.locator('#content').innerText(),tela);
        const extra=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
        assert.ok(extra<=1,tela+' largura '+width+' excedeu '+extra);
        if(tela==='diarias'){
          await page.selectOption('#filtroMesDiarias','');
          await page.selectOption('#btnFiltrarStatus','parcial');
          assert.match(await page.locator('#diariasGroups').textContent(),/Falta.*350,00/);
          await page.locator('#diariasSearchInput').fill('Horizonte');
          assert.equal(await page.locator('.rowcheck').count(),1);
          await page.locator('details.recebimento-group').evaluate(el=>el.open=true);
          await page.screenshot({path:'tmp/qa/diarias-'+width+'.png'});
          const download=page.waitForEvent('download');
          await page.locator('#btnExportCsv').click();
          const csv=fs.readFileSync(await (await download).path(),'utf8');
          assert.ok(csv.includes('300,00')&&csv.includes('350,00')&&csv.includes('Horizonte'));
        }
        if(tela==='relatorios'){
          if(width===360)await page.getByText('Gráficos indisponíveis.',{exact:false}).waitFor();
          await page.locator('#btnAtualizarRel').click();
          const download=page.waitForEvent('download');
          await page.locator('#btnExportarDados').click();
          const csv=fs.readFileSync(await (await download).path(),'utf8');
          assert.ok(csv.includes('Horizonte') && csv.includes('350,00'));
        }
        if(tela==='mei'){
          await page.locator('#btnGerarNota').click();
          await page.selectOption('#notaCliente','cliente-demo-2');
          await page.fill('#notaDataInicio','2020-01-01');await page.fill('#notaDataFim','2099-01-01');
          const popup=page.waitForEvent('popup');
          await page.evaluate(()=>{
            // O Edge não aceita a impressão nativa e a geração do PDF ao mesmo tempo.
            const open=window.open;
            window.open=function(...args){
              const popup=open.apply(window,args);
              if(popup)popup.print=()=>{window.impressaoSolicitada=true;};
              return popup;
            };
            try{document.getElementById('formNota').requestSubmit();}
            finally{window.open=open;}
          });
          const nota=await popup;
          await page.waitForFunction(()=>window.impressaoSolicitada===true);
          await nota.locator('h1').waitFor();
          const t=await nota.locator('body').innerText();
          for(const x of ['650,00','300,00','350,00','Saldo a receber'])assert.ok(t.includes(x),x);
          const pdf=await nota.pdf({format:'A4',path:'tmp/qa/demonstrativo-'+width+'.pdf'});
          assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
          assert.ok(pdf.length>1000);
          await nota.close();
          await page.locator('#modalNotaClose').waitFor({state:'hidden'});
        }
      }
      // Simula o adaptador de rede. As regras e as transações reais rodam no emulador.
      await page.evaluate(()=>{
        const ref={};
        let doc={revisao:1,diarias:[],contasFixas:[],perfil:{nome:'Exemplo'}};
        window.firebase={firestore:{FieldValue:{serverTimestamp:()=>123}}};
        Object.assign(CLOUD,{uid:'qa',pronto:true,isentoTrial:true,revisao:1,db:{
          collection:()=>({doc:()=>ref}),
          runTransaction:fn=>fn({get:async()=>({exists:true,data:()=>doc}),set:(r,d)=>{doc={...doc,...d};}})
        }});
        iniciarFila();
        document.getElementById('copiaAtiva').checked=true;
      });
      await page.context().setOffline(true);
      await page.waitForFunction(()=>!navigator.onLine);
      assert.equal(await page.evaluate(()=>salvarNuvem()),false);
      assert.equal(await page.evaluate(()=>controleSync.pendencias().length),1);
      await page.context().setOffline(false);
      await page.waitForFunction(()=>CLOUD.revisao===2 && !salvamentoPendente);
      assert.equal(await page.evaluate(()=>controleSync.pendencias().length),0);
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(chaveCopia('qa'))).perfil.nome),'Exemplo');
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(width+'px: 9 telas, consulta, CSV, PDF, reconexão e cópia OK');
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
