import { test, expect } from '@playwright/test';
import { assertNoHorizontalOverflow, trackPageErrors } from './helpers/game-shell';

interface PlayersApi {
  MAX_RECENT_GAMES: number;
  addPlayer: (name: string) => { ok: boolean; player?: { id: string; name: string } };
  setActivePlayer: (id: string | null) => { ok: boolean };
  getRecentGames: (playerId?: string) => string[];
  recordRecentGame: (gameId: string, playerId?: string) => { ok: boolean; recentGames?: string[] };
  clearRecentGames: (playerId?: string) => { ok: boolean; recentGames?: string[] };
  recordSession: (gameId: string, rec: { level: number; accuracy: number; avgReactionMs: number; score: number }) => { saved: boolean };
  exportBackupJson: () => string;
  importBackupData: (raw: string, opts?: { mode?: 'merge' | 'replace' }) => { ok: boolean };
}

test.describe('Collapsible players panel and recent games panel', () => {
  test('players-panel is closed by default and toggles open and closed cleanly', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const playersPanel = page.locator('#playersPanel');
    const toggleBtn = page.locator('#btnTogglePlayersPanel');
    const panelBody = page.locator('#playersPanelBody');
    const badge = page.locator('#playersPanelSummaryBadge');

    // Default state: closed
    await expect(playersPanel).toHaveClass(/is-collapsed/);
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(toggleBtn).toContainText('פתיחה');
    await expect(badge).toHaveText('מצב אורח');
    await expect(panelBody).toBeHidden();
    await expect(page.locator('#newPlayerInput')).toBeHidden();
    await expect(page.locator('#playerSelect')).toBeHidden();

    // Open panel
    await toggleBtn.click();
    await expect(playersPanel).not.toHaveClass(/is-collapsed/);
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(toggleBtn).toContainText('סגירה');
    await expect(panelBody).toBeVisible();
    await expect(page.locator('#newPlayerInput')).toBeVisible();
    await expect(page.locator('#playerSelect')).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Add a player while open and verify header badge reflects active player
    await page.locator('#newPlayerInput').fill('רותי');
    await page.locator('#btnAddPlayer').click();
    await expect(badge).toContainText('רותי');

    // Close panel again
    await toggleBtn.click();
    await expect(playersPanel).toHaveClass(/is-collapsed/);
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(toggleBtn).toContainText('פתיחה');
    await expect(panelBody).toBeHidden();
    await expect(badge).toContainText('רותי');

    // Reload -> players-panel starts closed by default again, keeping saved player summary
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(playersPanel).toHaveClass(/is-collapsed/);
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(panelBody).toBeHidden();
    await expect(badge).toContainText('רותי');

    errTracker.expectNoErrors();
  });

  test('recent-games panel is open by default, toggles open/closed, saves 1 to 5 unique games, and persists per player', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const recentPanel = page.locator('#recentGamesPanel');
    const toggleRecentBtn = page.locator('#btnToggleRecentGames');
    const recentBody = page.locator('#recentGamesBody');
    const countBadge = page.locator('#recentGamesCountBadge');
    const recentCards = page.locator('#recentGamesList .recent-game-card');

    // Default state: open with 0 games
    await expect(recentPanel).not.toHaveClass(/is-collapsed/);
    await expect(toggleRecentBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(toggleRecentBtn).toContainText('סגירה');
    await expect(recentBody).toBeVisible();
    await expect(countBadge).toHaveText('0 מתוך 5');
    await expect(recentCards).toHaveCount(0);
    await expect(recentBody).toContainText('עדיין לא שיחקתם במשחק');

    // Close and re-open recent games panel
    await toggleRecentBtn.click();
    await expect(recentPanel).toHaveClass(/is-collapsed/);
    await expect(toggleRecentBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(toggleRecentBtn).toContainText('פתיחה');
    await expect(recentBody).toBeHidden();

    await toggleRecentBtn.click();
    await expect(recentPanel).not.toHaveClass(/is-collapsed/);
    await expect(toggleRecentBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(toggleRecentBtn).toContainText('סגירה');
    await expect(recentBody).toBeVisible();

    // Play 1st real game via UI (memory-game) -> enters #screen-play
    await page.goto('/games/memory-game.html', { waitUntil: 'domcontentloaded' });
    await page.locator('#btnStartSession').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    // Return to home -> 1 recent game shown
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await expect(countBadge).toHaveText('1 מתוך 5');
    await expect(recentCards).toHaveCount(1);
    await expect(recentCards.nth(0)).toHaveAttribute('data-recent-game', 'memory-game');
    await expect(recentCards.nth(0)).toContainText('משחק זיכרון');
    await expect(recentCards.nth(0)).toContainText('אחרון');

    // Play 2nd real game via UI (sudoku)
    await page.goto('/games/sudoku.html', { waitUntil: 'domcontentloaded' });
    await page.locator('#btnStartSession').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await expect(countBadge).toHaveText('2 מתוך 5');
    await expect(recentCards).toHaveCount(2);
    expect(await recentCards.evaluateAll((els) => els.map((el) => el.getAttribute('data-recent-game')))).toEqual([
      'sudoku',
      'memory-game'
    ]);

    // Replay memory-game by clicking its card inside the recent-games panel -> NO duplicate, moves to front!
    await recentCards.nth(1).click();
    await expect(page).toHaveURL(/\/games\/memory-game\.html$/);
    await page.locator('#btnStartSession').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await expect(countBadge).toHaveText('2 מתוך 5');
    await expect(recentCards).toHaveCount(2);
    expect(await recentCards.evaluateAll((els) => els.map((el) => el.getAttribute('data-recent-game')))).toEqual([
      'memory-game',
      'sudoku'
    ]);

    // Record 3rd, 4th, and 5th distinct games and verify counts 3 -> 4 -> 5
    await page.evaluate(() => {
      const api = (window as unknown as { ActiveThinkingPlayers: PlayersApi }).ActiveThinkingPlayers;
      api.recordRecentGame('chess');
    });
    await expect(countBadge).toHaveText('3 מתוך 5');
    await expect(recentCards).toHaveCount(3);

    await page.evaluate(() => {
      const api = (window as unknown as { ActiveThinkingPlayers: PlayersApi }).ActiveThinkingPlayers;
      api.recordRecentGame('name-cafe');
    });
    await expect(countBadge).toHaveText('4 מתוך 5');
    await expect(recentCards).toHaveCount(4);

    await page.evaluate(() => {
      const api = (window as unknown as { ActiveThinkingPlayers: PlayersApi }).ActiveThinkingPlayers;
      api.recordRecentGame('rummikub');
    });
    await expect(countBadge).toHaveText('5 מתוך 5');
    await expect(recentCards).toHaveCount(5);
    expect(await recentCards.evaluateAll((els) => els.map((el) => el.getAttribute('data-recent-game')))).toEqual([
      'rummikub',
      'name-cafe',
      'chess',
      'memory-game',
      'sudoku'
    ]);

    // Replay a game already in the list (chess) -> still 5 unique games, chess moves to front
    await page.evaluate(() => {
      const api = (window as unknown as { ActiveThinkingPlayers: PlayersApi }).ActiveThinkingPlayers;
      api.recordRecentGame('chess');
    });
    await expect(countBadge).toHaveText('5 מתוך 5');
    await expect(recentCards).toHaveCount(5);
    expect(await recentCards.evaluateAll((els) => els.map((el) => el.getAttribute('data-recent-game')))).toEqual([
      'chess',
      'rummikub',
      'name-cafe',
      'memory-game',
      'sudoku'
    ]);

    // Play a 6th distinct game (constellation) -> capped at 5, oldest (sudoku) evicted
    await page.evaluate(() => {
      const api = (window as unknown as { ActiveThinkingPlayers: PlayersApi }).ActiveThinkingPlayers;
      api.recordRecentGame('constellation');
    });
    await expect(countBadge).toHaveText('5 מתוך 5');
    await expect(recentCards).toHaveCount(5);
    expect(await recentCards.evaluateAll((els) => els.map((el) => el.getAttribute('data-recent-game')))).toEqual([
      'constellation',
      'chess',
      'rummikub',
      'name-cafe',
      'memory-game'
    ]);
    await assertNoHorizontalOverflow(page);

    // Reload preserves all 5 recent games in exact order and panel remains open by default
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(recentBody).toBeVisible();
    await expect(countBadge).toHaveText('5 מתוך 5');
    expect(await recentCards.evaluateAll((els) => els.map((el) => el.getAttribute('data-recent-game')))).toEqual([
      'constellation',
      'chess',
      'rummikub',
      'name-cafe',
      'memory-game'
    ]);

    // Named player has isolated recent games; recordSession also updates recent games
    await page.locator('#btnTogglePlayersPanel').click();
    await page.locator('#newPlayerInput').fill('דני');
    await page.locator('#btnAddPlayer').click();
    await expect(countBadge).toHaveText('0 מתוך 5');
    await expect(recentCards).toHaveCount(0);

    await page.evaluate(() => {
      const api = (window as unknown as { ActiveThinkingPlayers: PlayersApi }).ActiveThinkingPlayers;
      api.recordSession('mahjong', { level: 2, accuracy: 90, avgReactionMs: 1800, score: 350 });
      api.recordSession('solitaire', { level: 1, accuracy: 100, avgReactionMs: 2100, score: 500 });
      api.recordSession('mahjong', { level: 2, accuracy: 95, avgReactionMs: 1700, score: 410 });
    });

    await expect(countBadge).toHaveText('2 מתוך 5');
    expect(await recentCards.evaluateAll((els) => els.map((el) => el.getAttribute('data-recent-game')))).toEqual([
      'mahjong',
      'solitaire'
    ]);
    // Shows player's best score on recent game card
    await expect(recentCards.nth(0)).toContainText('★ 410');

    // Switch back to guest -> guest's 5 recent games are untouched
    await page.locator('#playerSelect').selectOption('');
    await expect(countBadge).toHaveText('5 מתוך 5');
    expect(await recentCards.evaluateAll((els) => els.map((el) => el.getAttribute('data-recent-game')))).toEqual([
      'constellation',
      'chess',
      'rummikub',
      'name-cafe',
      'memory-game'
    ]);

    // Export + merge import preserves both guest and player recent games without duplicates
    const backupCheck = await page.evaluate(() => {
      const api = (window as unknown as { ActiveThinkingPlayers: PlayersApi }).ActiveThinkingPlayers;
      const exported = api.exportBackupJson();
      api.clearRecentGames(); // clears guest recent games
      const afterClear = api.getRecentGames();
      const imp = api.importBackupData(exported, { mode: 'merge' });
      const playerRecentAfterImport = api.getRecentGames();
      api.setActivePlayer(null);
      const guestRecentAfterImport = api.getRecentGames();
      return { ok: imp.ok, afterClear, playerRecentAfterImport, guestRecentAfterImport };
    });

    expect(backupCheck.ok).toBe(true);
    expect(backupCheck.afterClear).toEqual([]);
    expect(backupCheck.playerRecentAfterImport).toEqual(['mahjong', 'solitaire']);
    expect(backupCheck.guestRecentAfterImport).toEqual([
      'constellation',
      'chess',
      'rummikub',
      'name-cafe',
      'memory-game'
    ]);

    errTracker.expectNoErrors();
  });
});
