import { getSettings, saveRunSummary } from './storage.js';
import { sleep, createSummary, extractBoardIdFromUrl, isSupportedAssetUrl, normaliseMetricString } from './utils.js';
import { buildItemIndex, createNumberColumn, fetchBoardItems, fetchBoardMeta, findColumnByTitle, findColumnIdByTitle, updateItemViews } from './monday-api.js';


function scrapeShareableBoardPage() {
  function textFrom(el) {
    return (el?.innerText || el?.textContent || '').trim();
  }

  function findLikelyBoardIdFromPage() {
    const html = document.documentElement.innerHTML;
    const patterns = [
      /"board_id":\s*(\d+)/i,
      /"boardId":\s*"?(\d+)"?/i,
      /\/boards\/(\d+)/i
    ];

    for (const pattern of patterns) {
      const match = html.match(pattern);
      if (match) return match[1];
    }

    return null;
  }

  function uniqueByUrl(rows) {
    const seen = new Set();
    return rows.filter(row => {
      const key = row.liveUrl;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function collectRowsFromAnchors() {
    const anchors = [...document.querySelectorAll('a[href]')];
    const rows = [];

    for (const anchor of anchors) {
      const href = anchor.href;
      if (!/(instagram\.com|tiktok\.com|youtube\.com|youtu\.be)/i.test(href)) continue;

      const rowRoot = anchor.closest('[data-testid*="row"], [role="row"], .pulse-component, .board-row, .item-row') || anchor.parentElement;
      const itemId = rowRoot?.getAttribute?.('data-pulse-id') || rowRoot?.dataset?.pulseId || rowRoot?.dataset?.itemId || null;

      rows.push({
        itemId,
        itemName: textFrom(rowRoot)?.slice(0, 200) || textFrom(anchor),
        liveUrl: href,
        source: 'shareable-board-dom'
      });
    }

    return uniqueByUrl(rows);
  }

  function collectColumnTitles() {
    return [...document.querySelectorAll('[role="columnheader"], .board-header-cell, .column-title')]
      .map(textFrom)
      .filter(Boolean);
  }

  return {
    boardId: findLikelyBoardIdFromPage(),
    rows: collectRowsFromAnchors(),
    detectedColumnTitles: collectColumnTitles(),
    pageTitle: document.title,
    pageUrl: location.href
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== 'RUN_UPDATE') return false;

  runUpdate(message.payload)
    .then(result => sendResponse({ ok: true, result }))
    .catch(error => sendResponse({ ok: false, error: error.message || String(error) }));

  return true;
});

async function openTabAndScrape(url, pageFunction, waitMs = 3500) {
  const tab = await chrome.tabs.create({ url, active: false });

  try {
    await waitForTabLoad(tab.id);
    await sleep(waitMs);

    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: pageFunction
    });

    return result;
  } finally {
    await chrome.tabs.remove(tab.id).catch(() => {});
  }
}

async function openShareableBoardAndScrape(url) {
  return openTabAndScrape(url, scrapeShareableBoardPage, 2500);
}

function waitForTabLoad(tabId) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      reject(new Error('Timed out waiting for page to load'));
    }, 30000);

    function listener(updatedTabId, changeInfo) {
      if (updatedTabId === tabId && changeInfo.status === 'complete') {
        clearTimeout(timeout);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    }

    chrome.tabs.onUpdated.addListener(listener);
  });
}

function scrapeLiveAssetPage() {
  function textFrom(el) {
    return (el?.innerText || el?.textContent || '').trim();
  }

  function normaliseMetricStringLocal(value) {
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

  function readMeta(property, attr = 'content') {
    return document.querySelector(`meta[property="${property}"], meta[name="${property}"]`)?.getAttribute(attr) || null;
  }

  function findNumberInTexts(candidates) {
    for (const value of candidates) {
      const normalised = normaliseMetricStringLocal(value);
      if (normalised != null) return normalised;
    }
    return null;
  }

  const url = location.href;
  const html = document.documentElement.outerHTML;
  const title = document.title;
  let platform = null;
  let views = null;

  if (/youtube\.com|youtu\.be/i.test(url)) {
    platform = 'youtube';
    const ytJsonMatch = html.match(/"viewCount":"(\d+)"/i);
    if (ytJsonMatch) views = Number(ytJsonMatch[1]);

    if (views == null) {
      const candidates = [
        textFrom(document.querySelector('ytd-watch-info-text .bold.style-scope.yt-formatted-string')),
        textFrom(document.querySelector('.view-count')),
        readMeta('interactionCount'),
        readMeta('og:video:tag')
      ].filter(Boolean);
      views = findNumberInTexts(candidates);
    }
  } else if (/tiktok\.com/i.test(url)) {
    platform = 'tiktok';
    const jsonMatch = html.match(/"playCount":(\d+)/i) || html.match(/"playCount":"?(\d+)"?/i);
    if (jsonMatch) views = Number(jsonMatch[1]);

    if (views == null) {
      const selectors = [
        '[data-e2e="video-views"]',
        '[data-e2e="browse-video-feed"] [data-e2e="video-views"]',
        'strong[data-e2e="video-views"]'
      ];
      const candidates = selectors.map(sel => textFrom(document.querySelector(sel))).filter(Boolean);
      views = findNumberInTexts(candidates);
    }
  } else if (/instagram\.com/i.test(url)) {
    platform = 'instagram';
    const igMatch = html.match(/"video_view_count":\s*(\d+)/i) || html.match(/"video_play_count":\s*(\d+)/i) || html.match(/"play_count":\s*(\d+)/i);
    if (igMatch) views = Number(igMatch[1]);

    if (views == null) {
      const candidates = [
        readMeta('og:description'),
        textFrom(document.querySelector('section span html-span')),
        textFrom(document.querySelector('section span')),
        textFrom(document.querySelector('header section'))
      ].filter(Boolean);
      views = findNumberInTexts(candidates);
    }
  }

  return {
    url,
    title,
    platform,
    views,
    error: views == null ? 'Could not extract public views from page DOM' : null
  };
}

function normaliseUrlForMatch(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    parsed.hash = '';
    if (/youtube\.com|youtu\.be/i.test(parsed.hostname)) {
      if (parsed.hostname.includes('youtu.be')) {
        const id = parsed.pathname.replace(/^\//, '');
        return `youtube:${id}`;
      }
      const videoId = parsed.searchParams.get('v');
      if (videoId) return `youtube:${videoId}`;
      return `${parsed.origin}${parsed.pathname}`.replace(/\/$/, '');
    }
    if (/tiktok\.com/i.test(parsed.hostname)) {
      return `${parsed.origin}${parsed.pathname}`.replace(/\/$/, '');
    }
    if (/instagram\.com/i.test(parsed.hostname)) {
      const match = parsed.pathname.match(/\/(reel|p|tv)\/([^/?#]+)/i);
      if (match) return `instagram:${match[1].toLowerCase()}:${match[2]}`;
      return `${parsed.origin}${parsed.pathname}`.replace(/\/$/, '');
    }
    return `${parsed.origin}${parsed.pathname}${parsed.search}`.replace(/\/$/, '');
  } catch {
    return url.trim();
  }
}

async function fetchLiveAssetViews(url) {
  const result = await openTabAndScrape(url, scrapeLiveAssetPage, 4500);
  return result;
}

function getTodayViewsColumnTitle(suffix = 'Views') {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = String(now.getFullYear());
  const cleanSuffix = (suffix || 'Views').trim();
  return `${day}-${month}-${year} ${cleanSuffix}`.trim();
}

async function resolveRunViewsColumn(apiKey, boardMeta, boardId, settings) {
  const todayColumnTitle = getTodayViewsColumnTitle(settings.viewsColumnTitle);
  const existingTodayColumn = findColumnByTitle(boardMeta, todayColumnTitle);
  if (existingTodayColumn) {
    return {
      boardMeta,
      columnId: existingTodayColumn.id,
      columnTitle: existingTodayColumn.title,
      created: false
    };
  }

  const anchorColumn = findColumnByTitle(boardMeta, settings.viewsColumnTitle) || findColumnByTitle(boardMeta, settings.liveUrlColumnTitle);
  const createdColumn = await createNumberColumn(apiKey, boardId, todayColumnTitle, anchorColumn?.id || null);
  const refreshedBoardMeta = await fetchBoardMeta(apiKey, boardId);

  return {
    boardMeta: refreshedBoardMeta || boardMeta,
    columnId: createdColumn.id,
    columnTitle: createdColumn.title || todayColumnTitle,
    created: true
  };
}

async function runUpdate(payload) {
  const settings = await getSettings();
  if (!settings.apiKey) throw new Error('No monday.com API key saved. Add it in Settings first.');
  if (!payload?.shareableUrl) throw new Error('Please add a monday.com shareable board URL.');

  const boardSnapshot = await openShareableBoardAndScrape(payload.shareableUrl).catch(() => null);
  const boardId = settings.boardIdOverride || boardSnapshot?.boardId || extractBoardIdFromUrl(payload.shareableUrl);
  if (!boardId) {
    throw new Error('Could not resolve the board ID from the shareable board. Add the board ID override in Settings for this board.');
  }

  let boardMeta = await fetchBoardMeta(settings.apiKey, boardId);
  if (!boardMeta) throw new Error(`Could not load board metadata for board ${boardId}.`);

  const liveUrlColumnId = findColumnIdByTitle(boardMeta, settings.liveUrlColumnTitle);

  if (!liveUrlColumnId) throw new Error(`Could not find a column titled "${settings.liveUrlColumnTitle}" on this board.`);

  const runViewsColumn = await resolveRunViewsColumn(settings.apiKey, boardMeta, boardId, settings);
  boardMeta = runViewsColumn.boardMeta;
  const viewsColumnId = runViewsColumn.columnId;

  const boardItems = await fetchBoardItems(settings.apiKey, boardId, settings.maxRows);
  const itemIndex = buildItemIndex(boardItems, liveUrlColumnId, normaliseUrlForMatch);

  const candidateRows = (boardSnapshot.rows || []).filter(row => row.liveUrl);
  const results = [];

  for (const row of candidateRows) {
    const liveUrl = row.liveUrl.trim();
    if (!isSupportedAssetUrl(liveUrl)) {
      results.push({ ...row, status: 'skipped', reason: 'Unsupported URL' });
      continue;
    }

    const item = itemIndex.get(normaliseUrlForMatch(liveUrl));
    if (!item) {
      results.push({ ...row, status: 'failed', reason: 'No matching monday item found for URL' });
      continue;
    }

    try {
      const scrapeResult = await fetchLiveAssetViews(liveUrl);
      if (scrapeResult.views == null) {
        results.push({ ...row, itemId: item.id, platform: scrapeResult.platform, status: 'failed', reason: scrapeResult.error });
        continue;
      }

      await updateItemViews(settings.apiKey, boardId, item.id, viewsColumnId, scrapeResult.views);
      results.push({
        ...row,
        itemId: item.id,
        platform: scrapeResult.platform,
        views: scrapeResult.views,
        status: 'updated'
      });
    } catch (error) {
      results.push({ ...row, itemId: item.id, status: 'failed', reason: error.message || String(error) });
    }

    await sleep(settings.requestDelayMs);
  }

  const summary = createSummary(results);
  await saveRunSummary({ boardId, shareableUrl: payload.shareableUrl, summary });

  return {
    boardId,
    boardName: boardMeta.name,
    pageTitle: boardSnapshot.pageTitle,
    detectedColumnTitles: boardSnapshot.detectedColumnTitles,
    targetViewsColumnTitle: runViewsColumn.columnTitle,
    createdViewsColumn: runViewsColumn.created,
    ...summary
  };
}
