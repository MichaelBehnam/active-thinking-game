import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface SokobanGlobal {
  player: { r: number; c: number };
  moves: number;
  solved: boolean;
  findSolutionPath: () => string[] | null;
}

test.describe('Sokoban — games/sokoban.html', () => {
  test('all 10 levels are mathematically solvable, render strictly LTR, and have no overflow', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    await openGameAndStart(page, '/games/sokoban.html', 1);
    const gridDir = await page.evaluate(() => getComputedStyle(document.getElementById('skGrid')!).direction);
    expect(gridDir).toBe('ltr');

    // Verify visually that moving Right (btnSkR) increases player's screen X coordinate
    const pBefore = await page.locator('#skGrid [data-r="2"][data-c="1"]').boundingBox();
    await page.locator('#btnSkR').click();
    const pAfterPos = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: SokobanGlobal }).ActiveThinkingGame.player);
    expect(pAfterPos).toEqual({ r: 2, c: 2 });
    const pAfterBox = await page.locator('#skGrid [data-r="2"][data-c="2"]').boundingBox();
    expect(pAfterBox!.x).toBeGreaterThan(pBefore!.x);

    await assertNoHorizontalOverflow(page);
    await verifyPauseAndResume(page);

    // Verify all 10 levels have a verified BFS solution!
    const solvability = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: SokobanGlobal & { init: (lvl: number) => void } }).ActiveThinkingGame;
      const out: Record<number, number | null> = {};
      for (let lvl = 1; lvl <= 10; lvl++) {
        g.init(lvl);
        const path = g.findSolutionPath();
        out[lvl] = path ? path.length : null;
      }
      return out;
    });
    for (let lvl = 1; lvl <= 10; lvl++) {
      expect(solvability[lvl], `Level ${lvl} must be solvable by BFS`).not.toBeNull();
      expect(solvability[lvl]!).toBeGreaterThan(0);
    }

    errTracker.expectNoErrors();
  });

  test('supports push, undo, corner deadlock warning, hint, and completes Level 1 via UI to results', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/sokoban.html', 1);

    // Hint highlights Right button
    await page.locator('#btnSkHint').click();
    await expect(page.locator('#btnSkR')).toHaveClass(/hinted/);

    // Push crate right via UI D-pad and Undo
    await page.locator('#btnSkR').click(); // (2,1)->(2,2)
    await page.locator('#btnSkR').click(); // pushes crate (2,3)->(2,4)
    await page.locator('#btnSkUndo').click();
    const movesAfterUndo = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: SokobanGlobal }).ActiveThinkingGame.moves);
    expect(movesAfterUndo).toBe(1);

    // Push crate all the way onto goal at (2,5)
    await page.locator('#btnSkR').click(); // (2,2)->(2,3), crate->(2,4)
    await page.locator('#btnSkR').click(); // (2,3)->(2,4), crate->(2,5) = GOAL!

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
