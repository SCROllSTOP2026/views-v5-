export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function normaliseMetricString(value) {
  if (value == null) return null;
  const cleaned = String(value)
    .trim()
    .replace(/,/g, '')
    .replace(/\s+/g, ' ')
    .toUpperCase();

  const match = cleaned.match(/([\d.]+)\s*([KMB])?/);
  if (!match) return null;

  const amount = Number(match[1]);
  if (Number.isNaN(amount)) return null;

  const multiplier = match[2] === 'K' ? 1_000 : match[2] === 'M' ? 1_000_000 : match[2] === 'B' ? 1_000_000_000 : 1;
  return Math.round(amount * multiplier);
}

export function formatNumber(value) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return new Intl.NumberFormat().format(Number(value));
}

export function safeJsonParse(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function escapeGraphQLString(value) {
  return JSON.stringify(String(value));
}

export function createSummary(results) {
  const summary = {
    updated: 0,
    failed: 0,
    skipped: 0,
    details: results
  };

  for (const result of results) {
    if (result.status === 'updated') summary.updated += 1;
    else if (result.status === 'failed') summary.failed += 1;
    else summary.skipped += 1;
  }

  return summary;
}

export function extractBoardIdFromUrl(url) {
  if (!url) return null;
  const match = url.match(/\/boards\/(\d+)/i);
  return match ? match[1] : null;
}

export function isSupportedAssetUrl(url) {
  return /(instagram\.com|tiktok\.com|youtube\.com|youtu\.be)/i.test(url || '');
}
