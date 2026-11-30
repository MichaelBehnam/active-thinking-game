import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface BgMove {
  from: number | 'bar';
  to: number | 'off';
  die: number;
}

interface BackgammonGlobal {
  pts: number[];
  barP: number;
  barAI: number;
  offP: number;
  offAI: number;
  dice: number[];
  rolledDice: number[];
  turn: 'P' | 'AI';
  selectedFrom: number | 'bar' | null;
  ended: boolean;
  won: boolean;
  getLegalMoves: (side: 'P' | 'AI', diceArr: number[]) => BgMove[];
  render: () => void;
}

test.describe('Backgammon — games/backgammon.html', () => {
  test('loads cleanly with 15v15 standard setup, LTR triangular board, no overflow, and pause/resume', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/backgammon.html', 1);

    await expect(page.locator('#bgBoard .bg-pt')).toHaveCount(24);
    await expect(page.locator('#bgBoard .bg-bar')).toHaveCount(2);

    const setup = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: BackgammonGlobal }).ActiveThinkingGame;
      const pCount = g.pts.filter(v => v > 0).reduce((a, b) => a + b, 0);
      const aiCount = g.pts.filter(v => v < 0).reduce((a, b) => a - b, 0);
      return {
        dir: getComputedStyle(document.getElementById('bgBoard')!).direction,
        pCount,
        aiCount
      };
    });
    expect(setup).toEqual({ dir: 'ltr', pCount: 15, aiCount: 15 });

    // Top row flows left-to-right: point 13 (idx 12) is left of point 24 (idx 23)
    const pt13 = await page.locator('#bgBoard [data-pt="12"]').boundingBox();
    const pt24 = await page.locator('#bgBoard [data-pt="23"]').boundingBox();
    expect(pt13 && pt24).toBeTruthy();
    expect(pt13!.x).toBeLessThan(pt24!.x);

    await assertNoHorizontalOverflow(page);
    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('enforces official Backgammon rules: bearing-off overshoot, larger-die rule, hitting to bar, hint, and undo', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/backgammon.html', 1);

    const ruleResults = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: BackgammonGlobal }).ActiveThinkingGame;

      // 1. Bearing-off overshoot rule:
      // Player has 1 checker on point 5 (idx 4) and 1 on point 2 (idx 1), dice = [4]
      // idx 4 -> idx 0 (point 5 to point 1) is legal; idx 1 bearing off with 4 MUST be FORBIDDEN because idx 4 is higher!
      g.pts = Array(24).fill(0);
      g.barP = 0; g.barAI = 0; g.offP = 13; g.offAI = 0;
      g.pts[4] = 1;
      g.pts[1] = 1;
      const movesWithHigher = g.getLegalMoves('P', [4]);
      const illegalOvershoot = movesWithHigher.some(m => m.from === 1 && m.to === 'off');

      // Now remove idx 4 so idx 1 IS the highest home checker -> overshoot bear-off with 4 IS allowed!
      g.pts[4] = 0;
      g.offP = 14;
      const movesHighest = g.getLegalMoves('P', [4]);
      const legalOvershoot = movesHighest.some(m => m.from === 1 && m.to === 'off');

      // 2. Larger-die rule: only 1 checker on idx 10, dice [5, 2];
      // idx 5 is open, idx 8 is open, but idx 3 (10-5-2) is blocked by 2 AI checkers -> only 1 die playable -> MUST play 5!
      g.pts = Array(24).fill(0);
      g.offP = 14;
      g.pts[10] = 1;
      g.pts[3] = -2;
      const largerDieMoves = g.getLegalMoves('P', [5, 2]);
      const onlyPlaysLarger = largerDieMoves.length === 1 && largerDieMoves[0].die === 5;

      // 3. Bar priority: player on bar cannot move board checkers until re-entering
      g.pts = Array(24).fill(0);
      g.barP = 1;
      g.pts[5] = 2;
      const barMoves = g.getLegalMoves('P', [3]);
      const onlyBarEntry = barMoves.length === 1 && barMoves[0].from === 'bar' && barMoves[0].to === 21;

      return { illegalOvershoot, legalOvershoot, onlyPlaysLarger, onlyBarEntry };
    });

    expect(ruleResults).toEqual({
      illegalOvershoot: false,
      legalOvershoot: true,
      onlyPlaysLarger: true,
      onlyBarEntry: true
    });

    // Roll via UI, verify visual pip dice appear, use Hint, play 1 die, then Undo
    await openGameAndStart(page, '/games/backgammon.html', 1);
    await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: BackgammonGlobal }).ActiveThinkingGame;
      g.dice = [3, 1];
      g.rolledDice = [3, 1];
      g.turn = 'P';
      g.render();
    });
    await expect(page.locator('#bgDice .bg-die')).toHaveCount(2);

    // Hint selects a legal move
    await page.locator('#btnBgHint').click();
    await expect(page.locator('#bgBoard .bg-pt.hinted')).toHaveCount(2);

    // Play point 8 -> point 5 (idx 7 -> idx 4 with die 3), then Undo restores dice [3, 1]
    await page.locator('#bgBoard [data-pt="7"]').click();
    await page.locator('#bgBoard [data-pt="4"]').click();
    const afterOne = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: BackgammonGlobal }).ActiveThinkingGame;
      return { dice: g.dice, pt7: g.pts[7], pt4: g.pts[4] };
    });
    expect(afterOne).toEqual({ dice: [1], pt7: 2, pt4: 1 });

    await page.locator('#btnBgUndo').click();
    const afterUndo = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: BackgammonGlobal }).ActiveThinkingGame;
      return { dice: g.dice, pt7: g.pts[7], pt4: g.pts[4] };
    });
    expect(afterUndo).toEqual({ dice: [3, 1], pt7: 3, pt4: 0 });

    errTracker.expectNoErrors();
  });

  test('bears off final checker to win and transitions cleanly to results with Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/backgammon.html', 1);

    await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: BackgammonGlobal }).ActiveThinkingGame;
      g.pts = Array(24).fill(0);
      g.barP = 0; g.barAI = 0;
      g.offP = 14; g.offAI = 10;
      g.pts[2] = 1;   // Player's final checker on point 3
      g.pts[20] = -5; // AI checkers remaining
      g.dice = [3, 2];
      g.rolledDice = [3, 2];
      g.turn = 'P';
      g.selectedFrom = null;
      g.render();
    });

    await page.locator('#bgBoard [data-pt="2"]').click();
    await expect(page.locator('#btnBgBear')).toBeVisible();
    await page.locator('#btnBgBear').click();

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    const resetOff = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: BackgammonGlobal }).ActiveThinkingGame.offP
    );
    expect(resetOff).toBe(0);

    errTracker.expectNoErrors();
  });
});
