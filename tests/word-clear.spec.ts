import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface WordClearGlobal {
  board: string[][];
  foundWords: string[];
  ended: boolean;
  config: { size: number; targetWords: number };
  findAvailableWord: () => { word: string; cells: [number, number][] } | null;
}

test.describe('Word Clear — games/word-clear.html', () => {
  test('loads cleanly on Level 1 and Level 10 in Hebrew RTL with available dictionary words and no overflow', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const [lvl, sz] of [[1, 4], [10, 7]] as const) {
      await openGameAndStart(page, '/games/word-clear.html', lvl);
      await expect(page.locator('#wcGrid .wc-cell')).toHaveCount(sz * sz);

      const info = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: WordClearGlobal }).ActiveThinkingGame;
        return {
          dir: getComputedStyle(document.getElementById('wcGrid')!).direction,
          hasWord: g.findAvailableWord() !== null
        };
      });
      expect(info).toEqual({ dir: 'rtl', hasWord: true });

      // Hebrew RTL: column 0 sits to the RIGHT of column 1
      const c0 = await page.locator('#wcGrid [data-r="0"][data-c="0"]').boundingBox();
      const c1 = await page.locator('#wcGrid [data-r="0"][data-c="1"]').boundingBox();
      expect(c0!.x).toBeGreaterThan(c1!.x);

      await assertNoHorizontalOverflow(page);
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('supports hint, letter selection, clearing, gravity refill without deadlock, and completes Level 1 to results', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/word-clear.html', 1);

    // Hint highlights a valid word on the board
    await page.locator('#btnWcHint').click();
    const hintCount = await page.locator('#wcGrid .wc-cell.hinted').count();
    expect(hintCount).toBeGreaterThanOrEqual(2);

    // Complete all 3 target words via real UI letter clicks + submit
    for (let step = 0; step < 5; step++) {
      const done = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: WordClearGlobal }).ActiveThinkingGame.ended);
      if (done) break;
      const avail = await page.evaluate(() =>
        (window as unknown as { ActiveThinkingGame: WordClearGlobal }).ActiveThinkingGame.findAvailableWord()
      );
      expect(avail, 'Board must never deadlock before targetWords reached').not.toBeNull();
      for (const [r, c] of avail!.cells) {
        await page.locator(`#wcGrid [data-r="${r}"][data-c="${c}"]`).click();
      }
      await page.locator('#btnWcSubmit').click();
    }

    await expect(page.locator('#wcFoundList .wc-found-chip')).toHaveCount(3);
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
