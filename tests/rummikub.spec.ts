import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface RummikubTile {
  id: number;
  num: number;
  color: 'red' | 'blue' | 'orange' | 'black' | 'joker';
  isJoker: boolean;
}

interface RummikubHintMove {
  kind: 'newSet' | 'extend' | 'draw' | 'staging';
  rackIds: number[];
  tableIdx: number | null;
  message: string;
}

interface RummikubGlobal {
  id: string;
  skills: string[];
  level: number;
  openingThreshold: number;
  playerRack: RummikubTile[];
  aiRack: RummikubTile[];
  tableSets: RummikubTile[][];
  deck: RummikubTile[];
  playerOpened: boolean;
  aiOpened: boolean;
  turn: 'player' | 'ai';
  winner: 'player' | 'ai' | null;
  turnNumber: number;
  turnSnapshot: {
    playerRack: RummikubTile[];
    tableSets: RummikubTile[][];
    playerOpened: boolean;
    turnOpeningPoints: number;
  } | null;
  isValidSet: (tiles: RummikubTile[]) => boolean;
  sortSetCanonical: (tiles: RummikubTile[]) => RummikubTile[];
  getSetPointValue: (tiles: RummikubTile[]) => number;
  findHintMove: () => RummikubHintMove | null;
  sortRack: (mode: 'num' | 'color') => void;
  saveTurnSnapshot: () => void;
  render: () => void;
}

test.describe('Rummikub — games/rummikub.html', () => {
  test('validates runs, groups, and Joker sets accurately via isValidSet and sortSetCanonical', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/games/rummikub.html', { waitUntil: 'domcontentloaded' });

    const validation = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: RummikubGlobal }).ActiveThinkingGame;
      const t = (id: number, num: number, color: RummikubTile['color']): RummikubTile => ({
        id,
        num,
        color,
        isJoker: color === 'joker'
      });

      const validRun3 = g.isValidSet([t(1, 4, 'blue'), t(2, 5, 'blue'), t(3, 6, 'blue')]);
      const validRun5 = g.isValidSet([t(4, 9, 'red'), t(5, 10, 'red'), t(6, 11, 'red'), t(7, 12, 'red'), t(8, 13, 'red')]);
      const validGroup3 = g.isValidSet([t(9, 7, 'red'), t(10, 7, 'blue'), t(11, 7, 'black')]);
      const validGroup4 = g.isValidSet([t(12, 10, 'red'), t(13, 10, 'blue'), t(14, 10, 'orange'), t(15, 10, 'black')]);
      const validJokerRunGap = g.isValidSet([t(16, 4, 'orange'), t(17, 0, 'joker'), t(18, 6, 'orange')]);
      const validJokerRunTop = g.isValidSet([t(19, 12, 'black'), t(20, 13, 'black'), t(21, 0, 'joker')]);
      const validJokerGroup = g.isValidSet([t(22, 11, 'red'), t(23, 11, 'blue'), t(24, 0, 'joker')]);
      const validTwoJokersRun = g.isValidSet([t(25, 5, 'red'), t(26, 0, 'joker'), t(27, 0, 'joker')]);

      const canonicalGap = g.sortSetCanonical([t(18, 6, 'orange'), t(16, 4, 'orange'), t(17, 0, 'joker')]);
      const canonicalTop = g.sortSetCanonical([t(20, 13, 'black'), t(19, 12, 'black'), t(21, 0, 'joker')]);

      const invalidShort = g.isValidSet([t(30, 4, 'blue'), t(31, 5, 'blue')]);
      const invalidDupColorGroup = g.isValidSet([t(32, 7, 'red'), t(33, 7, 'red'), t(34, 7, 'blue')]);
      const invalidGapRun = g.isValidSet([t(35, 4, 'blue'), t(36, 5, 'blue'), t(37, 7, 'blue')]);
      const invalidMixedRun = g.isValidSet([t(38, 4, 'blue'), t(39, 5, 'red'), t(40, 6, 'blue')]);
      const invalidAllJokers = g.isValidSet([t(41, 0, 'joker'), t(42, 0, 'joker'), t(43, 0, 'joker')]);

      return {
        validRun3,
        validRun5,
        validGroup3,
        validGroup4,
        validJokerRunGap,
        validJokerRunTop,
        validJokerGroup,
        validTwoJokersRun,
        canonicalGapNums: canonicalGap.map((x) => (x.isJoker ? 'J' : x.num)),
        canonicalTopNums: canonicalTop.map((x) => (x.isJoker ? 'J' : x.num)),
        topPoints: g.getSetPointValue([t(19, 12, 'black'), t(20, 13, 'black'), t(21, 0, 'joker')]),
        invalidShort,
        invalidDupColorGroup,
        invalidGapRun,
        invalidMixedRun,
        invalidAllJokers
      };
    });

    expect(validation.validRun3).toBe(true);
    expect(validation.validRun5).toBe(true);
    expect(validation.validGroup3).toBe(true);
    expect(validation.validGroup4).toBe(true);
    expect(validation.validJokerRunGap).toBe(true);
    expect(validation.validJokerRunTop).toBe(true);
    expect(validation.validJokerGroup).toBe(true);
    expect(validation.validTwoJokersRun).toBe(true);
    expect(validation.canonicalGapNums).toEqual([4, 'J', 6]);
    expect(validation.canonicalTopNums).toEqual(['J', 12, 13]);
    expect(validation.topPoints).toBe(36);
    expect(validation.invalidShort).toBe(false);
    expect(validation.invalidDupColorGroup).toBe(false);
    expect(validation.invalidGapRun).toBe(false);
    expect(validation.invalidMixedRun).toBe(false);
    expect(validation.invalidAllJokers).toBe(false);

    errTracker.expectNoErrors();
  });

  test('renders across Levels 1, 5, 10 with large touch targets, comfort toggles, sorting, hint, pause/resume, and zero overflow', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const lvl of [1, 5, 10]) {
      await openGameAndStart(page, '/games/rummikub.html', lvl);

      const expectedRackSize = lvl === 1 ? 10 : lvl === 5 ? 12 : 14;
      await expect(page.locator('#rkRack .rk-tile')).toHaveCount(expectedRackSize);

      const stateInfo = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: RummikubGlobal }).ActiveThinkingGame;
        return {
          level: g.level,
          openingThreshold: g.openingThreshold,
          rackDir: getComputedStyle(document.getElementById('rkRack')!).direction
        };
      });
      expect(stateInfo.level).toBe(lvl);
      expect(stateInfo.openingThreshold).toBe(lvl <= 2 ? 0 : 30);
      expect(stateInfo.rackDir).toBe('ltr');

      const firstTileBox = await page.locator('#rkRack .rk-tile').first().boundingBox();
      expect(firstTileBox).not.toBeNull();
      expect(firstTileBox!.width).toBeGreaterThanOrEqual(48);
      expect(firstTileBox!.height).toBeGreaterThanOrEqual(58);

      await assertNoHorizontalOverflow(page);
    }

    // Test Sort by Color and Sort by Number
    await page.locator('#btnSortColor').click();
    const colorSortedOk = await page.evaluate(() => {
      const order: Record<string, number> = { red: 0, blue: 1, orange: 2, black: 3, joker: 4 };
      const g = (window as unknown as { ActiveThinkingGame: RummikubGlobal }).ActiveThinkingGame;
      for (let i = 1; i < g.playerRack.length; i++) {
        const prev = g.playerRack[i - 1];
        const curr = g.playerRack[i];
        if (order[prev.color] > order[curr.color]) return false;
        if (order[prev.color] === order[curr.color] && prev.num > curr.num) return false;
      }
      return true;
    });
    expect(colorSortedOk).toBe(true);

    await page.locator('#btnSortNum').click();
    const numSortedOk = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: RummikubGlobal }).ActiveThinkingGame;
      for (let i = 1; i < g.playerRack.length; i++) {
        const prevNum = g.playerRack[i - 1].isJoker ? 99 : g.playerRack[i - 1].num;
        const currNum = g.playerRack[i].isJoker ? 99 : g.playerRack[i].num;
        if (prevNum > currNum) return false;
      }
      return true;
    });
    expect(numSortedOk).toBe(true);

    // Test Hint highlights a move or gently advises Draw
    await page.locator('#btnHint').click();
    const hintRes = await page.evaluate(() => {
      const bannerText = document.getElementById('statusBanner')?.textContent || '';
      const hintedCount = document.querySelectorAll('#rkRack .rk-tile.is-hinted').length;
      return { bannerText, hintedCount };
    });
    expect(hintRes.bannerText.length).toBeGreaterThan(5);
    expect(hintRes.hintedCount > 0 || hintRes.bannerText.includes('קח אריח מהקופה')).toBe(true);

    // Verify xlarge font + high contrast comfort controls keep zero horizontal overflow
    const mobileToggle = page.locator('#atPlayerMobileToggle');
    if (await mobileToggle.isVisible()) {
      const expanded = await mobileToggle.getAttribute('aria-expanded');
      if (expanded !== 'true') await mobileToggle.click();
    }
    await page.locator('[data-at-font="xlarge"]').click();
    await page.locator('[data-at-contrast-toggle="true"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-font-size', 'xlarge');
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
    await assertNoHorizontalOverflow(page);

    // Reset comfort settings
    await page.locator('[data-at-font="normal"]').click();
    await page.locator('[data-at-contrast-toggle="true"]').click();
    if (await mobileToggle.isVisible()) {
      const expanded = await mobileToggle.getAttribute('aria-expanded');
      if (expanded === 'true') await mobileToggle.click();
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('supports full UI turn cycle (place meld, Undo turn restoration, re-place, End Turn -> AI turn)', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/rummikub.html', 1);

    // Seed a deterministic valid meld inside the player's rack for UI interaction testing
    const meldIds = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: RummikubGlobal }).ActiveThinkingGame;
      const seeded: RummikubTile[] = [
        { id: 901, num: 4, color: 'blue', isJoker: false },
        { id: 902, num: 5, color: 'blue', isJoker: false },
        { id: 903, num: 6, color: 'blue', isJoker: false },
        { id: 904, num: 11, color: 'red', isJoker: false },
        { id: 905, num: 2, color: 'black', isJoker: false }
      ];
      g.playerRack = seeded;
      g.saveTurnSnapshot();
      g.render();
      return [901, 902, 903];
    });

    // Place the 3-tile run onto #rkTable
    for (const id of meldIds) {
      await page.locator(`#rkRack [data-tile-id="${id}"]`).click();
    }
    await page.locator('#btnPlaceNewSet').click();
    await expect(page.locator('#rkTable .rk-set-card')).toHaveCount(1);
    await expect(page.locator('#rkRack .rk-tile')).toHaveCount(2);

    // Undo restores exact turn-start rack & empty table
    await page.locator('#btnUndoTurn').click();
    await expect(page.locator('#rkTable .rk-set-card')).toHaveCount(0);
    await expect(page.locator('#rkRack .rk-tile')).toHaveCount(5);

    // Re-place meld and End Turn -> AI runs and returns turn to player
    for (const id of meldIds) {
      await page.locator(`#rkRack [data-tile-id="${id}"]`).click();
    }
    await page.locator('#btnPlaceNewSet').click();
    await expect(page.locator('#btnEndTurn')).toBeEnabled();
    await page.locator('#btnEndTurn').click();

    await expect.poll(async () => {
      return page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: RummikubGlobal }).ActiveThinkingGame;
        return { turn: g.turn, turnNumber: g.turnNumber, playerOpened: g.playerOpened };
      });
    }, { timeout: 5000 }).toEqual({ turn: 'player', turnNumber: 2, playerOpened: true });

    errTracker.expectNoErrors();
  });

  test('completes a win via UI placement of final winning meld to results screen and supports Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/rummikub.html', 1);

    // Set deterministic 3-tile winning hand on Level 1
    await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: RummikubGlobal }).ActiveThinkingGame;
      g.playerRack = [
        { id: 951, num: 8, color: 'red', isJoker: false },
        { id: 952, num: 8, color: 'blue', isJoker: false },
        { id: 953, num: 8, color: 'black', isJoker: false }
      ];
      g.saveTurnSnapshot();
      g.render();
    });

    await page.locator('#rkRack [data-tile-id="951"]').click();
    await page.locator('#rkRack [data-tile-id="952"]').click();
    await page.locator('#rkRack [data-tile-id="953"]').click();
    await page.locator('#btnPlaceNewSet').click();
    await expect(page.locator('#rkRack .rk-tile')).toHaveCount(0);

    await page.locator('#btnEndTurn').click();
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });

    const scoreText = await page.locator('#resScore').textContent();
    expect(Number(scoreText)).toBeGreaterThan(0);
    await expect(page.locator('#resAccuracy')).toHaveText('100%');

    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);
    await expect(page.locator('#headerLevelInfo')).toContainText('2');

    errTracker.expectNoErrors();
  });

  test('appears in index.html catalog under bonus filter and opens cleanly from search', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const counts = await page.evaluate(() => {
      const cat = (window as unknown as { ActiveThinkingCatalog?: Array<{ cat: string }> }).ActiveThinkingCatalog || [];
      return {
        total: cat.length,
        bonus: cat.filter((g) => g.cat === 'bonus').length
      };
    });
    expect(counts.total).toBeGreaterThanOrEqual(58);
    expect(counts.bonus).toBeGreaterThanOrEqual(18);
    await expect(page.locator('.filter-btn[data-filter="all"]')).toContainText(String(counts.total));
    await expect(page.locator('.filter-btn[data-filter="bonus"]')).toContainText(String(counts.bonus));
    await page.locator('.filter-btn[data-filter="bonus"]').click();
    await page.locator('#searchInput').fill('רמיקוב');

    const card = page.locator('.game-card', { hasText: 'רמיקוב' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('#58');
    await expect(card.locator('.new-tag')).toContainText('חדש');

    await card.locator('a.play-link').click();
    await expect(page).toHaveURL(/games\/rummikub\.html$/);
    await expect(page.locator('#screen-instructions')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
