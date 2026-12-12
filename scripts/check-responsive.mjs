import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { chromium, webkit } from '@playwright/test';
const root=process.cwd();let server,browser;
let origin=process.env.LANDING_TEST_ORIGIN;
if(!origin){server=createServer((req,res)=>{const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);const file=existsSync(path)&&statSync(path).isDirectory()?resolve(path,'index.html'):path;if(!file.startsWith(root+sep)||!existsSync(file)){res.writeHead(404).end();return;}res.writeHead(200,{'content-type':{'.html':'text/html','.png':'image/png','.webp':'image/webp','.pdf':'application/pdf'}[extname(file)]||'application/octet-stream'}).end(readFileSync(file));});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;}
try{
 browser=await (process.env.LANDING_TEST_BROWSER==='webkit'?webkit:chromium).launch({headless:true});
 for(const [locale,lang] of [['es-CR','es'],['en-US','en']]) for(const [width,height] of [[320,812],[390,844],[812,375],[1440,1000]]){
  const context=await browser.newContext({locale,viewport:{width,height},reducedMotion:'reduce'}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/',{waitUntil:'load'});assert.equal(await page.locator('html').getAttribute('lang'),lang);
  const switcher=page.locator('nav #lang2'),bounds=await switcher.boundingBox();assert.ok(await switcher.isVisible()&&bounds.width>=44&&bounds.height>=44&&bounds.x>=0&&bounds.x+bounds.width<=width,'header language switch fits and remains visible');
  for(const id of ['zenny','soluciones','organizaciones','proximamente','contacto']) {const target=page.locator('#'+id);await target.scrollIntoViewIfNeeded();assert.ok(await target.isVisible());}
  for(const link of await page.locator('footer .social-links a').all()){await link.scrollIntoViewIfNeeded();const box=await link.boundingBox();assert.ok(box.width>=44&&box.height>=44&&box.x>=0&&box.x+box.width<=width,'social link fits and has a 44px target');assert.equal(await link.evaluate(el=>getComputedStyle(el).transitionDuration),'0s','reduced motion removes social icon animation');}
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal document overflow');
  if(width<=980){await page.locator('.mobile-nav summary').click();assert.equal(await page.locator('.mobile-nav a:visible').count(),5);await page.locator('.mobile-nav a[href="#contacto"]').click();assert.ok(page.url().endsWith('#contacto'));}
  await page.goto(origin+'/#inversionistas');assert.ok(await page.locator('#inversionistas').isVisible());
  await page.locator('#ir-nombre').fill('Test');await page.locator('#ir-correo').fill('test@example.invalid');await page.locator('#fi button[type=submit]').click();assert.ok(await page.locator('#dl').isVisible());assert.equal(await page.locator('#dlpdf').getAttribute('href'),'/src/rebrand/docs/Zenloth-Pitch-Deck-Angel.pdf');
  await page.goto(origin+'/#proximamente');await page.locator('#wz-nombre').fill('Test');await page.locator('#wz-correo').fill('test@example.invalid');await page.locator('form[data-form="Lista de espera Zenny"] button').click();assert.ok(await page.locator('form[data-form="Lista de espera Zenny"] .ok .copy-email').isVisible());assert.equal(await page.locator('form[data-form="Lista de espera Zenny"] .copy-status').evaluate(el=>getComputedStyle(el).transitionDuration),'0s','reduced motion removes the popover animation');
  assert.deepEqual(errors,[]);await context.close();
 }
 console.log('PASS: 8 localized responsive states, navigation, investor download and email fallback.');
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));}
