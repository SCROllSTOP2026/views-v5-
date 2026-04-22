import { getSettings, saveSettings } from './storage.js';
import { formatNumber } from './utils.js';

const elements = {
  shareableUrl: document.getElementById('shareableUrl'),
  runButton: document.getElementById('runButton'),
  apiKey: document.getElementById('apiKey'),
  liveUrlColumnTitle: document.getElementById('liveUrlColumnTitle'),
  viewsColumnTitle: document.getElementById('viewsColumnTitle'),
  boardIdOverride: document.getElementById('boardIdOverride'),
  saveSettingsButton: document.getElementById('saveSettingsButton'),
  settingsState: document.getElementById('settingsState'),
  apiKeyState: document.getElementById('apiKeyState'),
  resultSummary: document.getElementById('resultSummary'),
  resultDetails: document.getElementById('resultDetails')
};

init().catch(showError);

elements.saveSettingsButton.addEventListener('click', async () => {
  try {
    const settings = await saveSettings({
      apiKey: elements.apiKey.value.trim(),
      liveUrlColumnTitle: elements.liveUrlColumnTitle.value.trim(),
      viewsColumnTitle: elements.viewsColumnTitle.value.trim(),
      boardIdOverride: elements.boardIdOverride.value.trim()
    });

    elements.settingsState.textContent = 'Settings saved.';
    renderApiKeyState(settings.apiKey);
  } catch (error) {
    showError(error);
  }
});

elements.runButton.addEventListener('click', async () => {
  try {
    setRunningState(true);
    renderSummary('Running update…');

    const response = await chrome.runtime.sendMessage({
      type: 'RUN_UPDATE',
      payload: {
        shareableUrl: elements.shareableUrl.value.trim()
      }
    });

    if (!response?.ok) {
      throw new Error(response?.error || 'Update failed.');
    }

    renderRunResult(response.result);
  } catch (error) {
    showError(error);
  } finally {
    setRunningState(false);
  }
});

async function init() {
  const settings = await getSettings();
  elements.apiKey.value = settings.apiKey;
  elements.liveUrlColumnTitle.value = settings.liveUrlColumnTitle;
  elements.viewsColumnTitle.value = settings.viewsColumnTitle;
  elements.boardIdOverride.value = settings.boardIdOverride;
  renderApiKeyState(settings.apiKey);
}

function renderApiKeyState(apiKey) {
  elements.apiKeyState.textContent = apiKey ? 'Saved' : 'Missing';
}

function renderSummary(html) {
  elements.resultSummary.classList.remove('empty');
  elements.resultSummary.innerHTML = html;
}

function renderRunResult(result) {
  renderSummary(`
    <strong>${result.boardName || 'Board'} updated</strong>
    Updated: ${result.updated} · Failed: ${result.failed} · Skipped: ${result.skipped}<br />
    Board ID: ${result.boardId}<br />
    Views column: ${result.targetViewsColumnTitle}${result.createdViewsColumn ? ' (created)' : ' (reused)'}
  `);

  elements.resultDetails.innerHTML = (result.details || [])
    .map(detail => `
      <div class="detail-row">
        <strong>${detail.status.toUpperCase()}</strong> ${detail.itemName || detail.liveUrl || 'Unknown row'}<br />
        ${detail.liveUrl || ''}<br />
        ${detail.views != null ? `Views: ${formatNumber(detail.views)}<br />` : ''}
        ${detail.reason || ''}
      </div>
    `)
    .join('');
}

function showError(error) {
  renderSummary(`<strong>Error</strong>${error.message || String(error)}`);
}

function setRunningState(isRunning) {
  elements.runButton.disabled = isRunning;
  elements.runButton.textContent = isRunning ? 'Updating…' : 'Update Views';
}
