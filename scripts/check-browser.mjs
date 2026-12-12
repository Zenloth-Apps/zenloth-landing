import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { chromium } from '@playwright/test';
const root=process.cwd();
const mime={'.html':'text/html','.png':'image/png','.webp':'image/webp','.pdf':'application/pdf','.ico':'image/x-icon'};
const server=createServer((req,res)=>{const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);const file=existsSync(path)&&statSync(path).isDirectory()?resolve(path,'index.html'):path;if(!file.startsWith(root+sep)||!existsSync(file)){res.writeHead(404).end();return;}res.writeHead(200,{'content-type':mime[extname(file)]||'application/octet-stream'}).end(readFileSync(file));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
let browser;
try {
 browser=await chromium.launch({headless:true});
 for(const [locale,language] of [['es-CR','es'],['en-US','en']]) for(const width of [390,1440]) {
  const context=await browser.newContext({locale,viewport:{width,height:900}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  assert.equal((await page.goto(origin+'/',{waitUntil:'load'})).status(),200);
  assert.equal(await page.locator('html').getAttribute('lang'),language);
  assert.match(await page.locator('#home h1').innerText(),language==='es'?/bienestar financiero/i:/financial well-being/i);
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),'https://info.zenloth.tech/');
  for(const id of ['zenny','soluciones','organizaciones','proximamente','contacto']) assert.equal(await page.locator('#'+id).count(),1);
  for(const image of await page.locator('img[src^="/src/rebrand/"]').all()) assert.equal((await page.request.get(origin+await image.getAttribute('src'))).status(),200);
  assert.equal((await page.request.get(origin+'/src/rebrand/docs/Zenloth-Pitch-Deck-Angel.pdf')).status(),200);
  const switcher=page.locator('nav #lang2');assert.ok(await switcher.isVisible());assert.equal(await switcher.getAttribute('href'),'/');
  const bounds=await switcher.boundingBox();assert.ok(bounds.width>=44&&bounds.height>=44&&bounds.x>=0&&bounds.x+bounds.width<=width);
  await page.locator('#c-nombre').fill('Test name');await page.evaluate(()=>{window.__landingTestMarker=true});
  await switcher.focus();await page.keyboard.press('Enter');
  const other=language==='es'?'en':'es';assert.equal(page.url(),origin+'/');assert.equal(await page.locator('html').getAttribute('lang'),other);
  assert.equal(await page.evaluate(()=>window.__landingTestMarker),true,'switch does not navigate or reload');
  assert.equal(await page.locator('#c-nombre').inputValue(),'Test name','switch preserves form entries');
  assert.match(await page.locator('#home h1').innerText(),other==='es'?/bienestar financiero/i:/financial well-being/i);
  await page.reload();assert.equal(await page.locator('html').getAttribute('lang'),other,'manual choice survives reload');
  await page.locator('footer #lang').focus();await page.keyboard.press('Enter');assert.equal(await page.locator('html').getAttribute('lang'),language);
  assert.equal(page.url(),origin+'/');assert.deepEqual(errors,[]);await context.close();
 }
 // Browser language fallback, blocked storage, and existing English bookmarks.
 // A legacy info-page value may have been written without an explicit choice.
 {
  const context=await browser.newContext({locale:'en-US'});await context.addInitScript(()=>localStorage.setItem('zl_lang','es'));
  const page=await context.newPage();await page.goto(origin+'/');assert.equal(await page.locator('html').getAttribute('lang'),'en','legacy automatic setting must not override browser language');await context.close();
 }
 {
  const context=await browser.newContext({locale:'fr-FR'}),page=await context.newPage();await page.goto(origin+'/');assert.equal(await page.locator('html').getAttribute('lang'),'es');await context.close();
 }
 {
  const context=await browser.newContext({locale:'en-US'});await context.addInitScript(()=>Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new Error('Storage unavailable')}}));
  const page=await context.newPage();await page.goto(origin+'/');assert.equal(await page.locator('html').getAttribute('lang'),'en');await page.locator('#lang2').click();assert.equal(await page.locator('html').getAttribute('lang'),'es');assert.equal(page.url(),origin+'/');await context.close();
 }
 {
  const context=await browser.newContext({locale:'es-CR'}),page=await context.newPage();await page.goto(origin+'/en/?source=bookmark#zenny');await page.waitForURL(origin+'/?source=bookmark#zenny');assert.equal(await page.locator('html').getAttribute('lang'),'en');await context.close();
 }
 for(const scripting of [false,true]) for(const path of ['/','/info.html','/en/info.html']) {
  const context=await browser.newContext({javaScriptEnabled:scripting,locale:'es-CR',viewport:{width:390,height:844}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  assert.equal((await page.goto(origin+path,{waitUntil:'load'})).status(),200);
  assert.equal(await page.locator('html').getAttribute('lang'),path.startsWith('/en/')?'en':'es');
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),'https://info.zenloth.tech'+path);
  await page.locator('h1:visible').first().waitFor();assert.deepEqual(errors,[]);await context.close();
 }
 assert.equal((await fetch(origin+'/not-a-real-page')).status,404);
 console.log('PASS: browser language, same-URL keyboard switch, saved preference, form preservation, legacy redirects and no-JavaScript fallback.');
} finally {await browser?.close();await new Promise(r=>server.close(r));}
