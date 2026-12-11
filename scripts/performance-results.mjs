import policy from '../lighthouse.config.mjs';

export function evaluateResults(records) {
  const failures = [], groups = [];
  if (records.length !== policy.profiles.length * policy.routes.length * policy.runs) failures.push('Incomplete or unexpected report count.');
  for (const profile of policy.profiles) for (const route of policy.routes) {
    const runs = records.filter((record) => record.profile === profile && record.route === route);
    const scores = [];
    if (runs.length !== policy.runs || new Set(runs.map((r) => r.run)).size !== policy.runs) failures.push(`${profile} ${route}: expected ${policy.runs} distinct runs.`);
    for (const { lhr, run } of runs) {
      const score = lhr?.categories?.performance?.score, settings = lhr?.configSettings;
      let url;
      try { url = new URL(lhr?.finalDisplayedUrl || lhr?.finalUrl); } catch { /* Invalid evidence. */ }
      if (lhr?.runtimeError || !Number.isFinite(score) || score < 0 || score > 1 ||
          settings?.formFactor !== profile || settings?.throttlingMethod !== 'simulate' ||
          settings?.disableStorageReset !== false || !url || url.pathname !== route ||
          url.hostname !== '127.0.0.1' || !Number.isInteger(run) || run < 1 || run > policy.runs) {
        failures.push(`${profile} ${route} run ${run}: failed, missing or mismatched measurement.`);
      } else scores.push(score);
    }
    scores.sort((a, b) => a - b);
    const median = scores.length === policy.runs ? scores[Math.floor(scores.length / 2)] : null;
    if (median === null || median < policy.minimumScore) failures.push(`${profile} ${route}: median ${median === null ? 'unavailable' : median * 100} < ${policy.minimumScore * 100}. Investigate before merging.`);
    groups.push({ profile, route, scores, median });
  }
  return { passed: failures.length === 0, minimumScore: policy.minimumScore, groups, failures };
}
