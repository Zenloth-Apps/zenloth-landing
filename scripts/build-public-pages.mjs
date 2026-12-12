import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parse, parseFragment, serialize } from 'parse5';
import { renderStoreBadges } from './mobile-stores.mjs';
import { makeSingleUrlLanding } from './landing-i18n-build.mjs';
const base = 'https://info.zenloth.tech';
const routes = [];
let spanishHome;
function walk(node, fn) { fn(node); for (const child of [...node.childNodes || []]) walk(child, fn); }
function attribute(node, name, value) {
  const found = node.attrs.find((attr) => attr.name === name);
  if (value === undefined) return found?.value;
  if (found) found.value = value; else node.attrs.push({ name, value });
}
function fragment(html, parent) {
  const nodes = parseFragment(html).childNodes;
  for (const node of nodes) node.parentNode = parent;
  return nodes;
}
for (const file of ['index.html', 'info.html']) {
  for (const lang of ['es', 'en']) {
    const sourceFile = file === 'index.html' ? `templates/index.${lang}.html` : file;
    const source = readFileSync(sourceFile, 'utf8').replaceAll("'src/", "'/src/");
    const doc = parse(source); let head;
    const path = file === 'index.html' ? '/' : `${lang === 'en' ? '/en/' : '/'}${file}`;
    const esPath = file === 'index.html' ? '/' : '/info.html';
    const enPath = file === 'index.html' ? '/' : '/en' + esPath;
    const title = file === 'index.html'
      ? lang === 'es' ? 'Zenloth — Bienestar financiero' : 'Zenloth — Financial well-being'
      : lang === 'es' ? 'Zenloth — Centro de información' : 'Zenloth — Information center';
    const description = file === 'index.html'
      ? (lang === 'es'
        ? 'Zenloth: bienestar financiero con IA y psicología del dinero para personas, empresas y asociaciones en Latinoamérica.'
        : 'Zenloth: financial well-being with AI and money psychology for people, companies and associations across Latin America.')
      : (lang === 'es'
        ? 'Conocé Zenloth: organizá tu presupuesto y tus metas financieras con Zenny. Consultá nuestros documentos oficiales y opciones de contacto.'
        : 'Meet Zenloth: organize your budget and financial goals with Zenny. Read our official documents and find contact information.');
    walk(doc, (node) => {
      if (node.tagName === 'head') head = node;
      if (!node.attrs) return;
      if (node.tagName === 'html') attribute(node, 'lang', lang);
      if (attribute(node, 'data-store-badges') !== undefined) node.childNodes = fragment(renderStoreBadges(lang), node);
      const translated = attribute(node, 'data-' + lang);
      if (translated !== undefined) node.childNodes = fragment(translated, node);
      for (const attr of node.attrs) {
        if (['src','data-bg','data-src'].includes(attr.name) && attr.value.startsWith('src/')) attr.value = '/' + attr.value;
        if (attr.name === 'href') {
          const internal = attr.value.match(/^(?:\.\/|\/)?(?:en\/)?(index|info)\.html(#[\s\S]*)?$/);
          if (internal) attr.value = (internal[1] === 'index' ? '/' : (lang === 'en' ? '/en/info.html' : '/info.html')) + (internal[2] || '');
          else if (['/', '/en/'].includes(attr.value)) attr.value = '/';
        }
      }
      if (/^lang[23]?$/.test(attribute(node, 'id') || '')) {
        attribute(node, 'href', file === 'index.html' ? '/' : (lang === 'es' ? enPath : esPath));
        attribute(node, 'lang', lang === 'es' ? 'en' : 'es');
        attribute(node, 'hreflang', lang === 'es' ? 'en' : 'es');
        node.childNodes = fragment(lang === 'es' ? 'EN' : 'ES', node);
      }
      if (node.tagName === 'a' && /^https:\/\/zenloth\.tech(?:\/es)?\/?$/.test(attribute(node, 'href') || '')) attribute(node, 'href', `https://zenloth.tech${lang === 'es' ? '/es' : '/'}`);
      if (attribute(node, 'data-legal')) attribute(node, 'href', `https://zenloth.tech${lang === 'es' ? '/es' : ''}/${attribute(node, 'data-legal')}`);
    });
    assert.ok(head);
    head.childNodes = head.childNodes.filter((node) => {
      if (node.nodeName === '#text' && !node.value.trim()) return false;
      if (node.tagName === 'title') return false;
      if (node.tagName === 'script' && attribute(node, 'type') === 'application/ld+json') return false;
      if (node.tagName === 'link' && ['canonical','alternate'].includes(attribute(node, 'rel'))) return false;
      return !(node.tagName === 'meta' && (['description','twitter:card','twitter:title','twitter:description','twitter:image'].includes(attribute(node,'name')) || attribute(node,'property')?.startsWith('og:')));
    });
    const image = base + '/src/story/05_walk_black_clean-lg.jpg';
    const metadata = `<title>${title}</title><meta name="description" content="${description}">
<link rel="canonical" href="${base + path}">${file === 'index.html' ? '' : `<link rel="alternate" hreflang="es" href="${base + esPath}"><link rel="alternate" hreflang="en" href="${base + enPath}"><link rel="alternate" hreflang="x-default" href="${base + esPath}">`}
<meta property="og:type" content="website"><meta property="og:site_name" content="Zenloth"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${base + path}"><meta property="og:locale" content="${lang === 'es' ? 'es_CR' : 'en_US'}"><meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${image}">
<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org','@type':'WebSite',name:'Zenloth',url:base + '/',inLanguage:['es','en']})}</script>`;
    head.childNodes.push(...fragment(metadata, head));
    walk(doc, (node) => {
      const tail = node.tagName === 'body' && node.childNodes.at(-1);
      if (tail?.nodeName === '#text' && !tail.value.trim()) tail.value = '\n';
    });
    if (file === 'index.html') {
      if (lang === 'es') spanishHome = doc;
      else {
        writeFileSync('index.html', serialize(makeSingleUrlLanding(spanishHome, doc)) + '\n');
        mkdirSync('en', { recursive: true });
        const redirect = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><link rel="canonical" href="${base}/"><script>try{localStorage.setItem('zenloth_landing_language','en')}catch(e){}location.replace('/'+location.search+location.hash)</script><meta http-equiv="refresh" content="0;url=/"><title>Zenloth</title></head><body><a href="/">Continue to Zenloth</a></body></html>`;
        writeFileSync('en/index.html',redirect + '\n'); routes.push(base + '/');
      }
    } else {
      const target = lang === 'en' ? 'en/' + file : file;
      if (lang === 'en') mkdirSync('en', { recursive: true });
      writeFileSync(target, serialize(doc) + '\n'); routes.push(base + path);
    }
  }
}
writeFileSync('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`);
writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${routes.map((url) => `<url><loc>${url}</loc></url>`).join('')}</urlset>\n`);
writeFileSync('release.json', JSON.stringify({ revision: execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim() }) + '\n');
console.log('Prepared the single-URL landing, legacy redirect, and information pages.');
