(function (global) {
  'use strict';

  const STORAGE_KEY = 'active_thinking_players_v1';
  const PREFS_STORAGE_KEY = 'active_thinking_prefs_v1';
  const MAX_HISTORY_PER_GAME = 50;
  const MAX_NAME_LENGTH = 40;

  let memoryFallbackRaw = null;
  let memoryFallbackPrefs = { fontSize: 'normal', contrast: 'normal' };
  const listeners = new Set();
  const prefsListeners = new Set();
  let storageListenerBound = false;

  function sanitizePrefs(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const fontSize = (src.fontSize === 'large' || src.fontSize === 'xlarge') ? src.fontSize : 'normal';
    const contrast = src.contrast === 'high' ? 'high' : 'normal';
    return { fontSize, contrast };
  }

  function getDisplayPrefs() {
    try {
      const raw = global.localStorage.getItem(PREFS_STORAGE_KEY);
      if (raw) return sanitizePrefs(JSON.parse(raw));
    } catch (e) {
      // Ignore storage errors
    }
    return sanitizePrefs(memoryFallbackPrefs);
  }

  function applyDisplayPrefs(prefs) {
    const clean = sanitizePrefs(prefs);
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('data-font-size', clean.fontSize);
      document.documentElement.setAttribute('data-contrast', clean.contrast);
    }
    return clean;
  }

  function setDisplayPrefs(partial) {
    const current = getDisplayPrefs();
    const next = sanitizePrefs(Object.assign({}, current, partial || {}));
    memoryFallbackPrefs = next;
    try {
      global.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch (e) {
      // Ignore storage errors
    }
    applyDisplayPrefs(next);
    prefsListeners.forEach((fn) => {
      try { fn(next); } catch (e) {}
    });
    return next;
  }

  function buildComfortStripHtml() {
    return `
      <div class="at-comfort-strip" aria-label="התאמת נוחות תצוגה">
        <div class="at-comfort-group">
          <span class="at-comfort-label">גודל כתב:</span>
          <button type="button" class="at-comfort-btn" data-at-font="normal" title="כתב רגיל">א</button>
          <button type="button" class="at-comfort-btn" data-at-font="large" title="כתב גדול">א+</button>
          <button type="button" class="at-comfort-btn" data-at-font="xlarge" title="כתב גדול מאוד">א++</button>
        </div>
        <div class="at-comfort-group">
          <button type="button" class="at-comfort-btn" data-at-contrast-toggle="true" aria-pressed="false">ניגודיות גבוהה</button>
        </div>
      </div>
    `;
  }

  function bindComfortControls(rootEl) {
    if (!rootEl || typeof document === 'undefined') return function () {};
    function syncUi(prefs) {
      const p = sanitizePrefs(prefs || getDisplayPrefs());
      rootEl.querySelectorAll('[data-at-font]').forEach((btn) => {
        const active = btn.getAttribute('data-at-font') === p.fontSize;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      rootEl.querySelectorAll('[data-at-contrast-toggle]').forEach((btn) => {
        const isHigh = p.contrast === 'high';
        btn.classList.toggle('active', isHigh);
        btn.setAttribute('aria-pressed', isHigh ? 'true' : 'false');
        btn.textContent = isHigh ? '✓ ניגודיות גבוהה פעילה' : 'ניגודיות גבוהה';
      });
    }

    rootEl.querySelectorAll('[data-at-font]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setDisplayPrefs({ fontSize: btn.getAttribute('data-at-font') });
      });
    });

    rootEl.querySelectorAll('[data-at-contrast-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cur = getDisplayPrefs();
        setDisplayPrefs({ contrast: cur.contrast === 'high' ? 'normal' : 'high' });
      });
    });

    prefsListeners.add(syncUi);
    syncUi(getDisplayPrefs());
    return function () { prefsListeners.delete(syncUi); };
  }

  // Apply saved display preferences immediately on script load
  applyDisplayPrefs(getDisplayPrefs());

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeName(name) {
    return String(name == null ? '' : name).trim().replace(/\s+/g, ' ');
  }

  function createId() {
    return 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function readRaw() {
    try {
      const val = global.localStorage.getItem(STORAGE_KEY);
      if (val !== null) return val;
    } catch (e) {
      // Ignore storage access errors and fall back to memory
    }
    return memoryFallbackRaw;
  }

  function writeRaw(serialized) {
    memoryFallbackRaw = serialized;
    try {
      global.localStorage.setItem(STORAGE_KEY, serialized);
    } catch (e) {
      // Ignore storage quota / disabled errors; memoryFallbackRaw preserves session state
    }
  }

  function sanitizeRecord(rec, fallbackGameId) {
    if (!rec || typeof rec !== 'object') return null;
    const score = Math.max(0, Math.round(Number(rec.score) || 0));
    const level = Math.max(1, Math.min(10, Math.round(Number(rec.level) || 1)));
    const accuracy = Math.max(0, Math.min(100, Math.round(Number(rec.accuracy) || 0)));
    const avgReactionMs = Math.max(0, Math.round(Number(rec.avgReactionMs) || 0));
    const date = typeof rec.date === 'string' && rec.date ? rec.date : new Date().toISOString();
    const timeLabel = typeof rec.timeLabel === 'string' && rec.timeLabel
      ? rec.timeLabel
      : new Date(date).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
    const gameId = typeof rec.gameId === 'string' && rec.gameId ? rec.gameId : (fallbackGameId || '');
    return { date, timeLabel, gameId, level, accuracy, avgReactionMs, score };
  }

  function sanitizeGameStats(rawStats, gameId) {
    const src = rawStats && typeof rawStats === 'object' ? rawStats : {};
    const history = Array.isArray(src.history)
      ? src.history.map((r) => sanitizeRecord(r, gameId)).filter(Boolean).slice(0, MAX_HISTORY_PER_GAME)
      : [];
    const gamesPlayed = Math.max(history.length, Math.max(0, Math.round(Number(src.gamesPlayed) || 0)));
    const bestFromHistory = history.reduce((max, r) => Math.max(max, r.score), 0);
    const totalFromHistory = history.reduce((sum, r) => sum + r.score, 0);
    const bestScore = Math.max(bestFromHistory, Math.max(0, Math.round(Number(src.bestScore) || 0)));
    const lastScore = history.length > 0
      ? history[0].score
      : Math.max(0, Math.round(Number(src.lastScore) || 0));
    const totalScore = Math.max(totalFromHistory, Math.max(0, Math.round(Number(src.totalScore) || 0)));
    const lastLevel = history.length > 0
      ? history[0].level
      : Math.max(1, Math.min(10, Math.round(Number(src.lastLevel) || 1)));
    const lastPlayedAt = typeof src.lastPlayedAt === 'string' && src.lastPlayedAt
      ? src.lastPlayedAt
      : (history.length > 0 ? history[0].date : null);

    return {
      bestScore,
      lastScore,
      totalScore,
      gamesPlayed,
      lastLevel,
      lastPlayedAt,
      history
    };
  }

  function normalizeState(raw) {
    const parsed = raw && typeof raw === 'object' ? raw : {};
    const playersInput = Array.isArray(parsed.players) ? parsed.players : [];
    const seenIds = new Set();
    const players = [];

    playersInput.forEach((p) => {
      if (!p || typeof p !== 'object') return;
      const name = normalizeName(p.name);
      if (!name) return;
      const id = typeof p.id === 'string' && p.id && !seenIds.has(p.id) ? p.id : createId();
      seenIds.add(id);

      const games = {};
      if (p.games && typeof p.games === 'object') {
        Object.keys(p.games).forEach((gid) => {
          if (!gid) return;
          games[gid] = sanitizeGameStats(p.games[gid], gid);
        });
      }

      players.push({
        id,
        name: name.slice(0, MAX_NAME_LENGTH),
        createdAt: typeof p.createdAt === 'string' && p.createdAt ? p.createdAt : new Date().toISOString(),
        games
      });
    });

    const activeId = typeof parsed.activePlayerId === 'string' && players.some((p) => p.id === parsed.activePlayerId)
      ? parsed.activePlayerId
      : null;

    return {
      version: 1,
      activePlayerId: activeId,
      players
    };
  }

  function loadState() {
    const raw = readRaw();
    if (!raw) {
      return { version: 1, activePlayerId: null, players: [] };
    }
    try {
      return normalizeState(JSON.parse(raw));
    } catch (e) {
      return { version: 1, activePlayerId: null, players: [] };
    }
  }

  function saveState(state) {
    const normalized = normalizeState(state);
    writeRaw(JSON.stringify(normalized));
    notifyListeners(normalized);
    return normalized;
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function notifyListeners(stateSnapshot) {
    const snap = clone(stateSnapshot || loadState());
    listeners.forEach((fn) => {
      try {
        fn(snap);
      } catch (e) {
        // Ignore subscriber errors
      }
    });
  }

  function ensureStorageSync() {
    if (storageListenerBound || typeof global.addEventListener !== 'function') return;
    storageListenerBound = true;
    global.addEventListener('storage', (evt) => {
      if (!evt || evt.key === STORAGE_KEY || evt.key === null) {
        notifyListeners(loadState());
      }
      if (!evt || evt.key === PREFS_STORAGE_KEY || evt.key === null) {
        const p = applyDisplayPrefs(getDisplayPrefs());
        prefsListeners.forEach((fn) => {
          try { fn(p); } catch (e) {}
        });
      }
    });
  }

  function getState() {
    return clone(loadState());
  }

  function getPlayers() {
    return clone(loadState().players);
  }

  function getActivePlayer() {
    const state = loadState();
    if (!state.activePlayerId) return null;
    const found = state.players.find((p) => p.id === state.activePlayerId);
    return found ? clone(found) : null;
  }

  function setActivePlayer(playerId) {
    const state = loadState();
    if (!playerId) {
      state.activePlayerId = null;
      const saved = saveState(state);
      return { ok: true, activePlayer: null, state: clone(saved) };
    }
    const found = state.players.find((p) => p.id === playerId);
    if (!found) {
      return { ok: false, error: 'השחקן המבוקש לא נמצא.' };
    }
    state.activePlayerId = found.id;
    const saved = saveState(state);
    return { ok: true, activePlayer: clone(found), state: clone(saved) };
  }

  function addPlayer(name) {
    const clean = normalizeName(name);
    if (!clean) {
      return { ok: false, error: 'יש להזין שם שחקן.' };
    }
    if (clean.length > MAX_NAME_LENGTH) {
      return { ok: false, error: 'שם השחקן ארוך מדי (עד 40 תווים).' };
    }
    const state = loadState();
    const duplicate = state.players.find((p) => p.name.toLowerCase() === clean.toLowerCase());
    if (duplicate) {
      return { ok: false, error: 'קיים כבר שחקן בשם "' + duplicate.name + '".', existingPlayer: clone(duplicate) };
    }

    const player = {
      id: createId(),
      name: clean,
      createdAt: new Date().toISOString(),
      games: {}
    };
    state.players.push(player);
    state.activePlayerId = player.id;
    saveState(state);
    return { ok: true, player: clone(player) };
  }

  function renamePlayer(playerId, newName) {
    const clean = normalizeName(newName);
    if (!clean) {
      return { ok: false, error: 'יש להזין שם שחקן.' };
    }
    if (clean.length > MAX_NAME_LENGTH) {
      return { ok: false, error: 'שם השחקן ארוך מדי (עד 40 תווים).' };
    }
    const state = loadState();
    const player = state.players.find((p) => p.id === playerId);
    if (!player) {
      return { ok: false, error: 'השחקן לא נמצא.' };
    }
    const duplicate = state.players.find((p) => p.id !== playerId && p.name.toLowerCase() === clean.toLowerCase());
    if (duplicate) {
      return { ok: false, error: 'קיים כבר שחקן בשם "' + duplicate.name + '".' };
    }
    player.name = clean;
    saveState(state);
    return { ok: true, player: clone(player) };
  }

  function deletePlayer(playerId) {
    const state = loadState();
    const idx = state.players.findIndex((p) => p.id === playerId);
    if (idx === -1) {
      return { ok: false, error: 'השחקן לא נמצא.' };
    }
    state.players.splice(idx, 1);
    if (state.activePlayerId === playerId) {
      state.activePlayerId = state.players.length > 0 ? state.players[0].id : null;
    }
    saveState(state);
    return { ok: true, activePlayerId: state.activePlayerId };
  }

  function getGameStats(gameId, playerId) {
    const state = loadState();
    const pid = playerId || state.activePlayerId;
    if (!pid || !gameId) return null;
    const player = state.players.find((p) => p.id === pid);
    if (!player || !player.games || !player.games[gameId]) return null;
    return clone(player.games[gameId]);
  }

  function recordSession(gameId, record, playerId) {
    if (!gameId) return { saved: false, reason: 'missing_game_id' };
    const state = loadState();
    const pid = playerId || state.activePlayerId;
    if (!pid) return { saved: false, reason: 'no_active_player' };

    const player = state.players.find((p) => p.id === pid);
    if (!player) return { saved: false, reason: 'player_not_found' };

    const cleanRec = sanitizeRecord(record, gameId);
    if (!cleanRec) return { saved: false, reason: 'invalid_record' };

    if (!player.games || typeof player.games !== 'object') {
      player.games = {};
    }

    const existing = player.games[gameId]
      ? sanitizeGameStats(player.games[gameId], gameId)
      : {
          bestScore: 0,
          lastScore: 0,
          totalScore: 0,
          gamesPlayed: 0,
          lastLevel: 1,
          lastPlayedAt: null,
          history: []
        };

    const prevBest = existing.bestScore;
    const isNewBest = existing.gamesPlayed === 0 || cleanRec.score > prevBest;

    existing.bestScore = Math.max(prevBest, cleanRec.score);
    existing.lastScore = cleanRec.score;
    existing.totalScore = (existing.totalScore || 0) + cleanRec.score;
    existing.gamesPlayed = (existing.gamesPlayed || 0) + 1;
    existing.lastLevel = cleanRec.level;
    existing.lastPlayedAt = cleanRec.date;
    existing.history.unshift(cleanRec);
    if (existing.history.length > MAX_HISTORY_PER_GAME) {
      existing.history.length = MAX_HISTORY_PER_GAME;
    }

    player.games[gameId] = existing;
    saveState(state);

    return {
      saved: true,
      player: clone(player),
      stats: clone(existing),
      record: clone(cleanRec),
      isNewBest,
      prevBest
    };
  }

  function getPlayerSummary(playerOrId) {
    const state = loadState();
    const player = typeof playerOrId === 'string'
      ? state.players.find((p) => p.id === playerOrId)
      : playerOrId;
    if (!player || !player.games) {
      return { totalScore: 0, bestScoresSum: 0, totalSessions: 0, distinctGames: 0, lastPlayedAt: null };
    }
    let totalScore = 0;
    let bestScoresSum = 0;
    let totalSessions = 0;
    let distinctGames = 0;
    let lastPlayedAt = null;

    Object.keys(player.games).forEach((gid) => {
      const g = player.games[gid];
      if (!g || (g.gamesPlayed || 0) <= 0) return;
      distinctGames += 1;
      totalSessions += g.gamesPlayed || 0;
      totalScore += g.totalScore || 0;
      bestScoresSum += g.bestScore || 0;
      if (g.lastPlayedAt && (!lastPlayedAt || g.lastPlayedAt > lastPlayedAt)) {
        lastPlayedAt = g.lastPlayedAt;
      }
    });

    return { totalScore, bestScoresSum, totalSessions, distinctGames, lastPlayedAt };
  }

  function getLeaderboard(gameId) {
    const state = loadState();
    if (gameId) {
      return state.players
        .map((p) => {
          const g = p.games && p.games[gameId] ? p.games[gameId] : null;
          return {
            playerId: p.id,
            name: p.name,
            bestScore: g ? g.bestScore : 0,
            lastScore: g ? g.lastScore : 0,
            totalScore: g ? g.totalScore : 0,
            gamesPlayed: g ? g.gamesPlayed : 0,
            lastLevel: g ? g.lastLevel : 1,
            lastPlayedAt: g ? g.lastPlayedAt : null
          };
        })
        .sort((a, b) =>
          (b.bestScore - a.bestScore) ||
          (b.totalScore - a.totalScore) ||
          (b.gamesPlayed - a.gamesPlayed) ||
          a.name.localeCompare(b.name, 'he')
        );
    }

    return state.players
      .map((p) => {
        const s = getPlayerSummary(p);
        return {
          playerId: p.id,
          name: p.name,
          bestScoresSum: s.bestScoresSum,
          totalScore: s.totalScore,
          totalSessions: s.totalSessions,
          distinctGames: s.distinctGames,
          lastPlayedAt: s.lastPlayedAt
        };
      })
      .sort((a, b) =>
        (b.bestScoresSum - a.bestScoresSum) ||
        (b.totalScore - a.totalScore) ||
        (b.totalSessions - a.totalSessions) ||
        a.name.localeCompare(b.name, 'he')
      );
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    ensureStorageSync();
    listeners.add(fn);
    return function () {
      listeners.delete(fn);
    };
  }

  /* =========================================================================
   * GAME PAGE UI & SESSION INTEGRATION
   * ========================================================================= */

  function injectGamePageStyles() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('at-player-styles')) return;
    const style = document.createElement('style');
    style.id = 'at-player-styles';
    style.textContent = `
      .at-player-bar {
        background: var(--surface, #ffffff);
        border: 2px solid var(--border, #cbd5e1);
        border-radius: var(--radius, 16px);
        padding: 14px 18px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .at-player-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
      }
      .at-player-label {
        font-weight: 800;
        font-size: 20px;
        color: var(--ink, #111827);
      }
      .at-player-select, .at-player-input {
        min-height: 48px;
        padding: 6px 12px;
        border-radius: 10px;
        border: 2px solid #64748b;
        background: #ffffff;
        color: var(--ink, #111827);
        font-family: inherit;
        font-size: 19px;
        font-weight: 700;
      }
      .at-player-btn {
        min-height: 48px;
        padding: 8px 16px;
        border-radius: 10px;
        border: 2px solid #64748b;
        background: var(--surface-soft, #eef2f6);
        color: var(--ink, #111827);
        font-family: inherit;
        font-size: 19px;
        font-weight: 700;
        cursor: pointer;
      }
      .at-player-btn.primary {
        background: var(--primary, #1d4ed8);
        border-color: var(--primary, #1d4ed8);
        color: #ffffff;
      }
      .at-player-btn.success {
        background: var(--success, #0f766e);
        border-color: var(--success, #0f766e);
        color: #ffffff;
      }
      .at-player-stats {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }
      .at-player-chip {
        background: var(--surface-soft, #eef2f6);
        border: 2px solid var(--border, #cbd5e1);
        border-radius: 10px;
        padding: 6px 12px;
        font-size: 18px;
        font-weight: 700;
        color: var(--ink, #111827);
      }
      .at-player-chip.best {
        background: var(--success-soft, #ccfbf1);
        border-color: var(--success, #0f766e);
        color: #115e59;
      }
      .at-player-inline-form {
        display: none;
        width: 100%;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
        padding-top: 10px;
        border-top: 2px solid var(--border, #cbd5e1);
      }
      .at-player-inline-form.active {
        display: flex;
      }
      .at-player-msg {
        width: 100%;
        font-size: 18px;
        font-weight: 700;
        color: var(--ink-muted, #374151);
      }
      .at-player-msg.error { color: #b91c1c; }
      .at-player-msg.ok { color: #0f766e; }
      .at-results-save-banner {
        margin: 12px 0 18px;
        padding: 16px 18px;
        border-radius: 14px;
        border: 2px solid var(--border, #cbd5e1);
        background: var(--surface-soft, #eef2f6);
        font-size: 20px;
        font-weight: 700;
        display: none;
        flex-direction: column;
        gap: 12px;
      }
      .at-results-save-banner.active { display: flex; }
      .at-results-save-banner.saved {
        background: var(--success-soft, #ccfbf1);
        border-color: var(--success, #0f766e);
        color: #115e59;
      }
      .at-results-save-banner.new-best {
        background: #fef3c7;
        border-color: #d97706;
        color: #78350f;
      }
      .at-results-save-row {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        align-items: center;
      }
    `;
    document.head.appendChild(style);
  }

  function initGamePage(options) {
    if (typeof document === 'undefined') return null;
    const cfg = options || {};
    const gameId = cfg.gameId || (global.ActiveThinkingGame && global.ActiveThinkingGame.id) || '';
    const historyArr = Array.isArray(cfg.history) ? cfg.history : null;
    const renderHistoryFn = typeof cfg.renderHistoryTables === 'function' ? cfg.renderHistoryTables : null;

    if (!gameId) return null;

    injectGamePageStyles();
    ensureStorageSync();

    const appShell = document.querySelector('.app-shell');
    const headerBar = document.querySelector('.header-bar');
    if (!appShell || !headerBar) return null;

    let playerBar = document.getElementById('atPlayerBar');
    if (!playerBar) {
      playerBar = document.createElement('section');
      playerBar.id = 'atPlayerBar';
      playerBar.className = 'at-player-bar';
      playerBar.setAttribute('aria-label', 'בחירת שחקן ושמירת ניקוד');
      playerBar.innerHTML = `
        <div class="at-player-controls">
          <label for="atPlayerSelect" class="at-player-label">מי משחק כעת?</label>
          <select id="atPlayerSelect" class="at-player-select"></select>
          <button id="atToggleAddBtn" type="button" class="at-player-btn">+ הוספת שחקן</button>
        </div>
        <div id="atPlayerStats" class="at-player-stats"></div>
        <form id="atAddPlayerForm" class="at-player-inline-form">
          <label for="atNewPlayerInput" class="at-player-label">שם השחקן:</label>
          <input id="atNewPlayerInput" class="at-player-input" type="text" maxlength="${MAX_NAME_LENGTH}" placeholder="כתבו את שמכם..." />
          <button type="submit" class="at-player-btn primary">שמור והתחל</button>
          <button id="atCancelAddBtn" type="button" class="at-player-btn">ביטול</button>
          <div id="atPlayerFormMsg" class="at-player-msg" aria-live="polite"></div>
        </form>
        ${buildComfortStripHtml()}
      `;
      headerBar.insertAdjacentElement('afterend', playerBar);
      bindComfortControls(playerBar);
    }

    const screenResults = document.getElementById('screen-results');
    const resultsPraise = document.getElementById('resultsPraise');
    let resultsBanner = document.getElementById('atResultsSaveBanner');
    if (screenResults && !resultsBanner) {
      resultsBanner = document.createElement('div');
      resultsBanner.id = 'atResultsSaveBanner';
      resultsBanner.className = 'at-results-save-banner';
      resultsBanner.setAttribute('aria-live', 'polite');
      if (resultsPraise && resultsPraise.parentNode === screenResults) {
        resultsPraise.insertAdjacentElement('afterend', resultsBanner);
      } else {
        screenResults.insertBefore(resultsBanner, screenResults.firstChild);
      }
    }

    const elSelect = document.getElementById('atPlayerSelect');
    const elStats = document.getElementById('atPlayerStats');
    const elToggleAdd = document.getElementById('atToggleAddBtn');
    const elAddForm = document.getElementById('atAddPlayerForm');
    const elNewInput = document.getElementById('atNewPlayerInput');
    const elCancelAdd = document.getElementById('atCancelAddBtn');
    const elFormMsg = document.getElementById('atPlayerFormMsg');

    let pendingGuestRecord = null;

    function updateHistoryHeadings(player) {
      const instrTitle = document.querySelector('#instructionsHistoryWrap .history-title');
      const resTitle = document.querySelector('#resultsHistoryWrap .history-title');
      if (player) {
        if (instrTitle) instrTitle.textContent = 'היסטוריית האימונים של ' + player.name + ' במשחק זה';
        if (resTitle) resTitle.textContent = 'היסטוריית האימונים של ' + player.name + ' במשחק זה';
      } else {
        if (instrTitle) instrTitle.textContent = 'תוצאות קודמות באימון הנוכחי (אורח — בזיכרון בלבד)';
        if (resTitle) resTitle.textContent = 'היסטוריית האימונים (אורח — בזיכרון הדף בלבד)';
      }
    }

    function syncHistoryFromPlayer() {
      const active = getActivePlayer();
      updateHistoryHeadings(active);
      if (historyArr) {
        if (!active && pendingGuestRecord) {
          return;
        }
        historyArr.length = 0;
        if (active && active.games && active.games[gameId] && Array.isArray(active.games[gameId].history)) {
          active.games[gameId].history.forEach((item) => {
            historyArr.push(clone(item));
          });
        }
        if (renderHistoryFn) {
          renderHistoryFn();
        }
      }
    }

    function renderPlayerBar() {
      const state = loadState();
      const players = state.players;
      const active = state.activePlayerId
        ? players.find((p) => p.id === state.activePlayerId) || null
        : null;

      const optionsHtml = ['<option value="">— ללא שחקן (אורח) —</option>']
        .concat(players.map((p) => {
          const gs = p.games && p.games[gameId];
          const suffix = gs && gs.gamesPlayed > 0 ? ' (שיא: ' + gs.bestScore + ')' : '';
          return '<option value="' + escapeHtml(p.id) + '">' + escapeHtml(p.name + suffix) + '</option>';
        }))
        .join('');
      elSelect.innerHTML = optionsHtml;
      elSelect.value = active ? active.id : '';

      if (active) {
        const gs = active.games && active.games[gameId] ? active.games[gameId] : null;
        const best = gs ? gs.bestScore : 0;
        const total = gs ? gs.totalScore : 0;
        const count = gs ? gs.gamesPlayed : 0;
        elStats.innerHTML =
          '<span class="at-player-chip best">★ שיא אישי: ' + best + '</span>' +
          '<span class="at-player-chip">סה״כ נקודות: ' + total + '</span>' +
          '<span class="at-player-chip">משחקים: ' + count + '</span>';
      } else {
        elStats.innerHTML = '<span class="at-player-chip">מצב אורח — אפשר לשחק חופשי, או לבחור שם לשמירת שיאים</span>';
      }
    }

    function renderSavedBanner(saveRes) {
      if (!resultsBanner) return;
      resultsBanner.className = 'at-results-save-banner active ' + (saveRes.isNewBest ? 'new-best' : 'saved');
      const prevNote = saveRes.isNewBest && saveRes.prevBest > 0
        ? ' (שיפור מהשיא הקודם: ' + saveRes.prevBest + ')'
        : '';
      const msg = saveRes.isNewBest
        ? '★ כל הכבוד! שיא אישי חדש ל' + escapeHtml(saveRes.player.name) + ': ' + saveRes.record.score + ' נקודות' + prevNote + '.'
        : '✓ הציון (' + saveRes.record.score + ' נק׳) נשמר עבור ' + escapeHtml(saveRes.player.name) + ' • השיא האישי במשחק זה: ' + saveRes.stats.bestScore + ' נק׳.';
      resultsBanner.innerHTML = '<div>' + msg + '</div>';
    }

    function renderGuestSavePrompt(record) {
      if (!resultsBanner) return;
      const players = getPlayers();
      resultsBanner.className = 'at-results-save-banner active';
      const existingHtml = players.length > 0
        ? '<div class="at-results-save-row">' +
            '<label for="atResExistingSelect" style="font-size:18px;">או בחרו שחקן קיים:</label>' +
            '<select id="atResExistingSelect" class="at-player-select">' +
              players.map((p) => '<option value="' + escapeHtml(p.id) + '">' + escapeHtml(p.name) + '</option>').join('') +
            '</select>' +
            '<button id="atResSaveExistingBtn" type="button" class="at-player-btn success">שמור לשחקן שנבחר</button>' +
          '</div>'
        : '';

      resultsBanner.innerHTML =
        '<div>המשחק הסתיים עם ציון ' + record.score + ' (מצב אורח — עדיין לא נשמר). הזינו שם שחקן לשמירת הציון:</div>' +
        '<div class="at-results-save-row">' +
          '<input id="atResNewNameInput" class="at-player-input" type="text" maxlength="' + MAX_NAME_LENGTH + '" placeholder="שם שחקן חדש..." />' +
          '<button id="atResSaveNewBtn" type="button" class="at-player-btn primary">הוסף שחקן ושמור ציון</button>' +
        '</div>' +
        existingHtml +
        '<div id="atResSaveMsg" class="at-player-msg" aria-live="polite"></div>';

      const newInput = document.getElementById('atResNewNameInput');
      const saveNewBtn = document.getElementById('atResSaveNewBtn');
      const saveMsg = document.getElementById('atResSaveMsg');

      function commitSaveForPlayer(playerId) {
        if (!pendingGuestRecord) return;
        const recToSave = pendingGuestRecord;
        setActivePlayer(playerId);
        const res = recordSession(gameId, recToSave, playerId);
        pendingGuestRecord = null;
        if (res.saved) {
          syncHistoryFromPlayer();
          renderPlayerBar();
          renderSavedBanner(res);
        }
      }

      if (saveNewBtn && newInput) {
        saveNewBtn.addEventListener('click', () => {
          const added = addPlayer(newInput.value);
          if (!added.ok) {
            if (added.existingPlayer) {
              saveMsg.className = 'at-player-msg error';
              saveMsg.textContent = added.error + ' ניתן לבחור אותו מהרשימה למטה.';
            } else {
              saveMsg.className = 'at-player-msg error';
              saveMsg.textContent = added.error;
            }
            return;
          }
          commitSaveForPlayer(added.player.id);
        });
      }

      const existSelect = document.getElementById('atResExistingSelect');
      const existBtn = document.getElementById('atResSaveExistingBtn');
      if (existBtn && existSelect) {
        existBtn.addEventListener('click', () => {
          if (existSelect.value) {
            commitSaveForPlayer(existSelect.value);
          }
        });
      }
    }

    elSelect.addEventListener('change', () => {
      setActivePlayer(elSelect.value || null);
      syncHistoryFromPlayer();
      renderPlayerBar();
    });

    elToggleAdd.addEventListener('click', () => {
      const opening = !elAddForm.classList.contains('active');
      elAddForm.classList.toggle('active', opening);
      elFormMsg.textContent = '';
      elFormMsg.className = 'at-player-msg';
      if (opening) {
        elNewInput.value = '';
        elNewInput.focus();
      }
    });

    elCancelAdd.addEventListener('click', () => {
      elAddForm.classList.remove('active');
      elFormMsg.textContent = '';
    });

    elAddForm.addEventListener('submit', (evt) => {
      evt.preventDefault();
      const res = addPlayer(elNewInput.value);
      if (!res.ok) {
        elFormMsg.className = 'at-player-msg error';
        elFormMsg.textContent = res.error;
        return;
      }
      elNewInput.value = '';
      elAddForm.classList.remove('active');
      elFormMsg.textContent = '';
      syncHistoryFromPlayer();
      renderPlayerBar();
    });

    subscribe(() => {
      syncHistoryFromPlayer();
      renderPlayerBar();
    });

    // Clear pending guest record whenever a new game play starts
    const screenPlay = document.getElementById('screen-play');
    if (screenPlay && typeof MutationObserver === 'function') {
      const obs = new MutationObserver(() => {
        if (screenPlay.classList.contains('active')) {
          pendingGuestRecord = null;
          if (resultsBanner) {
            resultsBanner.className = 'at-results-save-banner';
            resultsBanner.innerHTML = '';
          }
        }
      });
      obs.observe(screenPlay, { attributes: true, attributeFilter: ['class'] });
    }

    // Initial sync
    syncHistoryFromPlayer();
    renderPlayerBar();

    return {
      onSessionComplete(record) {
        const active = getActivePlayer();
        if (active) {
          pendingGuestRecord = null;
          const res = recordSession(gameId, record, active.id);
          if (res.saved) {
            syncHistoryFromPlayer();
            renderPlayerBar();
            renderSavedBanner(res);
          }
          return res;
        }
        pendingGuestRecord = sanitizeRecord(record, gameId);
        if (pendingGuestRecord) {
          renderGuestSavePrompt(pendingGuestRecord);
        }
        return { saved: false, reason: 'no_active_player' };
      }
    };
  }

  global.ActiveThinkingPlayers = {
    STORAGE_KEY,
    escapeHtml,
    getState,
    getPlayers,
    getActivePlayer,
    setActivePlayer,
    addPlayer,
    renamePlayer,
    deletePlayer,
    getGameStats,
    recordSession,
    getPlayerSummary,
    getLeaderboard,
    subscribe,
    getDisplayPrefs,
    setDisplayPrefs,
    buildComfortStripHtml,
    bindComfortControls,
    initGamePage
  };
})(typeof window !== 'undefined' ? window : globalThis);
