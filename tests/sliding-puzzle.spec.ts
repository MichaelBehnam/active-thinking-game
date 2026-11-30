import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface SlidingPuzzleGlobal {
  board: number[];
  moves: number;
  solved: boolean;
  config: { size: number; shuffles: number };
  isSolvable: (board?: number[], size?: number) => boolean;
  render: () => void;
}

test.describe('Sliding Puzzle — games/sliding-puzzle.html', () => {
  test('loads cleanly across sizes (3x3, 4x4, 5x5) with LTR tile order, guaranteed solvability, and no overflow', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const [lvl, expectedSize] of [[1, 3], [5, 4], [10, 5]] as const) {
      await openGameAndStart(page, '/games/sliding-puzzle.html', lvl);
      await expect(page.locator('#spGrid .sp-tile')).toHaveCount(expectedSize * expectedSize);

      const info = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: SlidingPuzzleGlobal }).ActiveThinkingGame;
        const dir = getComputedStyle(document.getElementById('spGrid')!).direction;
        const alreadySolved = g.board.every((v, i) => v === (i + 1) % g.board.length);
        return {
          dir,
          solvable: g.isSolvable(),
          alreadySolved,
          size: g.config.size
        };
      });
      expect(info).toEqual({
        dir: 'ltr',
        solvable: true,
        alreadySolved: false,
        size: expectedSize
      });

      // Verify bounding boxes flow strictly left-to-right on row 0
      const box0 = await page.locator('#spGrid [data-idx="0"]').boundingBox();
      const box1 = await page.locator('#spGrid [data-idx="1"]').boundingBox();
      const box2 = await page.locator('#spGrid [data-idx="2"]').boundingBox();
      expect(box0 && box1 && box2).toBeTruthy();
      expect(box0!.x).toBeLessThan(box1!.x);
      expect(box1!.x).toBeLessThan(box2!.x);

      await assertNoHorizontalOverflow(page);
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('supports single slide, multi-tile row slide, arrow keys, hint, undo, and completes to results', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/sliding-puzzle.html', 1);

    // Set a deterministic 2-move board: [1,2,3, 4,5,6, 0,7,8]
    await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: SlidingPuzzleGlobal }).ActiveThinkingGame;
      g.board = [1, 2, 3, 4, 5, 6, 0, 7, 8];
      g.moves = 0;
      g.solved = false;
      g.render();
    });

    // Verify solved-order tiles 1, 2, 3 are visually left-to-right
    const b1 = await page.locator('#spGrid [data-val="1"]').boundingBox();
    const b2 = await page.locator('#spGrid [data-val="2"]').boundingBox();
    const b3 = await page.locator('#spGrid [data-val="3"]').boundingBox();
    expect(b1!.x).toBeLessThan(b2!.x);
    expect(b2!.x).toBeLessThan(b3!.x);

    // Hint on [1,2,3,4,5,6,0,7,8] should highlight tile 7 (idx 7) via BFS
    await page.locator('#btnSpHint').click();
    await expect(page.locator('#spGrid [data-idx="7"]')).toHaveClass(/hinted/);

    // Slide single tile 7 via ArrowLeft key -> [1,2,3,4,5,6,7,0,8]
    await page.keyboard.press('ArrowLeft');
    let board = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: SlidingPuzzleGlobal }).ActiveThinkingGame.board);
    expect(board).toEqual([1, 2, 3, 4, 5, 6, 7, 0, 8]);

    // Undo restores [1,2,3,4,5,6,0,7,8]
    await page.locator('#btnSpUndo').click();
    board = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: SlidingPuzzleGlobal }).ActiveThinkingGame.board);
    expect(board).toEqual([1, 2, 3, 4, 5, 6, 0, 7, 8]);

    // Multi-tile row slide: clicking tile 8 (idx 8) slides BOTH 7 and 8 left, solving the puzzle!
    await page.locator('#spGrid [data-idx="8"]').click();
    board = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: SlidingPuzzleGlobal }).ActiveThinkingGame.board);
    expect(board).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 0]);

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await expect(page.locator('#resAccuracy')).toHaveText('100%');

    // Play Again resets cleanly
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);
    const afterReset = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: SlidingPuzzleGlobal }).ActiveThinkingGame.moves);
    expect(afterReset).toBe(0);

    errTracker.expectNoErrors();
  });
});
