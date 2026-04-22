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

export function scrapeShareableBoard() {
  return {
    boardId: findLikelyBoardIdFromPage(),
    rows: collectRowsFromAnchors(),
    detectedColumnTitles: collectColumnTitles(),
    pageTitle: document.title,
    pageUrl: location.href
  };
}
