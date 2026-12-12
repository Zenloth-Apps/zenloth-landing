// The URL stays the same; the stored preference overrides browser language.
(() => {
  const content = JSON.parse(document.getElementById('landing-translations').textContent);
  const key = 'zenloth_landing_language';
  let saved;
  try { saved = localStorage.getItem(key); } catch (_) { /* Storage may be disabled. */ }
  const preferred = (navigator.languages?.length ? navigator.languages : [navigator.language || ''])
    .map(value => value.toLowerCase().split('-')[0]).find(value => value === 'en' || value === 'es');
  let language = saved === 'en' || saved === 'es' ? saved : preferred || 'es';
  function apply(next) {
    language = next;
    document.documentElement.lang = language;
    for (const entry of content.entries) {
      const node = document.querySelector(`[data-landing-i18n="${entry.id}"]`);
      if (!node) continue;
      for (const item of entry.text || []) {
        const child = node.childNodes[item.index];
        if (child?.nodeType === Node.TEXT_NODE) child.nodeValue = item[language];
      }
      for (const [name, translations] of Object.entries(entry.attrs || {})) node.setAttribute(name, translations[language]);
    }
    document.title = content.metadata[language].title;
    for (const [selector, value] of Object.entries(content.metadata[language].tags)) {
      document.querySelector(selector)?.setAttribute('content', value);
    }
    document.dispatchEvent(new Event('landing-language-change'));
  }
  apply(language);
  for (const id of ['lang', 'lang2']) {
    const link = document.getElementById(id);
    if (!link) continue;
    link.addEventListener('click', event => {
      event.preventDefault();
      const next = language === 'es' ? 'en' : 'es';
      try { localStorage.setItem(key, next); } catch (_) { /* The current page still switches. */ }
      apply(next);
    });
  }
})();
