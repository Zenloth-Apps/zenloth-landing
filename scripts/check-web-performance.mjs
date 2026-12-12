#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFile, cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { homedir, machine } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';
import policy from '../lighthouse.config.mjs';
import { startPreview } from './performance-preview.mjs';
import { evaluateResults } from './performance-results.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'performance-reports', new Date().toISOString().replaceAll(':', '-'));
const exportDir = resolve(root, '.performance-dist');
const records = [];
let preview, chrome, auditor;
async function cleanup() {
  await auditor?.disconnect(); auditor = undefined;
  for (const result of await Promise.allSettled([chrome?.kill(), preview?.close()])) {
    if (result.status === 'rejected') { console.error('Cleanup failed:', result.reason); process.exitCode = 1; }
  }
  chrome = preview = undefined;
}
for (const [signal, code] of [['SIGINT',130],['SIGTERM',143]]) process.once(signal, () => { void cleanup().finally(() => process.exit(code)); });
try {
  const [major, minor] = process.versions.node.split('.').map(Number);
  assert.ok(major > 22 || (major === 22 && minor >= 19), 'Lighthouse requires Node >=22.19.');
  assert.ok(!(process.arch === 'x64' && machine() === 'arm64'), 'Use native-arm64 Node for reliable measurements.');
  assert.equal(process.argv.length, 2, 'The performance gate does not accept threshold, route or throttling overrides.');
  await mkdir(output,{recursive:true});
  await writeFile(resolve(output,'policy.json'),JSON.stringify(policy,null,2));
  await writeFile(resolve(output,'candidate.json'),JSON.stringify({
    commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
    workingTree:execFileSync('git',['status','--short'],{cwd:root,encoding:'utf8'}).trim(),
    node:process.version,architecture:process.arch,machine:machine(),
  },null,2));
  execFileSync(process.execPath,['scripts/build-public-pages.mjs'],{cwd:root,stdio:'inherit'});
  await rm(exportDir,{recursive:true,force:true}); await mkdir(resolve(exportDir,'en'),{recursive:true});
  for(const file of ['index.html','info.html','en/index.html','en/info.html','404.html']) await cp(resolve(root,file),resolve(exportDir,file));
  await cp(resolve(root,'src'),resolve(exportDir,'src'),{recursive:true});
  preview=await startPreview(exportDir);
  // A blank page or broken local asset can otherwise receive an apparently good score.
  for(const {route} of policy.scenarios) {
    const response=await fetch(preview.origin+route);assert.equal(response.status,200,route);
    const doc=parse(await response.text()), nodes=[];
    const walk=(node)=>{nodes.push(node);for(const child of node.childNodes||[]) walk(child);};walk(doc);
    const attr=(node,name)=>node.attrs?.find(a=>a.name===name)?.value;
    assert.equal(attr(nodes.find(n=>n.tagName==='html'),'lang'),route.startsWith('/en/')?'en':'es');
    assert.ok(nodes.some(n=>n.tagName==='h1'&&(n.childNodes||[]).length),`${route}: missing headline`);
    for(const image of nodes.filter(n=>n.tagName==='img')) {
      const src=attr(image,'src');if(!src||!src.startsWith('/')) continue;
      assert.equal((await fetch(preview.origin+src)).status,200,`${route}: ${src}`);
    }
  }
  const [{default:lighthouse},launcher,{default:desktop},{connect,PUPPETEER_REVISIONS},{install,Browser}]=await Promise.all([
    import('lighthouse'),import('chrome-launcher'),import('lighthouse/core/config/desktop-config.js'),import('puppeteer-core'),import('@puppeteer/browsers'),
  ]);
  const chromePath=process.env.CHROME_PATH||(await install({browser:Browser.CHROME,buildId:PUPPETEER_REVISIONS.chrome,cacheDir:resolve(homedir(),'.cache','zenloth-performance')})).executablePath;
  await writeFile(resolve(output,'browser.json'),JSON.stringify({executablePath:chromePath,expectedRevision:PUPPETEER_REVISIONS.chrome},null,2));
  for(const locale of [...new Set(policy.scenarios.map(s=>s.locale))]) {
  chrome=await launcher.launch({chromePath,chromeFlags:['--headless=new','--no-sandbox',`--accept-lang=${locale}`,`--lang=${locale}`],logLevel:'silent'});
  auditor=await connect({browserURL:`http://127.0.0.1:${chrome.port}`,defaultViewport:null});
  for(const profile of policy.profiles) for(const {route} of policy.scenarios.filter(s=>s.locale===locale)) for(let run=1;run<=policy.runs;run++) {
    const name=`${profile}-${route==='/'?'home':route.replace(/^\//,'').replace(/\W+/g,'-')}-${locale}-${run}`;
    console.log(`Lighthouse ${name}`);
    const page=await auditor.newPage();let result,preferences;
    try {
      await page.bringToFront();
      result=await lighthouse(preview.origin+route,{port:chrome.port,logLevel:'error',output:['html','json']},{
        ...(profile==='desktop'?desktop:{extends:'lighthouse:default'}),
        settings:{...(profile==='desktop'?desktop.settings:{}),...policy.settings},
      },page);
      preferences=await page.evaluate(()=>({browserLanguage:navigator.language,pageLanguage:document.documentElement.lang}));
    } finally { await page.close(); }
    assert.ok(result?.lhr&&Array.isArray(result.report)&&result.report.length===2,'Lighthouse did not return complete reports.');
    await writeFile(resolve(output,name+'.html'),result.report[0]);await writeFile(resolve(output,name+'.json'),result.report[1]);
    records.push({profile,route,locale,run,preferences,lhr:result.lhr});
    const score=result.lhr.categories?.performance?.score;
    console.log(`  Performance: ${Number.isFinite(score)?score*100:'unavailable'}`);
    assert.ok(!result.lhr.runtimeError&&Number.isFinite(score),result.lhr.runtimeError?.message||'Lighthouse could not measure performance.');
  }
  await auditor.disconnect();auditor=undefined;await chrome.kill();chrome=undefined;
  }
} catch(error) {
  console.error(error);process.exitCode=1;await mkdir(output,{recursive:true});await writeFile(resolve(output,'error.txt'),error.stack||String(error));
} finally {
  await cleanup();
  const summary=evaluateResults(records);if(process.exitCode) summary.passed=false;
  await mkdir(output,{recursive:true});await writeFile(resolve(output,'summary.json'),JSON.stringify(summary,null,2));
  const markdown=['## Lighthouse performance gate','',`Result: **${summary.passed?'PASS':'FAIL — do not merge'}**. Required median: >=90/100 for every route, language and profile.`,'',
    '| Profile | Route | Browser language | Median /100 |','| --- | --- | --- | --- |',...summary.groups.map(g=>`| ${g.profile} | ${g.route} | ${g.locale} | ${g.median===null?'missing':g.median*100} |`),'',...summary.failures.map(f=>`- ${f}`),'','See the retained HTML/JSON reports and error.txt if present.',''].join('\n');
  await writeFile(resolve(output,'summary.md'),markdown);if(process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY,markdown);
  console.log(markdown);console.log(`Reports retained in ${output}`);if(!summary.passed) process.exitCode=1;
}
