import { safeJsonParse } from './utils.js';

const API_URL = 'https://api.monday.com/v2';

async function mondayRequest(apiKey, query, variables = {}) {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': apiKey,
      'API-Version': '2025-10'
    },
    body: JSON.stringify({ query, variables })
  });

  const json = await response.json();
  if (!response.ok || json.errors?.length) {
    const message = json.errors?.map(error => error.message).join('; ') || `HTTP ${response.status}`;
    throw new Error(message);
  }
  return json.data;
}

export async function fetchBoardMeta(apiKey, boardId) {
  const query = `
    query ($boardId: [ID!]) {
      boards(ids: $boardId) {
        id
        name
        columns {
          id
          title
          type
        }
      }
    }
  `;

  const data = await mondayRequest(apiKey, query, { boardId: String(boardId) });
  return data.boards?.[0] || null;
}

export async function fetchBoardItems(apiKey, boardId, limit = 500) {
  const query = `
    query ($boardId: [ID!], $limit: Int!) {
      boards(ids: $boardId) {
        id
        items_page(limit: $limit) {
          items {
            id
            name
            column_values {
              id
              type
              text
              value
            }
          }
        }
      }
    }
  `;

  const data = await mondayRequest(apiKey, query, { boardId: String(boardId), limit });
  return data.boards?.[0]?.items_page?.items || [];
}

export async function createNumberColumn(apiKey, boardId, title, afterColumnId) {
  const mutation = `
    mutation ($boardId: ID!, $title: String!, $afterColumnId: ID) {
      create_column(board_id: $boardId, title: $title, column_type: numbers, after_column_id: $afterColumnId) {
        id
        title
        type
      }
    }
  `;

  const data = await mondayRequest(apiKey, mutation, {
    boardId: String(boardId),
    title,
    afterColumnId: afterColumnId || null
  });

  return data.create_column;
}

export async function updateItemViews(apiKey, boardId, itemId, viewsColumnId, viewsValue) {
  const columnValues = JSON.stringify({ [viewsColumnId]: String(viewsValue) });
  const mutation = `
    mutation ($boardId: ID!, $itemId: ID!, $columnValues: JSON!) {
      change_multiple_column_values(board_id: $boardId, item_id: $itemId, column_values: $columnValues) {
        id
      }
    }
  `;

  const data = await mondayRequest(apiKey, mutation, {
    boardId: String(boardId),
    itemId: String(itemId),
    columnValues
  });

  return data.change_multiple_column_values;
}

export function findColumnIdByTitle(board, targetTitle) {
  const title = (targetTitle || '').trim().toLowerCase();
  return board?.columns?.find(column => column.title.trim().toLowerCase() === title)?.id || null;
}

export function findColumnByTitle(board, targetTitle) {
  const title = (targetTitle || '').trim().toLowerCase();
  return board?.columns?.find(column => column.title.trim().toLowerCase() === title) || null;
}

export function extractLinkishValue(columnValue) {
  if (!columnValue) return null;

  if (columnValue.text && /^https?:\/\//i.test(columnValue.text)) {
    return columnValue.text.trim();
  }

  const parsed = safeJsonParse(columnValue.value);
  if (!parsed) return null;

  return parsed.url || parsed.text || parsed.link || null;
}

export function buildItemIndex(items, liveUrlColumnId, normaliseUrl = value => value?.trim()) {
  const index = new Map();
  for (const item of items) {
    const columnValue = item.column_values.find(value => value.id === liveUrlColumnId);
    const url = extractLinkishValue(columnValue);
    const normalised = normaliseUrl(url);
    if (normalised) index.set(normalised, item);
  }
  return index;
}
