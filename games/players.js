(function (global) {
  'use strict';

  const STORAGE_KEY = 'active_thinking_players_v1';
  const PREFS_STORAGE_KEY = 'active_thinking_prefs_v1';
  const FS_DB_NAME = 'active_thinking_fs_v1';
  const FS_STORE_NAME = 'handles';
  const FS_HANDLE_KEY = 'scores_backup_handle';
  const MAX_HISTORY_PER_GAME = 50;
  const MAX_RECENT_GAMES = 5;
  const MAX_NAME_LENGTH = 40;

  let memoryFallbackRaw = null;
  let memoryFallbackPrefs = { fontSize: 'normal', contrast: 'normal' };
  const listeners = new Set();
  const prefsListeners = new Set();
  const autoSaveListeners = new Set();
  let storageListenerBound = false;
  let autoSaveHandle = null;
  let autoSaveWriteChain = Promise.resolve();
  let autoSaveInfo = {
    supported: false,
    status: 'unsupported',
    fileName: null,
    lastSavedAt: null,
    error: null
  };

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

  function normalizeGameId(gameId) {
    return String(gameId == null ? '' : gameId).trim();
  }

  function sanitizeFavorites(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    raw.forEach((item) => {
      const gid = normalizeGameId(item);
      if (!gid || seen.has(gid) || out.length >= 200) return;
      seen.add(gid);
      out.push(gid);
    });
    return out;
  }

  function sanitizeRecentGames(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    raw.forEach((item) => {
      const gid = normalizeGameId(item);
      if (!gid || seen.has(gid) || out.length >= MAX_RECENT_GAMES) return;
      seen.add(gid);
      out.push(gid);
    });
    return out;
  }

  function deriveRecentGamesFromStats(gamesMap) {
    if (!gamesMap || typeof gamesMap !== 'object') return [];
    return Object.keys(gamesMap)
      .filter((gid) => gamesMap[gid] && (gamesMap[gid].gamesPlayed || 0) > 0)
      .sort((a, b) => {
        const aAt = gamesMap[a].lastPlayedAt || '';
        const bAt = gamesMap[b].lastPlayedAt || '';
        if (bAt > aAt) return 1;
        if (bAt < aAt) return -1;
        return a.localeCompare(b);
      })
      .slice(0, MAX_RECENT_GAMES);
  }

  function prependRecentGame(list, gameId) {
    const gid = normalizeGameId(gameId);
    if (!gid) return sanitizeRecentGames(list);
    return sanitizeRecentGames([gid].concat(Array.isArray(list) ? list : []));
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

      const recentGames = Array.isArray(p.recentGames)
        ? sanitizeRecentGames(p.recentGames)
        : deriveRecentGamesFromStats(games);

      players.push({
        id,
        name: name.slice(0, MAX_NAME_LENGTH),
        createdAt: typeof p.createdAt === 'string' && p.createdAt ? p.createdAt : new Date().toISOString(),
        games,
        favorites: sanitizeFavorites(p.favorites),
        recentGames
      });
    });

    const activeId = typeof parsed.activePlayerId === 'string' && players.some((p) => p.id === parsed.activePlayerId)
      ? parsed.activePlayerId
      : null;

    return {
      version: 1,
      activePlayerId: activeId,
      players,
      guestFavorites: sanitizeFavorites(parsed.guestFavorites),
      guestRecentGames: sanitizeRecentGames(parsed.guestRecentGames)
    };
  }

  function loadState() {
    const raw = readRaw();
    if (!raw) {
      return { version: 1, activePlayerId: null, players: [], guestFavorites: [], guestRecentGames: [] };
    }
    try {
      return normalizeState(JSON.parse(raw));
    } catch (e) {
      return { version: 1, activePlayerId: null, players: [], guestFavorites: [], guestRecentGames: [] };
    }
  }

  function saveState(state, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const normalized = normalizeState(state);
    writeRaw(JSON.stringify(normalized));
    notifyListeners(normalized);
    if (!opts.skipAutoSave) {
      scheduleAutoSaveWrite(normalized);
    }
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
      games: {},
      favorites: [],
      recentGames: []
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

  function getFavorites(playerId) {
    const state = loadState();
    if (playerId) {
      const target = state.players.find((p) => p.id === playerId);
      return target ? clone(target.favorites || []) : [];
    }
    if (state.activePlayerId) {
      const active = state.players.find((p) => p.id === state.activePlayerId);
      if (active) return clone(active.favorites || []);
    }
    return clone(state.guestFavorites || []);
  }

  function isFavorite(gameId, playerId) {
    const gid = normalizeGameId(gameId);
    if (!gid) return false;
    return getFavorites(playerId).includes(gid);
  }

  function setFavorite(gameId, shouldBeFavorite, playerId) {
    const gid = normalizeGameId(gameId);
    if (!gid) {
      return { ok: false, error: 'מזהה משחק חסר.' };
    }
    const state = loadState();
    let targetList = null;
    let targetPlayer = null;
    if (playerId) {
      targetPlayer = state.players.find((p) => p.id === playerId) || null;
      if (!targetPlayer) {
        return { ok: false, error: 'השחקן לא נמצא.' };
      }
      targetList = sanitizeFavorites(targetPlayer.favorites);
    } else if (state.activePlayerId) {
      targetPlayer = state.players.find((p) => p.id === state.activePlayerId) || null;
      if (targetPlayer) {
        targetList = sanitizeFavorites(targetPlayer.favorites);
      }
    }
    if (!targetList) {
      targetList = sanitizeFavorites(state.guestFavorites);
    }

    const want = Boolean(shouldBeFavorite);
    const exists = targetList.includes(gid);
    if (want && !exists) {
      targetList.push(gid);
    } else if (!want && exists) {
      targetList = targetList.filter((id) => id !== gid);
    }
    targetList = sanitizeFavorites(targetList);

    if (targetPlayer) {
      targetPlayer.favorites = targetList;
    } else {
      state.guestFavorites = targetList;
    }
    saveState(state);
    return { ok: true, gameId: gid, isFavorite: want, favorites: clone(targetList) };
  }

  function toggleFavorite(gameId, playerId) {
    const gid = normalizeGameId(gameId);
    if (!gid) {
      return { ok: false, error: 'מזהה משחק חסר.' };
    }
    return setFavorite(gid, !isFavorite(gid, playerId), playerId);
  }

  function getRecentGames(playerId) {
    const state = loadState();
    if (playerId) {
      const target = state.players.find((p) => p.id === playerId);
      return target ? clone(target.recentGames || []) : [];
    }
    if (state.activePlayerId) {
      const active = state.players.find((p) => p.id === state.activePlayerId);
      if (active) return clone(active.recentGames || []);
    }
    return clone(state.guestRecentGames || []);
  }

  function recordRecentGame(gameId, playerId) {
    const gid = normalizeGameId(gameId);
    if (!gid) {
      return { ok: false, error: 'מזהה משחק חסר.' };
    }
    const state = loadState();
    let targetPlayer = null;
    if (playerId) {
      targetPlayer = state.players.find((p) => p.id === playerId) || null;
      if (!targetPlayer) {
        return { ok: false, error: 'השחקן לא נמצא.' };
      }
    } else if (state.activePlayerId) {
      targetPlayer = state.players.find((p) => p.id === state.activePlayerId) || null;
    }

    let nextList;
    if (targetPlayer) {
      nextList = prependRecentGame(targetPlayer.recentGames, gid);
      targetPlayer.recentGames = nextList;
    } else {
      nextList = prependRecentGame(state.guestRecentGames, gid);
      state.guestRecentGames = nextList;
    }
    saveState(state);
    return { ok: true, gameId: gid, recentGames: clone(nextList) };
  }

  function clearRecentGames(playerId) {
    const state = loadState();
    if (playerId) {
      const target = state.players.find((p) => p.id === playerId) || null;
      if (!target) {
        return { ok: false, error: 'השחקן לא נמצא.' };
      }
      target.recentGames = [];
    } else if (state.activePlayerId) {
      const active = state.players.find((p) => p.id === state.activePlayerId) || null;
      if (active) {
        active.recentGames = [];
      } else {
        state.guestRecentGames = [];
      }
    } else {
      state.guestRecentGames = [];
    }
    saveState(state);
    return { ok: true, recentGames: [] };
  }

  function getLevelSuggestion(gameId, options) {
    const gid = normalizeGameId(gameId);
    if (!gid) return null;
    const opts = options && typeof options === 'object' ? options : {};
    const stats = getGameStats(gid, opts.playerId);
    if (!stats || (stats.gamesPlayed || 0) <= 0) return null;

    const history = Array.isArray(stats.history) ? stats.history : [];
    if (history.length === 0) return null;

    const minLevel = Math.max(1, Math.round(Number(opts.minLevel) || 1));
    const maxLevel = Math.max(minLevel, Math.round(Number(opts.maxLevel) || 10));
    const clampLvl = (val) => Math.max(minLevel, Math.min(maxLevel, Math.round(Number(val) || minLevel)));

    const lastLevel = clampLvl(history[0].level || stats.lastLevel || minLevel);
    const recentAtLevel = [];
    for (let i = 0; i < history.length && recentAtLevel.length < 3; i += 1) {
      if (clampLvl(history[i].level) !== lastLevel) break;
      recentAtLevel.push(history[i]);
    }
    if (recentAtLevel.length === 0) return null;

    const sampleCount = recentAtLevel.length;
    const latestAccuracy = Math.max(0, Math.min(100, Math.round(Number(recentAtLevel[0].accuracy) || 0)));
    const avgAccuracy = Math.round(
      recentAtLevel.reduce((sum, r) => sum + Math.max(0, Math.min(100, Number(r.accuracy) || 0)), 0) / sampleCount
    );

    let direction = 'stay';
    let suggestedLevel = lastLevel;
    let title = '';
    let badge = '';
    let shortLabel = '';
    let reason = '';
    let ctaLabel = '';

    if (lastLevel < maxLevel && (avgAccuracy >= 85 || (sampleCount >= 2 && avgAccuracy >= 80))) {
      direction = 'up';
      suggestedLevel = Math.min(maxLevel, lastLevel + 1);
      title = 'מוכנים לאתגר עדין חדש?';
      badge = 'מומלץ: רמה ' + suggestedLevel + ' ↑';
      shortLabel = 'רמה ' + suggestedLevel + ' ↑';
      reason = sampleCount === 1
        ? 'באימון האחרון ברמה ' + lastLevel + ' השגתם ' + latestAccuracy + '% דיוק — אפשר לנסות את רמה ' + suggestedLevel + ' בנחת.'
        : 'ב-' + sampleCount + ' האימונים האחרונים ברמה ' + lastLevel + ' שמרתם על ממוצע של ' + avgAccuracy + '% דיוק — נראה שאתם מוכנים לרמה ' + suggestedLevel + '!';
      ctaLabel = 'בחר רמה ' + suggestedLevel;
    } else if (lastLevel > minLevel && (avgAccuracy < 55 || (sampleCount >= 2 && avgAccuracy < 62))) {
      direction = 'down';
      suggestedLevel = Math.max(minLevel, lastLevel - 1);
      title = 'אולי ננסה קצב מעט רגוע יותר?';
      badge = 'מומלץ: רמה ' + suggestedLevel + ' ↓';
      shortLabel = 'רמה ' + suggestedLevel + ' ↓';
      reason = sampleCount === 1
        ? 'באימון האחרון ברמה ' + lastLevel + ' הדיוק היה ' + latestAccuracy + '%. רמה ' + suggestedLevel + ' תיתן תרגול רגוע ומהנה יותר.'
        : 'ב-' + sampleCount + ' האימונים האחרונים ברמה ' + lastLevel + ' הממוצע היה ' + avgAccuracy + '%. רמה ' + suggestedLevel + ' תיתן תרגול רגוע ומהנה יותר.';
      ctaLabel = 'עבור לרמה ' + suggestedLevel;
    } else if (lastLevel === maxLevel && avgAccuracy >= 85) {
      direction = 'mastered';
      suggestedLevel = maxLevel;
      title = 'כל הכבוד! שליטה מרשימה ברמה הגבוהה ביותר';
      badge = '★ רמה ' + maxLevel + ' (שליטה מלאה)';
      shortLabel = '★ רמה ' + maxLevel;
      reason = 'הגעתם לממוצע של ' + avgAccuracy + '% דיוק ברמה ' + maxLevel + ' — המשיכו לתרגל בקצב שנוח לכם.';
      ctaLabel = 'בחר רמה ' + maxLevel;
    } else {
      direction = 'stay';
      suggestedLevel = lastLevel;
      title = 'רמה ' + lastLevel + ' מתאימה לקצב שלכם';
      badge = 'מומלץ: רמה ' + lastLevel;
      shortLabel = 'רמה ' + lastLevel;
      reason = sampleCount === 1
        ? 'באימון האחרון ברמה ' + lastLevel + ' השגתם ' + latestAccuracy + '% דיוק — זו רמה נעימה ומדויקת להמשך.'
        : 'ב-' + sampleCount + ' האימונים האחרונים ברמה ' + lastLevel + ' השגתם ממוצע של ' + avgAccuracy + '% דיוק — זו רמה נעימה ומדויקת להמשך.';
      ctaLabel = 'המשך מרמה ' + lastLevel;
    }

    return {
      gameId: gid,
      direction,
      lastLevel,
      suggestedLevel,
      avgAccuracy,
      latestAccuracy,
      sampleCount,
      title,
      badge,
      shortLabel,
      reason,
      ctaLabel
    };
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
    player.recentGames = prependRecentGame(player.recentGames, gameId);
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
   * JSON BACKUP, RESTORE & FILE SYSTEM ACCESS AUTO-SAVE
   * ========================================================================= */

  function isAutoSaveSupported() {
    return Boolean(
      global &&
      typeof global.showSaveFilePicker === 'function' &&
      typeof global.indexedDB !== 'undefined'
    );
  }

  function buildBackupPayload(stateOverride) {
    return {
      app: 'active-thinking-game',
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      state: clone(stateOverride || loadState()),
      prefs: getDisplayPrefs()
    };
  }

  function exportBackupJson() {
    return JSON.stringify(buildBackupPayload(), null, 2);
  }

  function formatDateStamp(d) {
    const dt = d instanceof Date ? d : new Date();
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return yyyy + '-' + mm + '-' + dd;
  }

  function downloadBackupFile(customFileName) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined' || !global.URL || typeof global.URL.createObjectURL !== 'function') {
      return { ok: false, error: 'הדפדפן אינו תומך בהורדת קובץ ישירה.' };
    }
    const state = loadState();
    const fileName = (typeof customFileName === 'string' && customFileName.trim())
      ? customFileName.trim()
      : ('active-thinking-scores-' + formatDateStamp(new Date()) + '.json');
    const json = JSON.stringify(buildBackupPayload(state), null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = global.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => {
      try { global.URL.revokeObjectURL(url); } catch (e) {}
    }, 1000);
    return { ok: true, fileName, playersCount: state.players.length };
  }

  function mergeGameStats(curRaw, incRaw, gameId) {
    const cur = sanitizeGameStats(curRaw, gameId);
    const inc = sanitizeGameStats(incRaw, gameId);

    const seen = new Set();
    const mergedHistory = [];
    cur.history.concat(inc.history).forEach((rec) => {
      const clean = sanitizeRecord(rec, gameId);
      if (!clean) return;
      const key = [clean.date, clean.score, clean.level, clean.accuracy, clean.avgReactionMs].join('|');
      if (seen.has(key)) return;
      seen.add(key);
      mergedHistory.push(clean);
    });

    mergedHistory.sort((a, b) => (b.date > a.date ? 1 : (b.date < a.date ? -1 : 0)));
    const trimmedHistory = mergedHistory.slice(0, MAX_HISTORY_PER_GAME);

    const exactFromHistory =
      cur.gamesPlayed === cur.history.length &&
      inc.gamesPlayed === inc.history.length &&
      mergedHistory.length <= MAX_HISTORY_PER_GAME;

    const gamesPlayed = exactFromHistory
      ? trimmedHistory.length
      : Math.max(trimmedHistory.length, cur.gamesPlayed, inc.gamesPlayed);

    const historySum = trimmedHistory.reduce((sum, r) => sum + r.score, 0);
    const totalScore = exactFromHistory
      ? historySum
      : Math.max(historySum, cur.totalScore, inc.totalScore);

    const bestFromHist = trimmedHistory.reduce((max, r) => Math.max(max, r.score), 0);
    const bestScore = Math.max(bestFromHist, cur.bestScore, inc.bestScore);

    const curLatest = cur.lastPlayedAt || '';
    const incLatest = inc.lastPlayedAt || '';
    const useIncLatest = incLatest > curLatest;

    const lastPlayedAt = trimmedHistory.length > 0
      ? (trimmedHistory[0].date > (useIncLatest ? incLatest : curLatest) ? trimmedHistory[0].date : (useIncLatest ? incLatest : curLatest))
      : (useIncLatest ? inc.lastPlayedAt : cur.lastPlayedAt);

    const lastScore = trimmedHistory.length > 0
      ? trimmedHistory[0].score
      : (useIncLatest ? inc.lastScore : cur.lastScore);

    const lastLevel = trimmedHistory.length > 0
      ? trimmedHistory[0].level
      : (useIncLatest ? inc.lastLevel : cur.lastLevel);

    return {
      bestScore,
      lastScore,
      totalScore,
      gamesPlayed,
      lastLevel,
      lastPlayedAt: lastPlayedAt || null,
      history: trimmedHistory
    };
  }

  function mergeStates(currentRaw, incomingRaw) {
    const current = normalizeState(currentRaw);
    const incoming = normalizeState(incomingRaw);
    const mergedPlayers = clone(current.players);
    const usedIds = new Set(mergedPlayers.map((p) => p.id));
    const incomingIdMap = {};
    let addedPlayers = 0;
    let updatedPlayers = 0;

    incoming.players.forEach((incP) => {
      const match = mergedPlayers.find(
        (p) => p.id === incP.id || p.name.toLowerCase() === incP.name.toLowerCase()
      );
      if (!match) {
        const copy = clone(incP);
        if (usedIds.has(copy.id)) {
          copy.id = createId();
        }
        usedIds.add(copy.id);
        incomingIdMap[incP.id] = copy.id;
        mergedPlayers.push(copy);
        addedPlayers += 1;
      } else {
        incomingIdMap[incP.id] = match.id;
        if (!match.games || typeof match.games !== 'object') {
          match.games = {};
        }
        let changed = false;
        Object.keys(incP.games || {}).forEach((gid) => {
          if (!match.games[gid]) {
            match.games[gid] = sanitizeGameStats(incP.games[gid], gid);
          } else {
            match.games[gid] = mergeGameStats(match.games[gid], incP.games[gid], gid);
          }
          changed = true;
        });
        const mergedFavs = sanitizeFavorites((match.favorites || []).concat(incP.favorites || []));
        if (mergedFavs.length !== (match.favorites || []).length) {
          match.favorites = mergedFavs;
          changed = true;
        }
        const mergedRecent = sanitizeRecentGames((match.recentGames || []).concat(incP.recentGames || []));
        if (JSON.stringify(mergedRecent) !== JSON.stringify(match.recentGames || [])) {
          match.recentGames = mergedRecent;
          changed = true;
        }
        if (changed) updatedPlayers += 1;
      }
    });

    const mergedGuestFavorites = sanitizeFavorites(
      (current.guestFavorites || []).concat(incoming.guestFavorites || [])
    );
    const mergedGuestRecentGames = sanitizeRecentGames(
      (current.guestRecentGames || []).concat(incoming.guestRecentGames || [])
    );

    let activePlayerId = current.activePlayerId;
    if (!activePlayerId || !mergedPlayers.some((p) => p.id === activePlayerId)) {
      const mappedIncomingActive = incoming.activePlayerId ? incomingIdMap[incoming.activePlayerId] : null;
      if (mappedIncomingActive && mergedPlayers.some((p) => p.id === mappedIncomingActive)) {
        activePlayerId = mappedIncomingActive;
      } else {
        activePlayerId = mergedPlayers.length > 0 ? mergedPlayers[0].id : null;
      }
    }

    return {
      state: normalizeState({
        version: 1,
        activePlayerId,
        players: mergedPlayers,
        guestFavorites: mergedGuestFavorites,
        guestRecentGames: mergedGuestRecentGames
      }),
      addedPlayers,
      updatedPlayers
    };
  }

  function parseBackupPayload(rawInput) {
    let parsed = rawInput;
    if (typeof rawInput === 'string') {
      const trimmed = rawInput.trim();
      if (!trimmed) {
        return { ok: false, error: 'הקובץ שנבחר ריק.' };
      }
      try {
        parsed = JSON.parse(trimmed);
      } catch (e) {
        return { ok: false, error: 'הקובץ אינו בפורמט JSON תקין.' };
      }
    }
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'הקובץ שנבחר אינו קובץ גיבוי תקין.' };
    }

    if (parsed.state && typeof parsed.state === 'object' && Array.isArray(parsed.state.players)) {
      return {
        ok: true,
        state: normalizeState(parsed.state),
        prefs: parsed.prefs && typeof parsed.prefs === 'object' ? sanitizePrefs(parsed.prefs) : null
      };
    }

    if (Array.isArray(parsed.players)) {
      return {
        ok: true,
        state: normalizeState(parsed),
        prefs: null
      };
    }

    return { ok: false, error: 'הקובץ אינו מכיל נתוני שחקנים וציונים של "חשיבה אקטיבית".' };
  }

  function importBackupData(rawInput, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const mode = opts.mode === 'replace' ? 'replace' : 'merge';
    const parsed = parseBackupPayload(rawInput);
    if (!parsed.ok) return parsed;

    let nextState;
    let addedPlayers = 0;
    let updatedPlayers = 0;

    if (mode === 'replace') {
      nextState = parsed.state;
      addedPlayers = nextState.players.length;
    } else {
      const merged = mergeStates(loadState(), parsed.state);
      nextState = merged.state;
      addedPlayers = merged.addedPlayers;
      updatedPlayers = merged.updatedPlayers;
    }

    if (parsed.prefs && opts.importPrefs !== false) {
      setDisplayPrefs(parsed.prefs);
    }

    const saved = saveState(nextState, { skipAutoSave: Boolean(opts.skipAutoSave) });
    return {
      ok: true,
      mode,
      playersCount: saved.players.length,
      addedPlayers,
      updatedPlayers,
      state: clone(saved)
    };
  }

  function readFileAsText(file) {
    if (!file) return Promise.reject(new Error('לא נבחר קובץ.'));
    if (typeof file.text === 'function') {
      return file.text();
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('שגיאה בקריאת הקובץ.'));
      reader.readAsText(file, 'utf-8');
    });
  }

  async function importBackupFile(file, options) {
    if (!file) {
      return { ok: false, error: 'לא נבחר קובץ לטעינה.' };
    }
    try {
      const text = await readFileAsText(file);
      return importBackupData(text, options);
    } catch (e) {
      return { ok: false, error: 'לא ניתן היה לקרוא את הקובץ שנבחר.' };
    }
  }

  function openFsDb() {
    return new Promise((resolve, reject) => {
      if (!isAutoSaveSupported()) {
        reject(new Error('unsupported'));
        return;
      }
      try {
        const req = global.indexedDB.open(FS_DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(FS_STORE_NAME)) {
            db.createObjectStore(FS_STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('idb_open_failed'));
      } catch (err) {
        reject(err);
      }
    });
  }

  async function idbGetHandle() {
    try {
      const db = await openFsDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(FS_STORE_NAME, 'readonly');
        const store = tx.objectStore(FS_STORE_NAME);
        const req = store.get(FS_HANDLE_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (e) {
      return null;
    }
  }

  async function idbSetHandle(handle) {
    try {
      const db = await openFsDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(FS_STORE_NAME, 'readwrite');
        tx.objectStore(FS_STORE_NAME).put(handle, FS_HANDLE_KEY);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  async function idbDeleteHandle() {
    try {
      const db = await openFsDb();
      await new Promise((resolve) => {
        const tx = db.transaction(FS_STORE_NAME, 'readwrite');
        tx.objectStore(FS_STORE_NAME).delete(FS_HANDLE_KEY);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (e) {
      // Ignore IndexedDB cleanup errors
    }
  }

  function getAutoSaveStatus() {
    return clone(autoSaveInfo);
  }

  function notifyAutoSaveListeners() {
    const snap = getAutoSaveStatus();
    autoSaveListeners.forEach((fn) => {
      try { fn(snap); } catch (e) {}
    });
  }

  function setAutoSaveInfo(partial) {
    autoSaveInfo = Object.assign({}, autoSaveInfo, partial, {
      supported: isAutoSaveSupported()
    });
    notifyAutoSaveListeners();
    return getAutoSaveStatus();
  }

  function subscribeAutoSave(fn) {
    if (typeof fn !== 'function') return function () {};
    autoSaveListeners.add(fn);
    return function () {
      autoSaveListeners.delete(fn);
    };
  }

  function writeSnapshotToHandle(handle, stateSnapshot) {
    if (!handle) return Promise.resolve({ ok: false, reason: 'no_handle' });
    const payloadStr = JSON.stringify(buildBackupPayload(stateSnapshot || loadState()), null, 2);

    autoSaveWriteChain = autoSaveWriteChain.catch(() => {}).then(async () => {
      try {
        if (typeof handle.queryPermission === 'function') {
          const perm = await handle.queryPermission({ mode: 'readwrite' });
          if (perm !== 'granted') {
            setAutoSaveInfo({
              status: 'needs_permission',
              fileName: handle.name || autoSaveInfo.fileName,
              error: null
            });
            return { ok: false, reason: 'needs_permission' };
          }
        }
        const writable = await handle.createWritable();
        await writable.write(payloadStr);
        await writable.close();
        setAutoSaveInfo({
          status: 'connected',
          fileName: handle.name || 'active-thinking-scores.json',
          lastSavedAt: new Date().toISOString(),
          error: null
        });
        return { ok: true, fileName: handle.name };
      } catch (err) {
        setAutoSaveInfo({
          status: 'error',
          fileName: handle.name || autoSaveInfo.fileName,
          error: 'שמירה אוטומטית לקובץ נכשלה. ניתן לחבר את הקובץ מחדש.'
        });
        return { ok: false, reason: 'write_error', error: err };
      }
    });

    return autoSaveWriteChain;
  }

  function scheduleAutoSaveWrite(stateSnapshot) {
    if (!autoSaveHandle || !isAutoSaveSupported()) return;
    writeSnapshotToHandle(autoSaveHandle, stateSnapshot);
  }

  async function syncFromHandleAndSave(handle) {
    try {
      if (typeof handle.getFile === 'function') {
        const file = await handle.getFile();
        if (file && file.size > 0) {
          const text = await readFileAsText(file);
          const parsed = parseBackupPayload(text);
          if (parsed.ok) {
            importBackupData(parsed.state, { mode: 'merge', skipAutoSave: true, importPrefs: false });
          }
        }
      }
    } catch (e) {
      // Ignore initial read issues on newly created files
    }
    return writeSnapshotToHandle(handle, loadState());
  }

  async function initAutoSave() {
    const supported = isAutoSaveSupported();
    if (!supported) {
      setAutoSaveInfo({ supported: false, status: 'unsupported', fileName: null, error: null });
      return;
    }
    setAutoSaveInfo({ supported: true, status: 'disconnected', fileName: null, error: null });
    const storedHandle = await idbGetHandle();
    if (!storedHandle) return;

    autoSaveHandle = storedHandle;
    try {
      const perm = typeof storedHandle.queryPermission === 'function'
        ? await storedHandle.queryPermission({ mode: 'readwrite' })
        : 'granted';
      if (perm === 'granted') {
        setAutoSaveInfo({ status: 'connected', fileName: storedHandle.name || 'scores.json', error: null });
        await syncFromHandleAndSave(storedHandle);
      } else {
        setAutoSaveInfo({ status: 'needs_permission', fileName: storedHandle.name || 'scores.json', error: null });
      }
    } catch (e) {
      setAutoSaveInfo({ status: 'needs_permission', fileName: storedHandle.name || 'scores.json', error: null });
    }
  }

  async function connectAutoSaveFile() {
    if (!isAutoSaveSupported()) {
      return { ok: false, error: 'הדפדפן אינו תומך בשמירה אוטומטית ישירה לקובץ. השתמשו בכפתור "שמירת גיבוי לקובץ".' };
    }
    try {
      const handle = await global.showSaveFilePicker({
        suggestedName: 'active-thinking-scores.json',
        types: [
          {
            description: 'קובץ גיבוי ציונים (JSON)',
            accept: { 'application/json': ['.json'] }
          }
        ]
      });
      autoSaveHandle = handle;
      await idbSetHandle(handle);
      const writeRes = await writeSnapshotToHandle(handle, loadState());
      if (!writeRes.ok) {
        return { ok: false, error: 'לא ניתן היה לכתוב לקובץ שנבחר.' };
      }
      return { ok: true, fileName: handle.name };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { ok: false, cancelled: true };
      }
      return { ok: false, error: 'לא ניתן היה להפעיל שמירה אוטומטית לקובץ.' };
    }
  }

  async function reconnectAutoSaveFile() {
    if (!isAutoSaveSupported()) {
      return { ok: false, error: 'הדפדפן אינו תומך בשמירה אוטומטית לקובץ.' };
    }
    if (!autoSaveHandle) {
      autoSaveHandle = await idbGetHandle();
    }
    if (!autoSaveHandle) {
      return connectAutoSaveFile();
    }
    try {
      if (typeof autoSaveHandle.requestPermission === 'function') {
        const perm = await autoSaveHandle.requestPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
          setAutoSaveInfo({
            status: 'needs_permission',
            fileName: autoSaveHandle.name || autoSaveInfo.fileName,
            error: 'ההרשאה לשמירה לקובץ לא אושרה.'
          });
          return { ok: false, error: 'ההרשאה לשמירה לקובץ לא אושרה.' };
        }
      }
      const res = await syncFromHandleAndSave(autoSaveHandle);
      return res.ok
        ? { ok: true, fileName: autoSaveHandle.name }
        : { ok: false, error: 'שמירה לקובץ נכשלה.' };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { ok: false, cancelled: true };
      }
      return { ok: false, error: 'לא ניתן היה לחבר מחדש את קובץ הגיבוי.' };
    }
  }

  async function disconnectAutoSaveFile() {
    autoSaveHandle = null;
    await idbDeleteHandle();
    setAutoSaveInfo({
      status: isAutoSaveSupported() ? 'disconnected' : 'unsupported',
      fileName: null,
      lastSavedAt: null,
      error: null
    });
    return { ok: true };
  }

  if (typeof document !== 'undefined') {
    initAutoSave();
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
        max-width: 100%;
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
      .at-fav-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        white-space: nowrap;
      }
      .at-fav-btn.active {
        background: var(--warn-soft, #fef0d6);
        border-color: #d97706;
        color: var(--warn, #9a4d06);
      }
      .at-level-suggestion {
        display: none;
        margin: 0 0 16px;
        padding: 16px 20px;
        border-radius: 16px;
        border: 2px solid #9ec0d6;
        border-right-width: 6px;
        background: var(--primary-soft, #e3eff6);
        color: var(--ink, #1f1a14);
        gap: 14px;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
      }
      .at-level-suggestion.active {
        display: flex;
      }
      .at-level-suggestion.dir-up,
      .at-level-suggestion.dir-mastered {
        background: var(--success-soft, #e0f2eb);
        border-color: var(--success, #1b6b52);
      }
      .at-level-suggestion.dir-down {
        background: var(--warn-soft, #fef0d6);
        border-color: #d97706;
      }
      .at-level-suggestion-body {
        display: flex;
        flex-direction: column;
        gap: 4px;
        flex: 1 1 260px;
        min-width: 0;
      }
      .at-level-suggestion-title {
        font-size: 1em;
        font-weight: 800;
        color: var(--ink, #1f1a14);
      }
      .at-level-suggestion-reason {
        font-size: 0.9em;
        font-weight: 600;
        color: var(--ink-muted, #4a4035);
        line-height: 1.5;
      }
      .at-level-suggestion-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
      }
      .at-level-selected-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 8px 14px;
        border-radius: 999px;
        background: var(--surface, #ffffff);
        border: 2px solid var(--success, #1b6b52);
        color: var(--success, #1b6b52);
        font-size: 0.88em;
        font-weight: 800;
      }
      .at-results-level-advice {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding-top: 10px;
        border-top: 1.5px solid rgba(31, 26, 20, 0.16);
        font-size: 0.92em;
        font-weight: 700;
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
        <button id="atPlayerMobileToggle" type="button" class="at-player-mobile-toggle" aria-expanded="true" aria-controls="atPlayerBody">
          <span id="atPlayerMobileSummary">👤 אורח • הגדרות שחקן ותצוגה</span>
          <span id="atPlayerMobileArrow" aria-hidden="true">▴</span>
        </button>
        <div id="atPlayerBody" class="at-player-body">
          <div class="at-player-controls">
            <label for="atPlayerSelect" class="at-player-label">מי משחק כעת?</label>
            <select id="atPlayerSelect" class="at-player-select"></select>
            <button id="atToggleAddBtn" type="button" class="at-player-btn">+ הוספת שחקן</button>
            <button id="atFavoriteToggleBtn" type="button" class="at-player-btn at-fav-btn" aria-pressed="false">☆ הוסף למועדפים</button>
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
        </div>
      `;
      headerBar.insertAdjacentElement('afterend', playerBar);
      bindComfortControls(playerBar);
    }

    const screenInstructions = document.getElementById('screen-instructions');
    const levelSelectEl = document.getElementById('levelSelect');
    const setupControlsEl = screenInstructions ? screenInstructions.querySelector('.setup-controls') : null;
    let levelSuggestionCard = document.getElementById('atLevelSuggestionCard');
    if (screenInstructions && setupControlsEl && !levelSuggestionCard) {
      levelSuggestionCard = document.createElement('div');
      levelSuggestionCard.id = 'atLevelSuggestionCard';
      levelSuggestionCard.className = 'at-level-suggestion';
      levelSuggestionCard.setAttribute('role', 'status');
      levelSuggestionCard.setAttribute('aria-live', 'polite');
      setupControlsEl.insertAdjacentElement('beforebegin', levelSuggestionCard);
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
    const elFavToggle = document.getElementById('atFavoriteToggleBtn');
    const elAddForm = document.getElementById('atAddPlayerForm');
    const elNewInput = document.getElementById('atNewPlayerInput');
    const elCancelAdd = document.getElementById('atCancelAddBtn');
    const elFormMsg = document.getElementById('atPlayerFormMsg');
    const elMobileToggle = document.getElementById('atPlayerMobileToggle');
    const elMobileSummary = document.getElementById('atPlayerMobileSummary');
    const elMobileArrow = document.getElementById('atPlayerMobileArrow');

    function setPlayerBarCollapsed(collapsed) {
      playerBar.classList.toggle('at-collapsed', collapsed);
      if (elMobileToggle) {
        elMobileToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      }
      if (elMobileArrow) {
        elMobileArrow.textContent = collapsed ? '▾' : '▴';
      }
    }

    if (elMobileToggle) {
      elMobileToggle.addEventListener('click', () => {
        setPlayerBarCollapsed(!playerBar.classList.contains('at-collapsed'));
      });
    }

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

    function getLevelBounds() {
      if (!levelSelectEl || !levelSelectEl.options || levelSelectEl.options.length === 0) {
        return { minLevel: 1, maxLevel: 10 };
      }
      let minLvl = Infinity;
      let maxLvl = -Infinity;
      for (let i = 0; i < levelSelectEl.options.length; i += 1) {
        const val = Number(levelSelectEl.options[i].value);
        if (Number.isFinite(val) && val > 0) {
          if (val < minLvl) minLvl = val;
          if (val > maxLvl) maxLvl = val;
        }
      }
      if (!Number.isFinite(minLvl) || !Number.isFinite(maxLvl)) {
        return { minLevel: 1, maxLevel: 10 };
      }
      return { minLevel: minLvl, maxLevel: maxLvl };
    }

    function applySuggestedLevel(targetLevel) {
      if (!levelSelectEl) return false;
      const targetStr = String(targetLevel);
      const hasOption = Array.from(levelSelectEl.options || []).some((opt) => opt.value === targetStr);
      if (!hasOption) return false;
      levelSelectEl.value = targetStr;
      try {
        levelSelectEl.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (e) {
        // Ignore older event fallback issues
      }
      renderLevelSuggestion();
      return true;
    }

    function renderFavoriteToggle() {
      if (!elFavToggle) return;
      const fav = isFavorite(gameId);
      elFavToggle.classList.toggle('active', fav);
      elFavToggle.setAttribute('aria-pressed', fav ? 'true' : 'false');
      elFavToggle.textContent = fav ? '★ במועדפים' : '☆ הוסף למועדפים';
      elFavToggle.setAttribute('title', fav ? 'הסר משחק זה מרשימת המועדפים' : 'שמור משחק זה ברשימת המועדפים לגישה מהירה');
    }

    function renderLevelSuggestion() {
      if (!levelSuggestionCard) return;
      const suggestion = getLevelSuggestion(gameId, getLevelBounds());
      if (!suggestion) {
        levelSuggestionCard.className = 'at-level-suggestion';
        levelSuggestionCard.innerHTML = '';
        return;
      }

      const icon = suggestion.direction === 'up'
        ? '🌱'
        : suggestion.direction === 'down'
          ? '🌿'
          : suggestion.direction === 'mastered'
            ? '★'
            : '✓';

      const currentVal = levelSelectEl ? Number(levelSelectEl.value) : null;
      const alreadySelected = currentVal === suggestion.suggestedLevel;

      const actionHtml = alreadySelected
        ? '<span class="at-level-selected-pill">✓ רמה ' + suggestion.suggestedLevel + ' נבחרה כעת</span>'
        : '<button id="atApplySuggestedLevelBtn" type="button" class="at-player-btn primary">' + escapeHtml(suggestion.ctaLabel) + '</button>';

      levelSuggestionCard.className = 'at-level-suggestion active dir-' + suggestion.direction;
      levelSuggestionCard.innerHTML =
        '<div class="at-level-suggestion-body">' +
          '<div class="at-level-suggestion-title">' + icon + ' ' + escapeHtml(suggestion.title) + '</div>' +
          '<div class="at-level-suggestion-reason">' + escapeHtml(suggestion.reason) + '</div>' +
        '</div>' +
        '<div class="at-level-suggestion-actions">' + actionHtml + '</div>';

      const applyBtn = document.getElementById('atApplySuggestedLevelBtn');
      if (applyBtn) {
        applyBtn.addEventListener('click', () => {
          applySuggestedLevel(suggestion.suggestedLevel);
        });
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
      renderFavoriteToggle();

      if (active) {
        const gs = active.games && active.games[gameId] ? active.games[gameId] : null;
        const best = gs ? gs.bestScore : 0;
        const total = gs ? gs.totalScore : 0;
        const count = gs ? gs.gamesPlayed : 0;
        if (elMobileSummary) {
          elMobileSummary.textContent = '👤 ' + active.name + (best > 0 ? ' • ★ ' + best : '') + ' • תצוגה';
        }
        const autoChip = autoSaveInfo.status === 'connected'
          ? '<span class="at-player-chip best" title="שמירה אוטומטית לקובץ פעילה">💾 גיבוי אוטומטי פעיל</span>'
          : (autoSaveInfo.status === 'needs_permission'
              ? '<button type="button" class="at-player-btn js-at-reconnect-autosave" style="min-height:42px;padding:4px 12px;font-size:17px;">🔓 אשר גיבוי אוטומטי לקובץ</button>'
              : '');
        elStats.innerHTML =
          '<span class="at-player-chip best">★ שיא אישי: ' + best + '</span>' +
          '<span class="at-player-chip">סה״כ נקודות: ' + total + '</span>' +
          '<span class="at-player-chip">משחקים: ' + count + '</span>' +
          autoChip;
        const reconBtn = elStats.querySelector('.js-at-reconnect-autosave');
        if (reconBtn) {
          reconBtn.addEventListener('click', () => {
            reconnectAutoSaveFile();
          });
        }
      } else {
        if (elMobileSummary) {
          elMobileSummary.textContent = '👤 אורח • שחקן ותצוגה';
        }
        elStats.innerHTML = '<span class="at-player-chip">מצב אורח — אפשר לשחק חופשי, או לבחור שם לשמירת שיאים</span>';
      }
    }

    let lastSaveResult = null;

    function renderSavedBanner(saveRes) {
      lastSaveResult = saveRes || lastSaveResult;
      if (!resultsBanner || !lastSaveResult) return;
      const curRes = lastSaveResult;
      resultsBanner.className = 'at-results-save-banner active ' + (curRes.isNewBest ? 'new-best' : 'saved');
      const prevNote = curRes.isNewBest && curRes.prevBest > 0
        ? ' (שיפור מהשיא הקודם: ' + curRes.prevBest + ')'
        : '';
      const msg = curRes.isNewBest
        ? '★ כל הכבוד! שיא אישי חדש ל' + escapeHtml(curRes.player.name) + ': ' + curRes.record.score + ' נקודות' + prevNote + '.'
        : '✓ הציון (' + curRes.record.score + ' נק׳) נשמר עבור ' + escapeHtml(curRes.player.name) + ' • השיא האישי במשחק זה: ' + curRes.stats.bestScore + ' נק׳.';
      let autoSaveHtml = '';
      if (autoSaveInfo.status === 'connected' && autoSaveInfo.fileName) {
        autoSaveHtml = '<div style="font-size:18px;font-weight:700;">💾 נשמר אוטומטית גם לקובץ הגיבוי: ' + escapeHtml(autoSaveInfo.fileName) + '</div>';
      } else if (autoSaveInfo.status === 'needs_permission' && autoSaveInfo.fileName) {
        autoSaveHtml =
          '<div class="at-results-save-row" style="font-size:18px;">' +
            '<span>קובץ הגיבוי המשוייך (' + escapeHtml(autoSaveInfo.fileName) + ') ממתין לאישור שמירה בדפדפן:</span>' +
            '<button type="button" class="at-player-btn primary js-banner-reconnect-autosave">🔓 אשר שמירה לקובץ</button>' +
          '</div>';
      }
      const suggestion = getLevelSuggestion(gameId, getLevelBounds());
      let levelAdviceHtml = '';
      if (suggestion) {
        const curSelected = levelSelectEl ? Number(levelSelectEl.value) : null;
        const applyBtnHtml = levelSelectEl && curSelected !== suggestion.suggestedLevel
          ? '<button type="button" class="at-player-btn primary js-banner-apply-level">' + escapeHtml(suggestion.ctaLabel) + ' לפעם הבאה</button>'
          : '<span class="at-level-selected-pill">✓ רמה ' + suggestion.suggestedLevel + ' מוכנה לפעם הבאה</span>';
        levelAdviceHtml =
          '<div class="at-results-level-advice">' +
            '<span>💡 המלצה עדינה להמשך: ' + escapeHtml(suggestion.reason) + '</span>' +
            applyBtnHtml +
          '</div>';
      }
      resultsBanner.innerHTML = '<div>' + msg + '</div>' + autoSaveHtml + levelAdviceHtml;
      const bannerReconBtn = resultsBanner.querySelector('.js-banner-reconnect-autosave');
      if (bannerReconBtn) {
        bannerReconBtn.addEventListener('click', () => {
          reconnectAutoSaveFile();
        });
      }
      const bannerApplyLevelBtn = resultsBanner.querySelector('.js-banner-apply-level');
      if (bannerApplyLevelBtn && suggestion) {
        bannerApplyLevelBtn.addEventListener('click', () => {
          if (applySuggestedLevel(suggestion.suggestedLevel)) {
            renderSavedBanner(curRes);
          }
        });
      }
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
          renderLevelSuggestion();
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
      renderLevelSuggestion();
    });

    if (elFavToggle) {
      elFavToggle.addEventListener('click', () => {
        toggleFavorite(gameId);
        renderFavoriteToggle();
      });
    }

    if (levelSelectEl) {
      levelSelectEl.addEventListener('change', () => {
        renderLevelSuggestion();
      });
    }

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
      renderLevelSuggestion();
    });

    subscribe(() => {
      syncHistoryFromPlayer();
      renderPlayerBar();
      renderLevelSuggestion();
    });

    subscribeAutoSave(() => {
      renderPlayerBar();
      if (lastSaveResult && resultsBanner && resultsBanner.classList.contains('active')) {
        renderSavedBanner(lastSaveResult);
      }
    });

    // Clear pending guest record, record recent game & optimize mobile layout whenever play screen toggles
    const screenPlay = document.getElementById('screen-play');
    if (screenPlay && typeof MutationObserver === 'function') {
      let wasPlaying = false;
      const syncPlayState = () => {
        const isPlaying = screenPlay.classList.contains('active');
        if (document.body) {
          document.body.classList.toggle('at-playing', isPlaying);
        }
        if (isPlaying && !wasPlaying) {
          recordRecentGame(gameId);
        }
        wasPlaying = isPlaying;
        if (isPlaying) {
          pendingGuestRecord = null;
          lastSaveResult = null;
          if (resultsBanner) {
            resultsBanner.className = 'at-results-save-banner';
            resultsBanner.innerHTML = '';
          }
          if (global.innerWidth <= 768) {
            setPlayerBarCollapsed(true);
            try { global.scrollTo(0, 0); } catch (e) {}
          }
        } else if (global.innerWidth <= 768) {
          setPlayerBarCollapsed(false);
        }
      };
      const obs = new MutationObserver(syncPlayState);
      obs.observe(screenPlay, { attributes: true, attributeFilter: ['class'] });
      syncPlayState();
    }

    // Initial sync
    syncHistoryFromPlayer();
    renderPlayerBar();
    renderLevelSuggestion();

    return {
      onSessionComplete(record) {
        const active = getActivePlayer();
        if (active) {
          pendingGuestRecord = null;
          const res = recordSession(gameId, record, active.id);
          if (res.saved) {
            syncHistoryFromPlayer();
            renderPlayerBar();
            renderLevelSuggestion();
            renderSavedBanner(res);
          }
          return res;
        }
        recordRecentGame(gameId);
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
    MAX_RECENT_GAMES,
    escapeHtml,
    getState,
    getPlayers,
    getActivePlayer,
    setActivePlayer,
    addPlayer,
    renamePlayer,
    deletePlayer,
    getGameStats,
    getFavorites,
    isFavorite,
    setFavorite,
    toggleFavorite,
    getRecentGames,
    recordRecentGame,
    clearRecentGames,
    getLevelSuggestion,
    recordSession,
    getPlayerSummary,
    getLeaderboard,
    subscribe,
    getDisplayPrefs,
    setDisplayPrefs,
    buildComfortStripHtml,
    bindComfortControls,
    exportBackupJson,
    downloadBackupFile,
    importBackupData,
    importBackupFile,
    isAutoSaveSupported,
    getAutoSaveStatus,
    subscribeAutoSave,
    connectAutoSaveFile,
    reconnectAutoSaveFile,
    disconnectAutoSaveFile,
    initGamePage
  };
})(typeof window !== 'undefined' ? window : globalThis);
