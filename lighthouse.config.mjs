// Match the frontend performance gate: cold, simulated Lighthouse measurements.
export default {
  minimumScore: 0.90,
  runs: 3,
  scenarios: [
    { route: '/', locale: 'es-CR', language: 'es' },
    { route: '/', locale: 'en-US', language: 'en' },
    { route: '/info.html', locale: 'es-CR', language: 'es' },
    { route: '/en/info.html', locale: 'en-US', language: 'en' },
  ],
  profiles: ['mobile', 'desktop'],
  settings: {
    onlyCategories: ['performance'],
    throttlingMethod: 'simulate',
    disableStorageReset: false,
    locale: 'en-US',
  },
};
