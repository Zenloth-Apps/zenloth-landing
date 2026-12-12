import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFragment } from 'parse5';

function attr(node, name) { return node.attrs?.find(a => a.name === name)?.value; }
function setAttr(node, name, value) {
  const existing = node.attrs.find(a => a.name === name);
  if (existing) existing.value = value; else node.attrs.push({ name, value });
}
function find(node, tag) {
  if (node.tagName === tag) return node;
  for (const child of node.childNodes || []) { const found = find(child, tag); if (found) return found; }
}
function relevant(node) { return (node.childNodes || []).filter(n => n.nodeName !== '#text' || n.value.trim()); }
function metadata(doc) {
  const head = find(doc, 'head'), nodes = head.childNodes || [];
  const title = nodes.find(n => n.tagName === 'title')?.childNodes?.[0]?.value;
  const tags = {};
  for (const [attribute, values] of [['name',['description','twitter:title','twitter:description']],['property',['og:title','og:description','og:locale']]]) {
    for (const value of values) {
      const node = nodes.find(n => n.tagName === 'meta' && attr(n, attribute) === value);
      assert.ok(node, `Missing metadata ${attribute}=${value}`);
      tags[`meta[${attribute}="${value}"]`] = attr(node, 'content');
    }
  }
  return {title,tags};
}

// Pair corresponding nodes from the two authored templates. Translation mutates
// only text nodes and safe presentation attributes, preserving controls, event
// handlers, form data and the current URL when the visitor changes language.
export function makeSingleUrlLanding(esDoc, enDoc) {
  const esBody = find(esDoc, 'body'), enBody = find(enDoc, 'body');
  assert.ok(esBody && enBody);
  const entries = []; let id = 0;
  const translatableAttrs = ['alt','aria-label','title','placeholder','href','lang','hreflang'];
  function pair(es, en, path) {
    assert.equal(es.nodeName,en.nodeName,`Mismatched language template at ${path}`);
    if (es.tagName === 'script' || es.tagName === 'style') return;
    if (es.nodeName === '#text' || es.nodeName === '#comment') return;
    if (es.tagName === 'option' && attr(es,'value') === undefined && attr(en,'value') !== undefined) setAttr(es,'value',attr(en,'value'));
    if (/^lang[23]?$/.test(attr(es,'id') || '')) { setAttr(es,'href','/'); setAttr(en,'href','/'); }
    const changes = { text: [], attrs: {} };
    for (const name of translatableAttrs) {
      const a = attr(es,name), b = attr(en,name);
      if (a !== undefined && b !== undefined && a !== b) changes.attrs[name] = {es:a,en:b};
    }
    const a = relevant(es), b = relevant(en);
    assert.equal(a.length,b.length,`Mismatched language template children at ${path}`);
    for(let i=0;i<a.length;i++) {
      assert.equal(a[i].nodeName,b[i].nodeName,`Mismatched language template child at ${path}/${i}`);
      if(a[i].nodeName === '#text' && a[i].value !== b[i].value) {
        changes.text.push({index:es.childNodes.indexOf(a[i]),es:a[i].value,en:b[i].value});
      } else pair(a[i],b[i],`${path}/${i}`);
    }
    if(changes.text.length || Object.keys(changes.attrs).length) {
      const marker = String(id++); setAttr(es,'data-landing-i18n',marker);
      entries.push({id:marker,...changes});
    }
  }
  pair(esBody,enBody,'body');
  const translations = JSON.stringify({entries,metadata:{es:metadata(esDoc),en:metadata(enDoc)}})
    .replaceAll('<','\\u003c').replaceAll('\u2028','\\u2028').replaceAll('\u2029','\\u2029');
  const runtime = readFileSync('scripts/landing-i18n-runtime.js','utf8');
  const nodes = parseFragment(`<script type="application/json" id="landing-translations">${translations}</script><script>${runtime}</script>`).childNodes;
  for (const node of nodes) node.parentNode = esBody;
  const scriptIndex = esBody.childNodes.findIndex(n => n.tagName === 'script');
  assert.ok(scriptIndex >= 0, 'Landing application script not found');
  esBody.childNodes.splice(scriptIndex,0,...nodes);
  return esDoc;
}
