import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface MazeGlobal {
  maze: number[][];
  player: { r: number; c: number };
  exit: { r: number; c: number };
  hintPath: { r: number; c: number }[];
  moves: number;
  solved: boolean;
  findPathToExit: () => { r: number; c: number }[] | null;
}

test.describe('Maze — games/maze.html', () => {
  test('generates guaranteed-solvable mazes on Level 1 and Level 10 with no overflow and pause/resume', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const lvl of [1, 10]) {
      await openGameAndStart(page, '/games/maze.html', lvl);
      const info = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: MazeGlobal }).ActiveThinkingGame;
        const path = g.findPathToExit();
        return {
          solvable: path !== null && path.length > 1,
          startOpen: g.maze[1][1] === 0,
          exitOpen: g.maze[g.exit.r][g.exit.c] === 0
        };
      });
      expect(info).toEqual({ solvable: true, startOpen: true, exitOpen: true });
      await assertNoHorizontalOverflow(page);
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('enforces wall collision, supports hint, undo, D-pad navigation to exit, and Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/maze.html', 1);

    // Pressing Up from (1,1) hits top wall at (0,1) -> player stays at (1,1)
    await page.locator('#btnMzU').click();
    let pos = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: MazeGlobal }).ActiveThinkingGame.player);
    expect(pos).toEqual({ r: 1, c: 1 });

    // Hint populates golden path preview
    await page.locator('#btnMzHint').click();
    const hintLen = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: MazeGlobal }).ActiveThinkingGame.hintPath.length);
    expect(hintLen).toBeGreaterThan(1);

    // Follow BFS path step by step using D-pad buttons, testing Undo on step 1
    const fullPath = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: MazeGlobal }).ActiveThinkingGame.findPathToExit()!
    );
    const clickStep = async (from: { r: number; c: number }, to: { r: number; c: number }) => {
      const dr = to.r - from.r, dc = to.c - from.c;
      if (dr === -1) await page.locator('#btnMzU').click();
      else if (dr === 1) await page.locator('#btnMzD').click();
      else if (dc === -1) await page.locator('#btnMzL').click();
      else if (dc === 1) await page.locator('#btnMzR').click();
    };

    await clickStep(fullPath[0], fullPath[1]);
    await page.locator('#btnMzUndo').click();
    pos = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: MazeGlobal }).ActiveThinkingGame.player);
    expect(pos).toEqual(fullPath[0]);

    for (let i = 0; i < fullPath.length - 1; i++) {
      await clickStep(fullPath[i], fullPath[i + 1]);
    }

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
