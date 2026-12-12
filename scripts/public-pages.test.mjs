import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { parse } from 'parse5';
import { renderStoreBadges } from './mobile-stores.mjs';
import { createHash } from 'node:crypto';

test('unpublished native stores are not advertised in any generated locale', () => {
 for (const file of ['index.html','info.html','en/info.html']) {
  const html=readFileSync(file,'utf8');
  assert.match(html,/data-store-badges/);
  assert.doesNotMatch(html,/href="https:\/\/(?:apps\.apple\.com|play\.google\.com)/);
 }
});

test('enabled stores have original localized art and fixed destinations in Apple-first order', () => {
 for (const language of ['es','en']) {
  const html=renderStoreBadges(language,{ios:true,android:true});
  assert.match(html,/href="https:\/\/apps\.apple\.com\/app\/id6820830796"/);
  assert.match(html,/href="https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.zenloth\.app"/);
  assert.ok(html.indexOf('apps.apple.com')<html.indexOf('play.google.com'));
  assert.ok(html.includes(`app-store-${language}.svg`)&&html.includes(`google-play-${language}.png`));
  assert.doesNotMatch(html,/app-argument|target=|utm_|onclick=/);
 }
 assert.equal(renderStoreBadges('es',{ios:false,android:false}),'');
 assert.doesNotMatch(renderStoreBadges('en',{ios:false,android:true}),/apps\.apple\.com/);
 assert.doesNotMatch(renderStoreBadges('en',{ios:true,android:false}),/play\.google\.com/);
 for (const asset of JSON.parse(readFileSync('src/stores/provenance.json','utf8'))) {
  assert.equal(createHash('sha256').update(readFileSync('src/stores/'+asset.file)).digest('hex'),asset.sha256,'Vendor artwork must stay unmodified');
 }
});
for (const path of ['index.html','info.html','en/info.html']) test(path + ' public metadata and links', () => {
 const html=readFileSync(path,'utf8'), nodes=[];
 function visit(node){nodes.push(node);for(const child of node.childNodes||[])visit(child)} visit(parse(html));
 const attr=(node,name)=>node.attrs?.find((a)=>a.name===name)?.value;
 assert.equal(nodes.find((node)=>node.tagName==='html').attrs.find((a)=>a.name==='lang').value,path.startsWith('en/')?'en':'es');
 assert.equal(nodes.filter((node)=>node.tagName==='link'&&attr(node,'rel')==='canonical').length,1);
 assert.equal(nodes.filter((node)=>node.tagName==='link'&&attr(node,'rel')==='alternate').length,path==='index.html'?0:3);
 assert.ok(nodes.filter((node)=>node.tagName==='a').every((node)=>attr(node,'href')), 'Every anchor has an actual destination');
 if(path.startsWith('en/')) {
  const internal = nodes.filter(node=>node.tagName==='a'&&!/^lang[23]?$/.test(attr(node,'id')||'')&&/^\/(?:en\/)?(?:info\.html|$)/.test(attr(node,'href')||''));
  assert.ok(internal.every(node=>attr(node,'href').startsWith('/en/') || attr(node,'href').startsWith('/#') || attr(node,'href')==='/'), 'English information links preserve locale and home uses one URL');
 }
 assert.ok(nodes.some((node)=>node.tagName==='main'));
 assert.ok(nodes.some((node)=>node.tagName==='h1'));
 assert.ok(nodes.some((node)=>node.tagName==='meta'&&attr(node,'property')==='og:image'&&/^https:\/\//.test(attr(node,'content'))));
 assert.doesNotMatch(html,/1 mes gratis|1 month free|first month is free|Alojamiento en Costa Rica|Borrador · contenido de ejemplo/i);
});

test('production host normalization is scoped and preserves query values', async () => {
 const {default:vm}=await import('node:vm');const context=vm.createContext({});
 vm.runInContext(readFileSync('infrastructure/cloudfront/public-routes.js','utf8'),context);
 const request=(uri,host='preview.example')=>({uri,headers:{host:{value:host}},querystring:{source:{value:'a%20b'}}});
 assert.equal(context.handler({request:request('/info.html','www.info.zenloth.tech')}).headers.location.value,'https://info.zenloth.tech/info.html?source=a%20b');
 assert.equal(context.handler({request:request('/en')}).headers.location.value,'/en/?source=a%20b');
 assert.equal(context.handler({request:request('/en/')}).uri,'/en/index.html');
 assert.equal(context.handler({request:request('/robots.txt')}).uri,'/robots.txt');
});


test('dev export uses same-environment locale links and excludes stale crawl artifacts', async () => {
 const {execFileSync}=await import('node:child_process');const {writeFileSync,existsSync,mkdirSync}=await import('node:fs');
 mkdirSync('dist',{recursive:true});writeFileSync('dist/sitemap.xml','stale');
 const original=readFileSync('info.html','utf8');execFileSync(process.execPath,['scripts/prepare-dev-export.mjs']);
 assert.equal(readFileSync('info.html','utf8'),original,'Production source must remain unchanged');
 assert.equal(existsSync('dist/sitemap.xml'),false);
 for(const file of ['index.html','info.html','en/index.html','en/info.html']){
  const html=readFileSync('dist/'+file,'utf8');assert.match(html,/name="robots" content="noindex,nofollow"/);
  assert.doesNotMatch(html,/https:\/\/zenloth\.tech(?:["/])/);
  if(file!=='en/index.html') {
   const appHome='https://d3cpf76wsm49vw.cloudfront.net'+(file.startsWith('en/')?'/':'/es');
   assert.ok(html.includes('href="'+appHome+'"'));
  }
 }
 assert.ok(readFileSync('dist/index.html','utf8').includes('https://d3cpf76wsm49vw.cloudfront.net/'), 'English dynamic links stay in preview');
 assert.match(readFileSync('dist/robots.txt','utf8'),/Disallow: \//);
});


test('public document generation is repeatable', async () => {
 const {execFileSync}=await import('node:child_process');
 const files=['index.html','info.html','en/index.html','en/info.html','robots.txt','sitemap.xml'];
 execFileSync(process.execPath,['scripts/build-public-pages.mjs']);
 const first=files.map(file=>readFileSync(file,'utf8'));
 execFileSync(process.execPath,['scripts/build-public-pages.mjs']);
 assert.deepEqual(files.map(file=>readFileSync(file,'utf8')),first);
});

test('both landing locales use the new design and all local rebrand assets exist in preview', () => {
 for (const file of ['index.html']) {
  const html=readFileSync(file,'utf8');
  assert.match(html,/Una misión, cuatro formas de llegar/);
  assert.match(html,/One mission, four ways to reach people/);
  const doc=parse(html), nodes=[];
  function visit(node){nodes.push(node);for(const child of node.childNodes||[])visit(child)} visit(doc);
  for(const node of nodes){
   for(const attr of node.attrs||[]){
    if(attr.value.startsWith('/src/rebrand/')) {
     assert.ok(existsSync('.'+attr.value),`${file}: missing ${attr.value}`);
     assert.ok(existsSync('dist'+attr.value),`${file}: missing preview asset ${attr.value}`);
    }
   }
  }
 }
});

test('page typography and icons load from bundled assets in the preview export', () => {
 for (const file of ['index.html','info.html','en/info.html']) {
  const html=readFileSync(file,'utf8');
  assert.doesNotMatch(html,/fonts\.googleapis\.com|cdn\.jsdelivr\.net\/npm\/@tabler\/icons-webfont/);
  const fonts=[...html.matchAll(/url\(['"]?(\/src\/fonts\/[^'"\)]+)['"]?\)/g)].map(m=>m[1]);
  assert.ok(fonts.length>=7,`${file} has local brand fonts`);
  for(const font of fonts) assert.ok(existsSync('dist'+font),`${file}: missing preview font ${font}`);
  if(file.includes('info.html')) assert.ok(fonts.includes('/src/fonts/tabler-icons-subset.ttf'));
 }
});


test('the old English home redirects to the single landing URL', () => {
 const html=readFileSync('en/index.html','utf8');
 assert.match(html,/location\.replace\('\/'\+location\.search\+location\.hash\)/);
 assert.match(html,/localStorage\.setItem\('zenloth_landing_language','en'\)/);
 assert.doesNotMatch(readFileSync('sitemap.xml','utf8'),/<loc>https:\/\/info\.zenloth\.tech\/en\/<\/loc>/);
});

test('translation entries match the actual Spanish DOM without mutating form controls', () => {
 const nodes=[];function walk(n){nodes.push(n);for(const c of n.childNodes||[])walk(c)}walk(parse(readFileSync('index.html','utf8')));
 const attr=(n,k)=>n.attrs?.find(a=>a.name===k)?.value;
 const data=JSON.parse(nodes.find(n=>attr(n,'id')==='landing-translations').childNodes[0].value);
 assert.ok(data.entries.length>100);
 for(const entry of data.entries) {
  const node=nodes.find(n=>attr(n,'data-landing-i18n')===entry.id);assert.ok(node);
  for(const change of entry.text)assert.equal(node.childNodes[change.index]?.value,change.es);
  for(const [name,value] of Object.entries(entry.attrs)){assert.ok(!['value','name','id'].includes(name));assert.equal(attr(node,name),value.es);}
 }
 for(const id of ['lang','lang2'])assert.equal(attr(nodes.find(n=>attr(n,'id')===id),'href'),'/');
});
