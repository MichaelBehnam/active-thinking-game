import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface MahjongTile {
  id: number;
  x: number;
  y: number;
  z: number;
  sym: { g: string; t: string };
  removed: boolean;
}

interface MahjongGameGlobal {
  tiles: MahjongTile[];
  removedPairs: number;
  mistakes: number;
  config: { pairs: number; layers: number };
  isFree: (t: MahjongTile) => boolean;
  findFreePair: () => [number, number] | null;
  render: () => void;
}

test.describe('Mahjong — games/mahjong.html', () => {
  test('loads cleanly with multi-layer solvable deals on Level 1 and Level 10, no overflow, pause/resume works', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    // Level 1: 16 tiles, 2 layers, guaranteed free pair
    await openGameAndStart(page, '/games/mahjong.html', 1);
    await expect(page.locator('#mjBoard .mj-tile')).toHaveCount(16);

    const lvl1Info = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: MahjongGameGlobal }).ActiveThinkingGame;
      const layersPresent = new Set(g.tiles.map(t => t.z)).size;
      return {
        tileCount: g.tiles.length,
        layersPresent,
        hasFreePair: g.findFreePair() !== null
      };
    });
    expect(lvl1Info).toEqual({ tileCount: 16, layersPresent: 2, hasFreePair: true });

    await assertNoHorizontalOverflow(page);
    await verifyPauseAndResume(page);

    // Level 10: 52 tiles, 3 layers, guaranteed free pair
    await openGameAndStart(page, '/games/mahjong.html', 10);
    await expect(page.locator('#mjBoard .mj-tile')).toHaveCount(52);

    const lvl10Info = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: MahjongGameGlobal }).ActiveThinkingGame;
      const layersPresent = new Set(g.tiles.map(t => t.z)).size;
      return {
        tileCount: g.tiles.length,
        layersPresent,
        hasFreePair: g.findFreePair() !== null
      };
    });
    expect(lvl10Info).toEqual({ tileCount: 52, layersPresent: 3, hasFreePair: true });
    await assertNoHorizontalOverflow(page);

    errTracker.expectNoErrors();
  });

  test('enforces free-tile rules (left/right & any upper layer), hint, undo, and playable shuffle', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/mahjong.html', 1);

    // Verify free-tile rule directly on a deterministic layout (including z=2 blocking z=0)
    const freeChecks = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: MahjongGameGlobal }).ActiveThinkingGame;
      const symA = { g: '🌸', t: 'פרח' };
      const symB = { g: '🐉', t: 'דרקון' };
      g.tiles = [
        { id: 0, x: 0, y: 0, z: 0, sym: symA, removed: false }, // Left edge -> FREE
        { id: 1, x: 1, y: 0, z: 0, sym: symB, removed: false }, // Sandwiched left+right -> BLOCKED
        { id: 2, x: 2, y: 0, z: 0, sym: symA, removed: false }, // Right edge -> FREE
        { id: 3, x: 4, y: 0, z: 0, sym: symB, removed: false }, // Covered by z=2 tile -> BLOCKED
        { id: 4, x: 4, y: 0, z: 2, sym: symB, removed: false }  // Top tile at z=2 -> FREE
      ];
      g.render();
      return {
        leftEdgeFree: g.isFree(g.tiles[0]),
        sandwichedFree: g.isFree(g.tiles[1]),
        rightEdgeFree: g.isFree(g.tiles[2]),
        underZ2Free: g.isFree(g.tiles[3]),
        topZ2Free: g.isFree(g.tiles[4])
      };
    });

    expect(freeChecks).toEqual({
      leftEdgeFree: true,
      sandwichedFree: false,
      rightEdgeFree: true,
      underZ2Free: false,
      topZ2Free: true
    });

    // Blocked tiles are disabled in DOM
    await expect(page.locator('#mjBoard [data-id="1"]')).toBeDisabled();
    await expect(page.locator('#mjBoard [data-id="3"]')).toBeDisabled();

    // Hint highlights the free matching pair (0 and 2)
    await page.locator('#btnMjHint').click();
    await expect(page.locator('#mjBoard .mj-tile.hinted')).toHaveCount(2);

    // Click the hinted matching pair to remove them
    await page.locator('#mjBoard [data-id="0"]').click();
    await page.locator('#mjBoard [data-id="2"]').click();
    await expect(page.locator('#mjBoard .mj-tile')).toHaveCount(3);

    // Undo restores the removed pair
    await page.locator('#btnMjUndo').click();
    await expect(page.locator('#mjBoard .mj-tile')).toHaveCount(5);

    // Start a fresh Level 2 deal and verify Shuffle preserves tile count & guarantees a free pair
    await openGameAndStart(page, '/games/mahjong.html', 2);
    await page.locator('#btnMjShuffle').click();
    const afterShuffle = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: MahjongGameGlobal }).ActiveThinkingGame;
      return {
        remaining: g.tiles.filter(t => !t.removed).length,
        hasFreePair: g.findFreePair() !== null
      };
    });
    expect(afterShuffle).toEqual({ remaining: 20, hasFreePair: true });

    // Verify Shuffle recovers from a 2-tile vertical stack deadlock (z=1 directly over z=0)
    const stackedRecovery = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: MahjongGameGlobal }).ActiveThinkingGame;
      const sym = { g: '🎋', t: 'במבוק' };
      g.tiles = [
        { id: 0, x: 3, y: 1, z: 0, sym, removed: false },
        { id: 1, x: 3, y: 1, z: 1, sym, removed: false }
      ];
      g.render();
      return { beforeShuffleFreePair: g.findFreePair() !== null };
    });
    expect(stackedRecovery.beforeShuffleFreePair).toBe(false);
    await page.locator('#btnMjShuffle').click();
    const afterStackShuffle = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: MahjongGameGlobal }).ActiveThinkingGame;
      return {
        hasFreePair: g.findFreePair() !== null,
        allUnstacked: g.tiles.every(t => t.z === 0)
      };
    });
    expect(afterStackShuffle).toEqual({ hasFreePair: true, allUnstacked: true });

    errTracker.expectNoErrors();
  });

  test('completes a full Level 1 board via UI clicks and transitions to results with Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/mahjong.html', 1);

    // Clear all 8 pairs via real UI clicks (reshuffling if a random human order deadlocks)
    for (let step = 0; step < 20; step++) {
      const pair = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: MahjongGameGlobal }).ActiveThinkingGame;
        return g.findFreePair();
      });
      if (!pair) {
        const rem = await page.evaluate(() => {
          const g = (window as unknown as { ActiveThinkingGame: MahjongGameGlobal }).ActiveThinkingGame;
          return g.tiles.filter(t => !t.removed).length;
        });
        if (rem === 0) break;
        await page.locator('#btnMjShuffle').click();
        continue;
      }
      await page.locator(`#mjBoard [data-id="${pair[0]}"]`).click();
      await page.locator(`#mjBoard [data-id="${pair[1]}"]`).click();

      const done = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: MahjongGameGlobal }).ActiveThinkingGame;
        return g.tiles.every(t => t.removed);
      });
      if (done) break;
    }

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await expect(page.locator('#resAccuracy')).toHaveText('100%');

    // Play Again resets cleanly
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
