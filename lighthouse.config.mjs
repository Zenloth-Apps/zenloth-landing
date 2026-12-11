// Match the frontend performance gate: cold, simulated Lighthouse measurements.
export default {
  minimumScore: 0.90,
  runs: 3,
  routes: ['/', '/en/', '/info.html', '/en/info.html'],
  profiles: ['mobile', 'desktop'],
  settings: {
    onlyCategories: ['performance'],
    throttlingMethod: 'simulate',
    disableStorageReset: false,
    locale: 'en-US',
  },
};
