import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface ColorConnectGlobal {
  endpoints: Record<string, number>;
  solutionPaths: Record<number, [number, number][]>;
  paths: Record<number, [number, number][]>;
  solved: boolean;
  config: { size: number; pairs: number };
}

test.describe('Color Connect — games/color-connect.html', () => {
  test('generates full-board solvable non-trivial Flow puzzles on Level 1 and Level 10 with LTR grid and no overflow', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const [lvl, sz, pairs] of [[1, 4, 2], [10, 7, 6]] as const) {
      await openGameAndStart(page, '/games/color-connect.html', lvl);
      await expect(page.locator('#ccGrid .cc-cell')).toHaveCount(sz * sz);
      await expect(page.locator('#ccGrid .cc-cell.endpoint')).toHaveCount(pairs * 2);

      const info = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: ColorConnectGlobal }).ActiveThinkingGame;
        const allSolCells = new Set<string>();
        let minEndpointDist = Infinity;
        for (let p = 0; p < g.config.pairs; p++) {
          const seg = g.solutionPaths[p];
          seg.forEach(([r, c]) => allSolCells.add(r + ',' + c));
          const a = seg[0], b = seg[seg.length - 1];
          const d = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
          if (d < minEndpointDist) minEndpointDist = d;
        }
        return {
          dir: getComputedStyle(document.getElementById('ccGrid')!).direction,
          coversWholeBoard: allSolCells.size === g.config.size * g.config.size,
          minEndpointDist
        };
      });
      expect(info.dir).toBe('ltr');
      expect(info.coversWholeBoard).toBe(true);
      expect(info.minEndpointDist).toBeGreaterThanOrEqual(2);

      await assertNoHorizontalOverflow(page);
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('draws SVG pipes via taps, supports backtracking, undo, hint, and completes Level 1 to results with Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/color-connect.html', 1);

    // Manually trace Pair 0 along its solution path via UI clicks
    const sol0 = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: ColorConnectGlobal }).ActiveThinkingGame.solutionPaths[0]
    );
    for (let i = 0; i < sol0.length; i++) {
      await page.locator(`#ccGrid [data-r="${sol0[i][0]}"][data-c="${sol0[i][1]}"]`).click();
    }
    // Verify SVG pipe polyline was drawn
    const pipeCount = await page.locator('#ccPipes polyline').count();
    expect(pipeCount).toBeGreaterThanOrEqual(2);

    // Undo last step, verify pipe shrinks, then re-complete Pair 0
    await page.locator('#btnCcUndo').click();
    const lenAfterUndo = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: ColorConnectGlobal }).ActiveThinkingGame.paths[0].length
    );
    expect(lenAfterUndo).toBe(sol0.length - 1);

    await page.locator(`#ccGrid [data-r="${sol0[sol0.length - 1][0]}"][data-c="${sol0[sol0.length - 1][1]}"]`).click();

    // Use Hint to complete Pair 1 and finish the full 4x4 board!
    await page.locator('#btnCcHint').click();

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
