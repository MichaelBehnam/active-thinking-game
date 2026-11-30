import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface LightBeamGlobal {
  grid: string[][];
  solutionMirrors: Record<string, string>;
  hitTargets: number;
  totalTargets: number;
  moves: number;
  solved: boolean;
  traceBeam: () => void;
  render: () => void;
}

test.describe('Light Beam Puzzle — games/light-beam-puzzle.html', () => {
  test('loads cleanly on Level 1 and Level 10 with LTR optics geometry, SVG beam, no overflow, and pause/resume', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const [lvl, sz] of [[1, 4], [10, 7]] as const) {
      await openGameAndStart(page, '/games/light-beam-puzzle.html', lvl);
      await expect(page.locator('#lbGrid .lb-cell')).toHaveCount(sz * sz);
      await expect(page.locator('#lbSvg polyline')).toHaveCount(2);

      const state = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: LightBeamGlobal }).ActiveThinkingGame;
        return {
          dir: getComputedStyle(document.getElementById('lbGrid')!).direction,
          solvedAtStart: g.hitTargets >= g.totalTargets,
          hasMirrors: Object.keys(g.solutionMirrors).length > 0
        };
      });
      expect(state).toEqual({ dir: 'ltr', solvedAtStart: false, hasMirrors: true });

      // Flashlight at (0,0) must be visually to the LEFT of (0,1)
      const c0 = await page.locator('#lbGrid [data-r="0"][data-c="0"]').boundingBox();
      const c1 = await page.locator('#lbGrid [data-r="0"][data-c="1"]').boundingBox();
      expect(c0!.x).toBeLessThan(c1!.x);

      await assertNoHorizontalOverflow(page);
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('enforces reflection physics, loop guard, undo, hint, and completes Level 1 to results with Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/light-beam-puzzle.html', 1);

    // Deterministic reflection physics & loop-guard test on 4x4 grid:
    // (0,0) source shoots right -> (0,2) '\' bounces down -> (2,2) '/' bounces left -> (2,1) '\' bounces up -> (0,1) '/' bounces right (loop!)
    const loopSafe = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: LightBeamGlobal }).ActiveThinkingGame;
      g.grid = [
        ['source', 'M:/', 'M:\\', 'empty'],
        ['empty',  'empty', 'empty', 'empty'],
        ['empty',  'M:\\', 'M:/', 'empty'],
        ['empty',  'empty', 'empty', 'target']
      ];
      g.traceBeam();
      g.render();
      return { hitTargets: g.hitTargets };
    });
    expect(loopSafe.hitTargets).toBe(0);

    // Now start Level 1 with deterministic 2 misaligned mirrors, test Undo, then follow Hints to solve cleanly via UI
    await openGameAndStart(page, '/games/light-beam-puzzle.html', 1);
    await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: LightBeamGlobal }).ActiveThinkingGame;
      g.grid = [
        ['source', 'empty', 'empty', 'M:/'],
        ['empty',  'empty', 'empty', 'empty'],
        ['target', 'empty', 'empty', 'M:\\'],
        ['empty',  'empty', 'empty', 'empty']
      ];
      g.solutionMirrors = { '0,3': 'M:\\', '2,3': 'M:/' };
      g.moves = 0;
      g.solved = false;
      g.traceBeam();
      g.render();
    });
    await page.locator('#lbGrid [data-r="0"][data-c="3"]').click();
    await page.locator('#btnLbUndo').click();
    const afterUndo = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: LightBeamGlobal }).ActiveThinkingGame.grid[0][3]
    );
    expect(afterUndo).toBe('M:/');

    // Follow Hint clicks until solved
    for (let step = 0; step < 6; step++) {
      const done = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: LightBeamGlobal }).ActiveThinkingGame.solved);
      if (done) break;
      await page.locator('#btnLbHint').click();
      await expect(page.locator('#lbGrid .lb-cell.hinted')).toHaveCount(1);
      await page.locator('#lbGrid .lb-cell.hinted').click();
    }

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
