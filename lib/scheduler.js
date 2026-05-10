/**
 * lib/scheduler.js  (v4 – Smart 24/7 Continuous Fetcher)
 *
 * Runs IPTV updates in a continuous loop:
 *   - Main update (Arabic/sports sources):   every UPDATE_INTERVAL_HOURS   (default 6h)
 *   - GitHub repo fetch (quality sources):   every GITHUB_INTERVAL_HOURS   (default 8h)
 *   - Both run immediately on startup if env flags are set
 *
 * The continuous loop means the server always has fresh streams
 * without needing manual intervention.
 */

const { updateIPTV }          = require('./updater');
const { generatePlaylist }    = require('./playlist');
const { fetchAndCheckGitHub } = require('./github-fetcher');

const UPDATE_INTERVAL_MS  = parseInt(process.env.UPDATE_INTERVAL_HOURS  || '6',  10) * 3_600_000;
const GITHUB_INTERVAL_MS  = parseInt(process.env.GITHUB_INTERVAL_HOURS  || '8',  10) * 3_600_000;

let updateTimer = null;
let githubTimer = null;
let _updateRunning = false;
let _githubRunning = false;

// ─── Status ──────────────────────────────────────────────────────────────────

let _status = {
  lastUpdate:     null,
  lastGithub:     null,
  nextUpdate:     null,
  nextGithub:     null,
  updateRunning:  false,
  githubRunning:  false,
  cycleCount:     0,
};

function getStatus() { return { ..._status }; }

// ─── Runners ─────────────────────────────────────────────────────────────────

async function runUpdate() {
  if (_updateRunning) { console.log('[scheduler] Update already running, skipping.'); return; }
  _updateRunning = true;
  _status.updateRunning = true;
  console.log('[scheduler] ▶ Running scheduled IPTV update…');
  try {
    await updateIPTV();
    await generatePlaylist();
    _status.lastUpdate = new Date().toISOString();
    _status.cycleCount++;
    console.log('[scheduler] ✓ Scheduled update complete.');
  } catch (err) {
    console.error('[scheduler] ✗ Scheduled update failed:', err.message);
  }
  _updateRunning = false;
  _status.updateRunning = false;
  _status.nextUpdate = new Date(Date.now() + UPDATE_INTERVAL_MS).toISOString();
}

async function runGitHubFetch() {
  if (_githubRunning) { console.log('[scheduler] GitHub fetch already running, skipping.'); return; }
  _githubRunning = true;
  _status.githubRunning = true;
  console.log('[scheduler] ▶ Running scheduled GitHub M3U fetch…');
  try {
    await fetchAndCheckGitHub();
    _status.lastGithub = new Date().toISOString();
    console.log('[scheduler] ✓ GitHub fetch complete.');
  } catch (err) {
    console.error('[scheduler] ✗ GitHub fetch failed:', err.message);
  }
  _githubRunning = false;
  _status.githubRunning = false;
  _status.nextGithub = new Date(Date.now() + GITHUB_INTERVAL_MS).toISOString();
}

// ─── Public API ───────────────────────────────────────────────────────────────

function scheduleUpdates() {
  console.log(`[scheduler] Auto-update every ${UPDATE_INTERVAL_MS/3_600_000}h | GitHub fetch every ${GITHUB_INTERVAL_MS/3_600_000}h`);
  console.log('[scheduler] 24/7 continuous mode active ♻');

  // Startup runs
  if (process.env.UPDATE_ON_START !== 'false') {
    console.log('[scheduler] Running initial IPTV update on startup…');
    runUpdate();
  }
  if (process.env.GITHUB_FETCH_ON_START !== 'false') {
    // Stagger by 30s so they don't slam concurrently
    setTimeout(() => { runGitHubFetch(); }, 30_000);
  }

  _status.nextUpdate = new Date(Date.now() + UPDATE_INTERVAL_MS).toISOString();
  _status.nextGithub = new Date(Date.now() + GITHUB_INTERVAL_MS + 30_000).toISOString();

  updateTimer = setInterval(runUpdate,       UPDATE_INTERVAL_MS);
  githubTimer = setInterval(runGitHubFetch,  GITHUB_INTERVAL_MS);
}

function stopSchedule() {
  if (updateTimer) clearInterval(updateTimer);
  if (githubTimer) clearInterval(githubTimer);
  updateTimer = null;
  githubTimer = null;
  console.log('[scheduler] Schedule stopped.');
}

module.exports = { scheduleUpdates, stopSchedule, runUpdate, runGitHubFetch, getStatus };
