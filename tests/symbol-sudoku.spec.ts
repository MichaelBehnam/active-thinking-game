import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface SudokuGlobal {
  board: number[][];
  solution: number[][];
  given: boolean[][];
  mistakes: number;
  solved: boolean;
  config: { size: number; boxR: number; boxC: number };
  countSolutions: () => number;
}

test.describe('Symbol Sudoku — games/symbol-sudoku.html', () => {
  test('generates strictly unique-solution grids on Level 1 (4x4) and Level 10 (6x6) with LTR layout and no overflow', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const [lvl, sz] of [[1, 4], [10, 6]] as const) {
      await openGameAndStart(page, '/games/symbol-sudoku.html', lvl);
      await expect(page.locator('#suGrid .su-cell')).toHaveCount(sz * sz);

      const info = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: SudokuGlobal }).ActiveThinkingGame;
        return {
          dir: getComputedStyle(document.getElementById('suGrid')!).direction,
          solutions: g.countSolutions(),
          blanks: g.board.flat().filter(v => v === -1).length
        };
      });
      expect(info.dir).toBe('ltr');
      expect(info.solutions).toBe(1);
      expect(info.blanks).toBeGreaterThan(0);

      // Verify row-0 columns flow strictly left-to-right
      const c0 = await page.locator('#suGrid [data-r="0"][data-c="0"]').boundingBox();
      const c1 = await page.locator('#suGrid [data-r="0"][data-c="1"]').boundingBox();
      expect(c0!.x).toBeLessThan(c1!.x);

      await assertNoHorizontalOverflow(page);
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('flags conflicts in real time, supports undo and hint, and completes Level 1 to results with Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/symbol-sudoku.html', 1);

    // Find first empty cell and an existing value in the same row to deliberately trigger a conflict
    const conflictTarget = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: SudokuGlobal }).ActiveThinkingGame;
      for (let r = 0; r < g.config.size; r++) {
        const emptyC = g.board[r].findIndex(v => v === -1);
        const existingVal = g.board[r].find(v => v !== -1);
        if (emptyC >= 0 && existingVal !== undefined && existingVal >= 0) {
          return { r, c: emptyC, dupVal: existingVal };
        }
      }
      return null;
    });
    expect(conflictTarget).not.toBeNull();

    await page.locator(`#suGrid [data-r="${conflictTarget!.r}"][data-c="${conflictTarget!.c}"]`).click();
    await page.locator(`#suPal [data-val="${conflictTarget!.dupVal}"]`).click();
    await expect(page.locator(`#suGrid [data-r="${conflictTarget!.r}"][data-c="${conflictTarget!.c}"]`)).toHaveClass(/conflict/);

    // Undo clears the conflicting placement
    await page.locator('#btnSuUndo').click();
    await expect(page.locator(`#suGrid [data-r="${conflictTarget!.r}"][data-c="${conflictTarget!.c}"]`)).not.toHaveClass(/conflict/);

    // Complete remaining empty cells using UI selection + palette (and Hint on one cell)
    await page.locator('#btnSuHint').click();
    for (let step = 0; step < 16; step++) {
      const nextCell = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: SudokuGlobal }).ActiveThinkingGame;
        for (let r = 0; r < g.config.size; r++) {
          for (let c = 0; c < g.config.size; c++) {
            if (g.board[r][c] === -1) return { r, c, val: g.solution[r][c] };
          }
        }
        return null;
      });
      if (!nextCell) break;
      await page.locator(`#suGrid [data-r="${nextCell.r}"][data-c="${nextCell.c}"]`).click();
      await page.locator(`#suPal [data-val="${nextCell.val}"]`).click();
    }

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
