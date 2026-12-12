import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import policy from '../lighthouse.config.mjs';
import { evaluateResults } from './performance-results.mjs';
import { startPreview } from './performance-preview.mjs';

function reports(score=0.90) {
  return policy.profiles.flatMap(profile=>policy.scenarios.flatMap(({route,locale,language})=>Array.from({length:policy.runs},(_,index)=>({
    profile,route,locale,run:index+1,preferences:{browserLanguage:locale,pageLanguage:language},lhr:{finalDisplayedUrl:'http://127.0.0.1:43210'+route,categories:{performance:{score}},
      configSettings:{formFactor:profile,throttlingMethod:'simulate',disableStorageReset:false}},
  }))));
}
test('policy audits four language scenarios with three cold mobile and desktop runs',()=>{
  assert.equal(policy.minimumScore,0.90);assert.equal(policy.runs,3);assert.equal(reports().length,24);
  assert.deepEqual(policy.profiles,['mobile','desktop']);assert.deepEqual(policy.scenarios,[{route:'/',locale:'es-CR',language:'es'},{route:'/',locale:'en-US',language:'en'},{route:'/info.html',locale:'es-CR',language:'es'},{route:'/en/info.html',locale:'en-US',language:'en'}]);
  assert.equal(policy.settings.throttlingMethod,'simulate');assert.equal(policy.settings.disableStorageReset,false);
});
test('threshold uses each route/profile median without rounding',()=>{
  assert.equal(evaluateResults(reports()).passed,true);assert.equal(evaluateResults(reports(0.899)).passed,false);
  const data=reports(1);data[0].lhr.categories.performance.score=0.89;data[1].lhr.categories.performance.score=0.89;
  assert.equal(evaluateResults(data).groups[0].median,0.89);assert.equal(evaluateResults(data).passed,false);
  data[1].lhr.categories.performance.score=0.90;assert.equal(evaluateResults(data).passed,true);
});
test('missing, duplicate, errored and invalid measurements fail closed',()=>{
  for(const mutate of [r=>r.pop(),r=>{r[0].run=r[1].run;},r=>{r[0].lhr.categories.performance.score=null;},
    r=>{r[0].lhr.categories.performance.score=NaN;},r=>{r[0].lhr.categories.performance.score=1.1;},
    r=>{r[0].lhr.runtimeError={code:'NO_FCP'};},r=>{delete r[0].lhr;},
    r=>{r[0].lhr.finalDisplayedUrl='http://127.0.0.1:43210/404';},r=>{r[0].lhr.finalDisplayedUrl='https://zenloth.tech/';},
    r=>{r[0].lhr.configSettings.formFactor='desktop';},r=>{r[0].lhr.configSettings.disableStorageReset=true;},
    r=>{r[0].lhr.configSettings.throttlingMethod='provided';},r=>{r[0].preferences.pageLanguage='en';},r=>{r[0].preferences.browserLanguage='en-US';}]) {const data=reports(1);mutate(data);assert.equal(evaluateResults(data).passed,false);}
  assert.equal(evaluateResults([]).passed,false);
});
test('preview serves real routes and compressed files while rejecting missing and escaped assets',async()=>{
  const temp=await mkdtemp(join(tmpdir(),'landing-performance-'));let preview;
  try {
    const root=join(temp,'export');await mkdir(join(root,'en'),{recursive:true});
    await writeFile(join(root,'index.html'),'<h1>Home</h1>');await writeFile(join(root,'en/index.html'),'<h1>English</h1>');
    await writeFile(join(root,'app.js'),'/* actual script */'.repeat(100));await writeFile(join(temp,'private.txt'),'outside');await symlink(join(temp,'private.txt'),join(root,'escape.txt'));
    preview=await startPreview(root);assert.equal(await (await fetch(preview.origin+'/')).text(),'<h1>Home</h1>');
    assert.equal(await (await fetch(preview.origin+'/en/')).text(),'<h1>English</h1>');
    const asset=await fetch(preview.origin+'/app.js',{headers:{'Accept-Encoding':'gzip'}});assert.equal(asset.headers.get('content-encoding'),'gzip');
    assert.match(asset.headers.get('content-type'),/javascript/);assert.equal(await asset.text(),'/* actual script */'.repeat(100));
    for(const path of ['/missing.js','/escape.txt']) assert.equal((await fetch(preview.origin+path)).status,404);
    assert.equal((await fetch(preview.origin,{method:'POST'})).status,405);
  } finally {if(preview) await preview.close();await rm(temp,{recursive:true,force:true});}
});
