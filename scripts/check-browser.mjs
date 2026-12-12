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
  await context.addInitScript(()=>document.addEventListener('click',event=>{
   const link=event.target.closest('a[href^="mailto:"]');
   if(link){window.__mailHandoffs??=[];window.__mailHandoffs.push({href:link.href,active:navigator.userActivation.isActive});event.preventDefault();}
  },true));
  await context.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(window.__clipboardReject)throw new Error('denied');window.__clipboardText=text;}}}));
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
  const social=page.locator('footer .social-links');assert.equal(await social.getAttribute('aria-label'),language==='en'?'Social media':'Redes sociales');
  const profiles=[['Instagram','https://www.instagram.com/zenloth.tech/'],['LinkedIn','https://cr.linkedin.com/company/zenloth'],['X (Twitter)','https://x.com/ZennyFinanciero'],['YouTube','https://youtube.com/@zenny_bienestarfinanciero'],['TikTok','https://www.tiktok.com/@zenloth.tech']];
  assert.equal(await social.locator('a').count(),profiles.length);
  for(const [name,url] of profiles){const link=social.getByRole('link',{name,exact:true});assert.equal(await link.getAttribute('href'),url);assert.equal(await link.getAttribute('target'),'_blank');assert.match(await link.getAttribute('rel'),/noopener/);assert.equal(await link.locator('svg[aria-hidden="true"]').count(),1);}
  await social.getByRole('link',{name:'Instagram',exact:true}).focus();await page.keyboard.press('Tab');assert.equal(await social.getByRole('link',{name:'LinkedIn',exact:true}).evaluate(el=>document.activeElement===el),true,'social links are keyboard navigable');
  const direct=page.locator('#contacto .mail-contact > a');assert.equal(await direct.count(),1);
  assert.equal(await direct.getAttribute('href'),'mailto:nacho@zenloth.tech');
  const card=page.locator('#contacto .mail-contact'),directCopy=card.locator('.copy-email');
  assert.equal(await directCopy.isVisible(),false,'copy icon is hidden before the first attempt');
  const cardSize=await card.evaluate(el=>({width:el.offsetWidth,height:el.offsetHeight}));
  await direct.click();assert.deepEqual(await page.evaluate(()=>window.__mailHandoffs.shift()),{href:'mailto:nacho@zenloth.tech',active:true});
  assert.ok(await directCopy.isVisible());assert.deepEqual(await card.evaluate(el=>({width:el.offsetWidth,height:el.offsetHeight})),cardSize,'revealing the icon keeps the card size');
  assert.match(await card.locator('.copy-wrapper').evaluate(el=>getComputedStyle(el).transitionProperty),/opacity, transform/,'copy icon fades and moves into place');
  await directCopy.click();assert.equal(await page.evaluate(()=>window.__clipboardText),'nacho@zenloth.tech');
  const notice=card.locator('.copy-status');assert.equal(await notice.innerText(),language==='en'?'Copied':'Copiado');
  assert.equal(await notice.evaluate(el=>getComputedStyle(el).position),'absolute');
  assert.match(await notice.evaluate(el=>getComputedStyle(el).transitionProperty),/opacity, transform/,'popover fades and moves smoothly');
  assert.equal(await directCopy.evaluate(el=>getComputedStyle(el).borderWidth),'0px');
  assert.deepEqual(await card.evaluate(el=>({width:el.offsetWidth,height:el.offsetHeight})),cardSize,'copy feedback keeps the card size');
  if(language==='es'&&width===390) {
   await page.waitForFunction(()=>document.querySelector('#contacto .copy-status').textContent==='',null,{timeout:5000});
   await notice.waitFor({state:'hidden',timeout:1000});
   assert.equal(await notice.isVisible(),false,'copy confirmation disappears after a few seconds');
  }
  await page.evaluate(()=>{window.__clipboardReject=true});await directCopy.click();
  assert.match(await page.locator('#contacto .copy-status').innerText(),/nacho@zenloth\.tech/);await page.evaluate(()=>{window.__clipboardReject=false});
  await page.locator('#c-nombre').fill('Test name');await page.locator('#c-correo').fill('test@example.invalid');
  await page.locator('#c-msg').fill('Question & details + follow-up?');await page.locator('#fc button[type=submit]').click();
  const handoff=await page.evaluate(()=>window.__mailHandoffs.shift());assert.equal(handoff.active,true,'email handoff follows the submit gesture');
  const native=new URL(handoff.href);assert.equal(native.protocol,'mailto:');assert.equal(native.pathname,'nacho@zenloth.tech');
  assert.ok(native.searchParams.get('body').includes('Question & details + follow-up?'));assert.ok(native.searchParams.get('body').includes('test@example.invalid'));
  const copy=page.locator('#fc .ok .copy-email');assert.ok(await copy.isVisible());
  assert.equal(await page.locator('#fc .ok').evaluate(el=>getComputedStyle(el).borderWidth),'0px');
  await page.evaluate(()=>{window.__clipboardText=''});await copy.click();assert.equal(await page.evaluate(()=>window.__clipboardText),'nacho@zenloth.tech');
  assert.equal(await page.locator('#contacto a[href*="mail.google.com"], #contacto a[href*="outlook.office.com"]').count(),0);
  await page.evaluate(()=>{window.__landingTestMarker=true});
  await switcher.focus();await page.keyboard.press('Enter');
  const other=language==='es'?'en':'es';assert.equal(page.url(),origin+'/');assert.equal(await page.locator('html').getAttribute('lang'),other);
  assert.equal(await social.getAttribute('aria-label'),other==='en'?'Social media':'Redes sociales');
  assert.equal(await page.evaluate(()=>window.__landingTestMarker),true,'switch does not navigate or reload');
  assert.equal(await page.locator('#c-nombre').inputValue(),'Test name','switch preserves form entries');
  assert.match(await page.locator('#fc .ok p').innerText(),other==='en'?/send the message in your email app/i:/enviá el mensaje desde tu app/i);
  assert.ok(await page.locator('#fc .ok .copy-email').isVisible(),'language switch preserves the copy control');
  assert.match(await page.locator('#fc .ok .copy-email').getAttribute('aria-label'),other==='en'?/Copy email/i:/Copiar correo/i);
  assert.equal(await page.locator('#fc .ok .copy-status').innerText(),other==='en'?'Copied':'Copiado','visible confirmation follows the selected language');
  await page.locator('#c-msg').fill('Updated message');assert.equal(await page.locator('#fc .ok').isVisible(),false,'editing invalidates the old draft');
  await page.locator('#fc button[type=submit]').click();assert.ok(new URL((await page.evaluate(()=>window.__mailHandoffs.shift())).href).searchParams.get('body').includes('Updated message'));
  assert.match(await page.locator('#home h1').innerText(),other==='es'?/bienestar financiero/i:/financial well-being/i);
  await page.reload();assert.equal(await page.locator('html').getAttribute('lang'),other,'manual choice survives reload');
  await page.locator('footer #lang').focus();await page.keyboard.press('Enter');assert.equal(await page.locator('html').getAttribute('lang'),language);
  assert.equal(page.url(),origin+'/');assert.deepEqual(errors,[]);await context.close();
 }
 // Browser language fallback, blocked storage, and existing English bookmarks.
 {
  const context=await browser.newContext({reducedMotion:'reduce'});await context.addInitScript(()=>document.addEventListener('click',event=>{if(event.target.closest('a[href^="mailto:"]'))event.preventDefault()},true));
  const page=await context.newPage();await page.goto(origin+'/#contacto');await page.locator('#contacto .mail-contact > a').click();
  assert.equal(await page.locator('#contacto .copy-wrapper').evaluate(el=>getComputedStyle(el).transitionDuration),'0s','reduced motion removes the icon animation');await context.close();
 }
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
  await page.locator('h1:visible').first().waitFor();
  if(path.includes('info.html'))assert.equal(await page.locator('#contacto .contact-row').getAttribute('href'),'/#contacto');
  if(path==='/')assert.equal(await page.locator('footer .social-links a').count(),5,'social links are available without JavaScript');
  assert.deepEqual(errors,[]);await context.close();
 }
 assert.equal((await fetch(origin+'/not-a-real-page')).status,404);
 console.log('PASS: browser language, same-URL keyboard switch, saved preference, form preservation, legacy redirects and no-JavaScript fallback.');
} finally {await browser?.close();await new Promise(r=>server.close(r));}
