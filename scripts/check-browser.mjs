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
 for(const scripting of [false,true]) for(const width of [390,1440]) for(const path of ['/','/info.html','/en/','/en/info.html']) {
  const context=await browser.newContext({javaScriptEnabled:scripting,viewport:{width,height:900}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  assert.equal((await page.goto(origin+path,{waitUntil:'load'})).status(),200);
  assert.equal(await page.locator('html').getAttribute('lang'),path.startsWith('/en/')?'en':'es');
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),'https://info.zenloth.tech'+path);
  await page.locator('h1:visible').first().waitFor();
  if(path==='/'||path==='/en/') {
   for(const id of ['zenny','soluciones','organizaciones','proximamente','contacto']) assert.equal(await page.locator('#'+id).count(),1);
   assert.ok(await page.locator('img[src^="/src/rebrand/"]').count()>0);
   for(const image of await page.locator('img[src^="/src/rebrand/"]').all()) assert.equal((await page.request.get(origin+await image.getAttribute('src'))).status(),200);
   assert.equal((await page.request.get(origin+'/src/rebrand/docs/Zenloth-Pitch-Deck-Angel.pdf')).status(),200);
   if(width===390){await page.locator('.mobile-nav summary').click();assert.equal(await page.locator('.mobile-nav a:visible').count(),5);}
   const switcher=page.locator('nav #lang2');assert.ok(await switcher.isVisible());assert.equal(await switcher.getAttribute('href'),path==='/'?'/en/':'/');
   const bounds=await switcher.boundingBox();assert.ok(bounds.width>=44&&bounds.height>=44&&bounds.x>=0&&bounds.x+bounds.width<=width,'header language switch is visible and at least 44px');
   assert.equal(await page.locator('footer #lang').getAttribute('href'),path==='/'?'/en/':'/');
   await switcher.focus();await page.keyboard.press('Enter');await page.waitForURL(origin+(path==='/'?'/en/':'/'));
  }
  assert.deepEqual(errors,[]);await context.close();
 }
 assert.equal((await fetch(origin+'/not-a-real-page')).status,404);
 console.log('PASS: localized public pages, no-JavaScript content, responsive navigation, asset URLs and keyboard language links.');
} finally {await browser?.close();await new Promise(r=>server.close(r));}
