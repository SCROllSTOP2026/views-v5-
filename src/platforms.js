import { normaliseMetricString } from './utils.js';

function detectPlatform(url) {
  const value = (url || '').toLowerCase();
  if (value.includes('youtube.com') || value.includes('youtu.be')) return 'youtube';
  if (value.includes('tiktok.com')) return 'tiktok';
  if (value.includes('instagram.com')) return 'instagram';
  return null;
}

function extractYoutubeViews(html) {
  const patterns = [
    /"viewCount":"(\d+)"/i,
    /itemprop="interactionCount" content="(\d+)"/i,
    /"videoViewCountRenderer"\s*:\s*\{[^}]*"viewCount"\s*:\s*\{[^}]*"simpleText"\s*:\s*"([^"]+) views"/i
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (!match) continue;
    const value = match[1].replace(/,/g, '');
    const numeric = Number(value);
    if (!Number.isNaN(numeric) && numeric > 0) return numeric;
    const normalised = normaliseMetricString(value);
    if (normalised != null) return normalised;
  }

  return null;
}

function extractTikTokViews(html) {
  const patterns = [
    /"playCount":(\d+)/i,
    /"playCount":"?(\d+)"?/i,
    /"videoCount":(\d+)/i,
    /"interactionStatistic"[^>]*userInteractionCount[^>]*content="(\d+)"/i
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) {
      const numeric = Number(match[1].replace(/,/g, ''));
      if (!Number.isNaN(numeric)) return numeric;
    }
  }

  return null;
}

function extractInstagramViews(html) {
  const patterns = [
    /"video_view_count":\s*(\d+)/i,
    /"video_play_count":\s*(\d+)/i,
    /content="([\d,.]+) Views, ([\d,.]+) Likes/i,
    /"play_count":\s*(\d+)/i
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (!match) continue;
    const source = match[1];
    const numeric = Number(String(source).replace(/,/g, ''));
    if (!Number.isNaN(numeric)) return numeric;
    const normalised = normaliseMetricString(source);
    if (normalised != null) return normalised;
  }

  return null;
}

export async function fetchViewCount(url) {
  const platform = detectPlatform(url);
  if (!platform) {
    return { platform: null, views: null, error: 'Unsupported platform' };
  }

  const response = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    credentials: 'omit',
    headers: {
      'accept-language': 'en-GB,en;q=0.9'
    }
  });

  if (!response.ok) {
    return { platform, views: null, error: `HTTP ${response.status}` };
  }

  const html = await response.text();
  let views = null;

  if (platform === 'youtube') views = extractYoutubeViews(html);
  if (platform === 'tiktok') views = extractTikTokViews(html);
  if (platform === 'instagram') views = extractInstagramViews(html);

  return {
    platform,
    views,
    error: views == null ? 'Could not extract public views' : null
  };
}

export function getPlatformLabel(url) {
  return detectPlatform(url) || 'unknown';
}
