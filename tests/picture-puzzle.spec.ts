import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface PicturePiece {
  correctIdx: number;
  dataUrl: string;
}

interface PicturePuzzleGlobal {
  pieces: PicturePiece[];
  moves: number;
  solved: boolean;
  config: { cols: number; rows: number };
  render: () => void;
}

test.describe('Picture Puzzle — games/picture-puzzle.html', () => {
  test('loads cleanly on Level 1 and Level 10 with LTR grid order, reference preview, no overflow, and pause/resume', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const [lvl, expectedCount] of [[1, 4], [10, 30]] as const) {
      await openGameAndStart(page, '/games/picture-puzzle.html', lvl);
      await expect(page.locator('#ppGrid .pp-tile')).toHaveCount(expectedCount);
      await expect(page.locator('#ppPreviewImg')).toBeVisible();

      const gridDir = await page.evaluate(() => getComputedStyle(document.getElementById('ppGrid')!).direction);
      expect(gridDir).toBe('ltr');

      // Verify row-0 tiles render strictly left-to-right (no RTL image mirroring)
      const box0 = await page.locator('#ppGrid [data-idx="0"]').boundingBox();
      const box1 = await page.locator('#ppGrid [data-idx="1"]').boundingBox();
      expect(box0 && box1).toBeTruthy();
      expect(box0!.x).toBeLessThan(box1!.x);
      expect(box0!.width).toBeGreaterThanOrEqual(44);

      await assertNoHorizontalOverflow(page);
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('supports preview toggle, hint, swap, undo, and completes a Level 1 puzzle to results with Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/picture-puzzle.html', 1);

    // Toggle reference preview off and back on
    await page.locator('#btnPpTogglePreview').click();
    await expect(page.locator('#ppPreviewCard')).toHaveClass(/hidden/);
    await page.locator('#btnPpTogglePreview').click();
    await expect(page.locator('#ppPreviewCard')).not.toHaveClass(/hidden/);

    // Hint highlights 2 slots to swap
    await page.locator('#btnPpHint').click();
    await expect(page.locator('#ppGrid .pp-tile.hinted')).toHaveCount(2);

    // Set a deterministic 3-cycle order [1, 2, 0, 3] so swapping 0 & 1 never accidentally solves before Undo
    await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: PicturePuzzleGlobal }).ActiveThinkingGame;
      const byId = new Map(g.pieces.map(p => [p.correctIdx, p]));
      g.pieces = [byId.get(1)!, byId.get(2)!, byId.get(0)!, byId.get(3)!];
      g.moves = 0;
      g.solved = false;
      g.render();
    });

    // Perform a swap via UI clicks and then undo it
    const beforeSwap = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: PicturePuzzleGlobal }).ActiveThinkingGame.pieces.map(p => p.correctIdx)
    );
    await page.locator('#ppGrid [data-idx="0"]').click();
    await page.locator('#ppGrid [data-idx="1"]').click();
    const afterSwap = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: PicturePuzzleGlobal }).ActiveThinkingGame.pieces.map(p => p.correctIdx)
    );
    expect(afterSwap[0]).toBe(beforeSwap[1]);
    expect(afterSwap[1]).toBe(beforeSwap[0]);

    await page.locator('#btnPpUndo').click();
    const afterUndo = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: PicturePuzzleGlobal }).ActiveThinkingGame.pieces.map(p => p.correctIdx)
    );
    expect(afterUndo).toEqual(beforeSwap);

    // Solve the 4-piece puzzle via real UI clicks
    for (let step = 0; step < 6; step++) {
      const swapPair = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: PicturePuzzleGlobal }).ActiveThinkingGame;
        const wrong = g.pieces.findIndex((p, i) => p.correctIdx !== i);
        if (wrong === -1) return null;
        return [wrong, g.pieces[wrong].correctIdx];
      });
      if (!swapPair) break;
      await page.locator(`#ppGrid [data-idx="${swapPair[0]}"]`).click();
      await page.locator(`#ppGrid [data-idx="${swapPair[1]}"]`).click();
    }

    await expect(page.locator('#ppGrid')).toHaveClass(/solved/);
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });

    // Play Again resets cleanly
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);
    const movesAfterReset = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: PicturePuzzleGlobal }).ActiveThinkingGame.moves
    );
    expect(movesAfterReset).toBe(0);

    errTracker.expectNoErrors();
  });
});
