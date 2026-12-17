// Checks actual catalog clicks after the migration has passed game acceptance.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');const root=path.resolve(__dirname,'../..');
const pw=createRequire(path.join(process.env.PLAYWRIGHT_MODULE_ROOT||'C:/Users/alex_/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules','_resolve.cjs'))('playwright');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json','.mp3':'audio/mpeg','.png':'image/png','.webp':'image/webp','.woff':'font/woff','.woff2':'font/woff2'};
let originUnavailable=false;
const server=http.createServer((req,res)=>{if(originUnavailable){req.socket.destroy();return;}const url=new URL(req.url,'http://local');const file=path.resolve(root,'.'+(url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname));if(!file.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(file,(e,d)=>{res.writeHead(e?404:200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(e?'missing':d)})});
const results=[];
const evidence=path.join(root,'_work/stage5-arco');
fs.mkdirSync(evidence,{recursive:true});

async function offlineGame(browser,base,engine){
  const context=await browser.newContext({viewport:{width:1024,height:600},hasTouch:true,locale:'ru-RU'});
  try {
    const page=await context.newPage();
    await page.goto(base+'/arcomage-hd/');
    await page.waitForFunction(()=>navigator.serviceWorker.controller);
    originUnavailable=true;
    await page.reload();
    await page.getByRole('button',{name:/^(Language|Язык)$/}).click();
    await page.getByRole('button',{name:'Русский [Russian]',exact:true}).click();
    await page.getByRole('button',{name:'Отмена',exact:true}).click();
    await page.getByRole('button',{name:'Настройки',exact:true}).click();
    assert(await page.getByText('Вы играете против ИИ',{exact:true}).isVisible());
    for(const id of ['bricks','gems','recruits']) await page.locator('#'+id).fill('50');
    await page.locator('#tower').fill('100');
    await page.locator('#wall').fill('100');
    await page.locator('#winResource').fill('500');
    await page.locator('#winTower').fill('1000');
    await page.getByRole('button',{name:'Применить и начать игру',exact:true}).click();
    const card=page.locator('button.card.cursor-pointer.card-pos-m0:not(.pointer-events-none):not([disabled])').first();
    await card.waitFor();
    const back=page.getByRole('link',{name:'← В Игротеку',exact:true});
    await back.click();
    await page.getByRole('status').filter({hasText:'Игротека недоступна'}).waitFor();
    assert.equal(page.url(),base+'/arcomage-hd/');
    await page.getByRole('button',{name:'Правила',exact:true}).click();
    await page.getByRole('button',{name:'Закрыть',exact:true}).click();
    for(const viewport of [{width:1024,height:600},{width:915,height:412}]){
      await page.setViewportSize(viewport);
      const toolbar=await page.getByRole('navigation',{name:'Игротека'}).boundingBox();
      const gameControls=await page.locator('button.topbutton').first().boundingBox();
      assert(toolbar && gameControls && toolbar.y+toolbar.height<=gameControls.y,'catalog controls fit above the game controls');
      await card.waitFor();
      await card.tap({trial:true,timeout:10000});
      await page.screenshot({path:path.join(evidence,engine+'-offline-game-'+viewport.width+'.png')});
    }
    const selected=await card.elementHandle();
    await card.tap({timeout:5000});
    await page.waitForFunction(el=>!el.isConnected||/\bcard-pos--\d+\b/.test(el.className),selected);
    console.log('PASS '+engine+' offline AI, rules and failed catalog return');
  } finally {
    originUnavailable=false;
    await context.close();
  }
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=process.env.ARCOMAGE_BASE_URL||'http://127.0.0.1:'+server.address().port;
try{for(const engine of ['chromium','webkit']){
 const browser=await pw[engine].launch({executablePath:process.env['PLAYWRIGHT_'+engine.toUpperCase()+'_EXECUTABLE']||(engine==='chromium'?'C:/Users/alex_/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe':'C:/Users/alex_/AppData/Local/ms-playwright/webkit-2359/Playwright.exe')});
 try{for(const entry of ['/','/papergames/index.html']){const context=await browser.newContext({viewport:{width:1180,height:820},hasTouch:true});try{
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base+entry);
  const link=page.locator('a.card').filter({hasText:'ArcoMage HD'});assert.equal(await link.count(),1);assert.equal(new URL(await link.getAttribute('href'),page.url()).pathname,'/arcomage-hd/');assert.equal(await link.getAttribute('target'),null);
  await link.click();await page.waitForURL(base+'/arcomage-hd/');await page.locator('button.topbutton').first().waitFor();
  const back=page.getByRole('link',{name:'← В Игротеку',exact:true});
  await back.waitFor({timeout:3000});
  assert.equal(new URL(await back.getAttribute('href'),page.url()).href,base+'/#arcomage-hd');
  const rules=page.getByRole('button',{name:'Правила',exact:true});
  const dialog=page.getByRole('dialog',{name:'Правила ArcoMage HD'});
  for (const viewport of [{width:1180,height:820},{width:1024,height:600},{width:412,height:915},{width:915,height:412}]) {
    await page.setViewportSize(viewport);
    const nav=await back.boundingBox();
    assert(nav && nav.x>=0 && nav.y>=0 && nav.x+nav.width<=viewport.width);
    await rules.click();
    assert.match(await dialog.innerText(),/башн/);
    await dialog.getByRole('button',{name:'Закрыть',exact:true}).click();
    assert.equal(await dialog.isVisible(),false);
    if(entry==='/') await page.screenshot({path:path.join(evidence,engine+'-start-'+viewport.width+'.png')});
  }
  await back.click();
  await page.waitForURL(base+'/#arcomage-hd');
  assert.deepEqual(errors,[]);results.push({engine,entry,pass:true});console.log('PASS '+engine+' catalog '+entry+' opens own ArcoMage in same tab');
 }finally{await context.close()}} if(!process.env.ARCOMAGE_BASE_URL)await offlineGame(browser,base,engine); }finally{await browser.close()}
}}finally{server.closeAllConnections();server.close();const dir=path.join(root,'_work/stage5-arco',process.env.ARCOMAGE_BASE_URL?'live':'local');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'navigation-results.json'),JSON.stringify(results,null,2))}
})().catch(e=>{console.error(e);process.exitCode=1});
