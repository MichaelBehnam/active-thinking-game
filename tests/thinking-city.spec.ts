import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface ThinkingCityGlobal {
  pos: number;
  cash: number;
  turns: number;
  ended: boolean;
  pendingAction: { sq: { name: string; type: string; price: number }; ch: { ans: string; opts: string[] }; mode: string } | null;
  squares: { name: string; type: string; owned: boolean }[];
}

test.describe('Thinking City — games/thinking-city.html', () => {
  test('loads cleanly on Level 1 and Level 10 with 16 Monopoly squares, 3D die, no overflow, and pause/resume', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const lvl of [1, 10]) {
      await openGameAndStart(page, '/games/thinking-city.html', lvl);
      await expect(page.locator('#tcBoard .tc-sq')).toHaveCount(16);
      await expect(page.locator('#tcBoard [data-sq="0"]')).toHaveClass(/here/);
      await expect(page.locator('#tcDie')).toBeVisible();
      await assertNoHorizontalOverflow(page);
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('rolls die, displays LTR-isolated math challenges with 4 unique options, buys properties, and completes to results', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/thinking-city.html', 1);

    let sawChallenge = false;
    for (let step = 0; step < 12; step++) {
      const done = await page.evaluate(() =>
        (window as unknown as { ActiveThinkingGame: ThinkingCityGlobal }).ActiveThinkingGame.ended
      );
      if (done) break;

      await page.locator('#btnTcRoll').click();
      const pending = await page.evaluate(() =>
        (window as unknown as { ActiveThinkingGame: ThinkingCityGlobal }).ActiveThinkingGame.pendingAction
      );

      if (pending) {
        sawChallenge = true;
        await expect(page.locator('#tcChallenge')).toHaveClass(/active/);
        // Verify math expression is strictly LTR-isolated
        const mathDir = await page.evaluate(() => {
          const el = document.querySelector('#tcQ .ltr-math');
          return el ? getComputedStyle(el).direction : null;
        });
        expect(mathDir).toBe('ltr');

        // Verify all 4 answer options are strictly unique
        expect(new Set(pending.ch.opts).size).toBe(4);
        await expect(page.locator('#tcOpts button')).toHaveCount(4);

        // Answer correctly via UI click
        await page.locator(`#tcOpts [data-opt="${pending.ch.ans}"]`).click();
      }
    }

    expect(sawChallenge).toBe(true);
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });

    // Play Again resets cleanly
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);
    const afterReset = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ThinkingCityGlobal }).ActiveThinkingGame;
      return { pos: g.pos, turns: g.turns, owned: g.squares.filter(s => s.owned).length };
    });
    expect(afterReset).toEqual({ pos: 0, turns: 0, owned: 0 });

    errTracker.expectNoErrors();
  });
});
