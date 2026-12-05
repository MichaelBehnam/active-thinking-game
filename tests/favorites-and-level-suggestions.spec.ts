import { test, expect } from '@playwright/test';
import { assertNoHorizontalOverflow, trackPageErrors } from './helpers/game-shell';

interface LevelSuggestion {
  gameId: string;
  direction: 'up' | 'down' | 'stay' | 'mastered';
  lastLevel: number;
  suggestedLevel: number;
  avgAccuracy: number;
  latestAccuracy: number;
  sampleCount: number;
  title: string;
  badge: string;
  reason: string;
  ctaLabel: string;
}

interface PlayersApi {
  addPlayer: (name: string) => { ok: boolean; player?: { id: string; name: string } };
  setActivePlayer: (id: string | null) => { ok: boolean };
  getFavorites: (playerId?: string) => string[];
  toggleFavorite: (gameId: string, playerId?: string) => { ok: boolean; isFavorite: boolean };
  recordSession: (gameId: string, rec: { level: number; accuracy: number; avgReactionMs: number; score: number }) => { saved: boolean };
  getLevelSuggestion: (gameId: string, opts?: { playerId?: string; minLevel?: number; maxLevel?: number }) => LevelSuggestion | null;
  exportBackupJson: () => string;
  importBackupData: (raw: string, opts?: { mode?: 'merge' | 'replace' }) => { ok: boolean };
}

test.describe('Favorites filter and per-player favorites', () => {
  test('supports starring games as guest and per-player, filtering, search, reload, and game-page sync', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const favFilterBtn = page.locator('.filter-btn[data-filter="favorites"]');
    await expect(favFilterBtn).toBeVisible();
    await expect(page.locator('#favoritesCount')).toHaveText('0');

    // Opening favorites when none starred shows friendly empty state and reset button
    await favFilterBtn.click();
    await expect(favFilterBtn).toHaveClass(/active/);
    await expect(page.locator('#catalogRoot .game-card')).toHaveCount(0);
    await expect(page.locator('#emptyState')).toHaveClass(/active/);
    await expect(page.locator('#emptyState')).toContainText('עדיין לא סימנתם משחקים מועדפים');

    const totalGames = await page.evaluate(() => {
      return ((window as unknown as { ActiveThinkingCatalog?: unknown[] }).ActiveThinkingCatalog || []).length;
    });

    await page.locator('#btnResetToAllGames').click();
    await expect(page.locator('.filter-btn[data-filter="all"]')).toHaveClass(/active/);
    await expect(page.locator('#catalogRoot .game-card')).toHaveCount(totalGames);

    // Star two games as guest
    const memoryFavBtn = page.locator('.fav-toggle-btn[data-favorite-game="memory-game"]');
    const rummikubFavBtn = page.locator('.fav-toggle-btn[data-favorite-game="rummikub"]');
    await memoryFavBtn.click();
    await rummikubFavBtn.click();

    await expect(page.locator('#favoritesCount')).toHaveText('2');
    await expect(memoryFavBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(rummikubFavBtn).toHaveAttribute('aria-pressed', 'true');

    // Filter by favorites
    await favFilterBtn.click();
    const cards = page.locator('#catalogRoot .game-card');
    await expect(cards).toHaveCount(2);
    await expect(cards.filter({ hasText: 'משחק זיכרון' })).toBeVisible();
    await expect(cards.filter({ hasText: 'רמיקוב' })).toBeVisible();

    // Combine favorites filter with search
    await page.locator('#searchInput').fill('רמיקוב');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('רמיקוב');

    await page.locator('#searchInput').fill('');
    await expect(cards).toHaveCount(2);

    // Reload preserves guest favorites
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#favoritesCount')).toHaveText('2');

    // Open collapsible players panel (closed by default) and create a named player -> favorites are isolated per player
    await page.locator('#btnTogglePlayersPanel').click();
    await page.locator('#newPlayerInput').fill('שרה');
    await page.locator('#btnAddPlayer').click();
    await expect(page.locator('#favoritesCount')).toHaveText('0');

    // Star Name Café for Sarah
    const cafeFavBtn = page.locator('.fav-toggle-btn[data-favorite-game="name-cafe"]');
    await cafeFavBtn.click();
    await expect(page.locator('#favoritesCount')).toHaveText('1');
    await expect(page.locator('#activePlayerSummary')).toContainText('מועדפים: 1');

    // Switch back to guest -> guest still has 2 favorites
    await page.locator('#playerSelect').selectOption('');
    await expect(page.locator('#favoritesCount')).toHaveText('2');

    // Switch back to Sarah and verify game-page star button is synced
    const sarahId = await page.evaluate(() => {
      const api = (window as unknown as { ActiveThinkingPlayers: { getPlayers: () => Array<{ id: string; name: string }> } }).ActiveThinkingPlayers;
      return api.getPlayers().find((p) => p.name === 'שרה')?.id || '';
    });
    expect(sarahId).not.toBe('');
    await page.locator('#playerSelect').selectOption(sarahId);
    await expect(page.locator('#favoritesCount')).toHaveText('1');

    // Open Name Café game page and verify #atFavoriteToggleBtn reflects starred state
    await page.goto('/games/name-cafe.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const gameFavBtn = page.locator('#atFavoriteToggleBtn');
    await expect(gameFavBtn).toBeVisible();
    await expect(gameFavBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(gameFavBtn).toContainText('במועדפים');

    // Unstar from inside the game page
    await gameFavBtn.click();
    await expect(gameFavBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(gameFavBtn).toContainText('הוסף למועדפים');

    // Returning to index.html reflects updated count (0 for Sarah)
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#favoritesCount')).toHaveText('0');

    // Backup export + merge import preserves favorites
    const mergeResult = await page.evaluate(() => {
      const api = (window as unknown as { ActiveThinkingPlayers: PlayersApi }).ActiveThinkingPlayers;
      api.toggleFavorite('sudoku');
      const exported = api.exportBackupJson();
      api.toggleFavorite('sudoku'); // remove locally
      const beforeImport = api.getFavorites();
      const imp = api.importBackupData(exported, { mode: 'merge' });
      const afterImport = api.getFavorites();
      return { ok: imp.ok, beforeImport, afterImport };
    });

    expect(mergeResult.ok).toBe(true);
    expect(mergeResult.beforeImport).toEqual([]);
    expect(mergeResult.afterImport).toEqual(['sudoku']);

    errTracker.expectNoErrors();
  });
});

test.describe('Gentle level suggestions', () => {
  test('computes step-up, ease-down, steady, and mastered suggestions and applies them cleanly on game pages', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });

    const suggestions = await page.evaluate(() => {
      const api = (window as unknown as { ActiveThinkingPlayers: PlayersApi }).ActiveThinkingPlayers;
      api.addPlayer('דוד');

      // Step up: two strong sessions at level 3
      api.recordSession('memory-game', { level: 3, accuracy: 90, avgReactionMs: 2100, score: 420 });
      api.recordSession('memory-game', { level: 3, accuracy: 88, avgReactionMs: 2000, score: 440 });

      // Ease down: difficult session at level 5
      api.recordSession('name-cafe', { level: 5, accuracy: 45, avgReactionMs: 3200, score: 150 });

      // Stay: comfortable pace at level 4
      api.recordSession('serial-memory', { level: 4, accuracy: 72, avgReactionMs: 2400, score: 310 });

      // Mastered: level 10 with high accuracy
      api.recordSession('constellation', { level: 10, accuracy: 95, avgReactionMs: 1800, score: 900 });

      return {
        up: api.getLevelSuggestion('memory-game'),
        down: api.getLevelSuggestion('name-cafe'),
        stay: api.getLevelSuggestion('serial-memory'),
        mastered: api.getLevelSuggestion('constellation'),
        unplayed: api.getLevelSuggestion('chess')
      };
    });

    expect(suggestions.up?.direction).toBe('up');
    expect(suggestions.up?.suggestedLevel).toBe(4);
    expect(suggestions.down?.direction).toBe('down');
    expect(suggestions.down?.suggestedLevel).toBe(4);
    expect(suggestions.stay?.direction).toBe('stay');
    expect(suggestions.stay?.suggestedLevel).toBe(4);
    expect(suggestions.mastered?.direction).toBe('mastered');
    expect(suggestions.mastered?.suggestedLevel).toBe(10);
    expect(suggestions.unplayed).toBeNull();

    // Verify catalog cards show gentle level suggestion badges
    const memoryCard = page.locator('#catalogRoot .game-card', { hasText: 'משחק זיכרון' });
    await expect(memoryCard.locator('.game-level-hint.dir-up')).toContainText('מומלץ: רמה 4 ↑');

    const cafeCard = page.locator('#catalogRoot .game-card', { hasText: 'קפה נעים מאוד' });
    await expect(cafeCard.locator('.game-level-hint.dir-down')).toContainText('מומלץ: רמה 4 ↓');

    const serialCard = page.locator('#catalogRoot .game-card', { hasText: 'זיכרון סדרתי' });
    await expect(serialCard.locator('.game-level-hint.dir-stay')).toContainText('מומלץ: רמה 4');

    const constellationCard = page.locator('#catalogRoot .game-card', { hasText: 'מפת הכוכבים' });
    await expect(constellationCard.locator('.game-level-hint.dir-mastered')).toContainText('רמה 10');

    await assertNoHorizontalOverflow(page);

    // Open memory-game and verify gentle step-up suggestion card
    await page.goto('/games/memory-game.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const card = page.locator('#atLevelSuggestionCard');
    await expect(card).toBeVisible();
    await expect(card).toHaveClass(/dir-up/);
    await expect(card).toContainText('מוכנים לאתגר עדין חדש?');
    await expect(card).toContainText('רמה 4');

    // Level select is NOT forcibly overwritten until user taps the suggestion CTA
    await expect(page.locator('#levelSelect')).toHaveValue('1');

    const applyBtn = page.locator('#atApplySuggestedLevelBtn');
    await expect(applyBtn).toContainText('בחר רמה 4');
    await applyBtn.click();

    await expect(page.locator('#levelSelect')).toHaveValue('4');
    await expect(card).toContainText('רמה 4 נבחרה כעת');
    await expect(applyBtn).toHaveCount(0);

    // Starting the session actually launches level 4
    await page.locator('#btnStartSession').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);
    const activeLevel = await page.evaluate(() => {
      return (window as unknown as { ActiveThinkingGame?: { level: number } }).ActiveThinkingGame?.level;
    });
    expect(activeLevel).toBe(4);

    // Open name-cafe and verify gentle ease-down suggestion card + hiding on guest switch
    await page.goto('/games/name-cafe.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const cafeCardBanner = page.locator('#atLevelSuggestionCard');
    await expect(cafeCardBanner).toBeVisible();
    await expect(cafeCardBanner).toHaveClass(/dir-down/);
    await expect(cafeCardBanner).toContainText('רמה 4');
    await page.locator('#atApplySuggestedLevelBtn').click();
    await expect(page.locator('#levelSelect')).toHaveValue('4');

    // Switching to guest hides personal level suggestion cleanly
    await page.locator('#atPlayerSelect').selectOption('');
    await expect(cafeCardBanner).not.toBeVisible();

    errTracker.expectNoErrors();
  });
});
