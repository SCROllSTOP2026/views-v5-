# Monday Campaign View Updater Chrome Extension

A Manifest V3 Chrome extension that:

1. Stores a monday.com API key locally
2. Accepts a monday.com shareable board URL
3. Scans the shareable board for supported live asset links
4. Fetches the current public view count for each supported asset
5. Updates the matching monday.com item with the latest numeric views value
6. Shows a simple updated / failed / skipped summary in the popup, including the dated views column used for the run

## File structure

```text
monday-views-extension/
├── manifest.json
├── README.md
├── assets/
│   ├── icon16.png
│   ├── icon32.png
│   ├── icon48.png
│   └── icon128.png
└── src/
    ├── background.js
    ├── board-scraper.js
    ├── config.js
    ├── monday-api.js
    ├── platforms.js
    ├── popup.html
    ├── popup.js
    ├── storage.js
    ├── styles.css
    └── utils.js
```

## Setup

1. Download or clone the folder.
2. Open Chrome and go to `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the `monday-views-extension` folder.
6. Open the extension popup.
7. Open **Settings** and save:
   - Your monday.com API key
   - The title of the live URL column, for example `Content Link`
   - The title of the views column, for example `Views`
   - Optional board ID override if the shareable board cannot be resolved automatically
8. Paste the monday.com shareable board URL into the popup.
9. Click **Update Views**.

## Assumptions

- The monday shareable board is publicly viewable in the browser when the extension opens it.
- The board contains a URL or link-style column holding the live content URL.
- The URL stored in monday exactly matches the URL found on the shareable board for row matching.
- The target views column is a numbers-compatible column in monday.
- The saved API key belongs to a user who can read and update the board.

## Known limitations

### 1. Shareable board parsing is best-effort
This MVP scrapes the shareable board DOM and tries to discover the board ID from the rendered page. monday may change the DOM structure of shareable boards, so some boards may need the **Board ID override** setting.

### 2. Public view scraping is platform-sensitive
Instagram, TikTok, and YouTube can change markup, throttle requests, or vary the data exposed to public, logged-out traffic. The adapter architecture is intentionally split by platform so each parser can be improved independently later.

### 3. Matching currently uses the live asset URL
The update process indexes monday items by the live asset URL column. If the URL on the shareable board differs from the URL stored in the monday board, the item will not be matched.

### 4. Large boards
This MVP queries up to 500 items from the board. You can raise `maxRows` in `src/config.js` later if needed.

## Suggested next improvements

1. Add per-board saved presets so different teams can reuse mappings.
2. Add pagination for large boards and batch processing.
3. Add stronger shareable board parsing using richer row metadata if available.
4. Add retry logic and per-platform backoff.
5. Add additional platforms such as X, Facebook, LinkedIn, Shorts-only logic, and creators’ custom landing pages.
6. Add a run history page.
7. Add a dry-run mode.
8. Add a dedicated options page and encrypted local key storage.
9. Add better URL canonicalisation so shortened and tracking-heavy links still match the stored monday item.
10. Add support for creating a dated views snapshot column instead of updating a single persistent views column.

## Development notes

- `background.js` owns the run flow.
- `board-scraper.js` only handles monday shareable board scraping.
- `platforms.js` isolates platform-specific view extraction.
- `monday-api.js` wraps monday GraphQL calls.
- `storage.js` handles local settings storage.
- `popup.js` stays focused on popup UX only.
