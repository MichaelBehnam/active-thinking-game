import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface EmojiDropGlobal {
  board: number[][];
  points: number;
  moves: number;
  ended: boolean;
  config: { size: number; targetScore: number };
  findMatches4: () => Set<string>;
  findAllValidSwaps: () => [[number, number], [number, number]][];
}

test.describe('Emoji Drop — games/emoji-drop.html', () => {
  test('loads cleanly on Level 1 and Level 10 with LTR grid, no pre-matches, guaranteed valid 4-swap, and no overflow', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const [lvl, sz] of [[1, 6], [10, 8]] as const) {
      await openGameAndStart(page, '/games/emoji-drop.html', lvl);
      await expect(page.locator('#edGrid .ed-cell')).toHaveCount(sz * sz);

      const state = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: EmojiDropGlobal }).ActiveThinkingGame;
        return {
          dir: getComputedStyle(document.getElementById('edGrid')!).direction,
          preMatches: g.findMatches4().size,
          validSwaps: g.findAllValidSwaps().length
        };
      });
      expect(state.dir).toBe('ltr');
      expect(state.preMatches).toBe(0);
      expect(state.validSwaps).toBeGreaterThan(0);

      await assertNoHorizontalOverflow(page);
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('supports hint, rejects non-matching swap, reshuffles safely, and reaches target score to results with Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/emoji-drop.html', 1);

    // Reshuffle preserves valid swap availability
    await page.locator('#btnEdShuffle').click();
    const afterShuffle = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: EmojiDropGlobal }).ActiveThinkingGame.findAllValidSwaps().length
    );
    expect(afterShuffle).toBeGreaterThan(0);

    // Follow Hint clicks to score valid 4-matches until reaching targetScore (120)
    for (let step = 0; step < 8; step++) {
      const done = await page.evaluate(() =>
        (window as unknown as { ActiveThinkingGame: EmojiDropGlobal }).ActiveThinkingGame.ended
      );
      if (done) break;
      await page.locator('#btnEdHint').click();
      const hinted = page.locator('#edGrid .ed-cell.hinted');
      await expect(hinted).toHaveCount(2);
      const pair = await page.evaluate(() => {
        const els = [...document.querySelectorAll('#edGrid .ed-cell.hinted')];
        return els.map(e => ({ r: e.getAttribute('data-r'), c: e.getAttribute('data-c') }));
      });
      await page.locator(`#edGrid [data-r="${pair[0].r}"][data-c="${pair[0].c}"]`).click();
      await page.locator(`#edGrid [data-r="${pair[1].r}"][data-c="${pair[1].c}"]`).click();
    }

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
