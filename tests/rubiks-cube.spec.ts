import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface RubiksCubeGlobal {
  moves: number;
  solved: boolean;
  solveStack: string[];
  yaw: number;
  pitch: number;
  isSolved: () => boolean;
  validateOuterStickers: () => boolean;
}

test.describe("Rubik's Cube — games/rubiks-cube.html", () => {
  test('loads cleanly with valid non-solved scramble and preserves outer-sticker integrity across all 12 face rotations', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const lvl of [1, 10]) {
      await openGameAndStart(page, '/games/rubiks-cube.html', lvl);
      await expect(page.locator('#rcBtns .rc-move-btn')).toHaveCount(12);

      const initState = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: RubiksCubeGlobal }).ActiveThinkingGame;
        return {
          solved: g.isSolved(),
          validStickers: g.validateOuterStickers(),
          hasSolvePath: g.solveStack.length > 0
        };
      });
      expect(initState).toEqual({ solved: false, validStickers: true, hasSolvePath: true });
      await assertNoHorizontalOverflow(page);
    }

    // Apply all 12 face moves sequentially and verify ZERO sticker leaks / holes after every rotation
    await openGameAndStart(page, '/games/rubiks-cube.html', 1);
    const allMoves = ['U', "U'", 'D', "D'", 'F', "F'", 'B', "B'", 'R', "R'", 'L', "L'"];
    for (const moveId of allMoves) {
      await page.locator(`#rcBtns [data-move="${moveId}"]`).click();
      const valid = await page.evaluate(() =>
        (window as unknown as { ActiveThinkingGame: RubiksCubeGlobal }).ActiveThinkingGame.validateOuterStickers()
      );
      expect(valid, `Outer sticker integrity broken after move ${moveId}`).toBe(true);
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('supports camera view buttons, undo, exact-path hint, and completes Level 1 to results with Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/rubiks-cube.html', 1);

    // Camera view rotation + reset
    const yaw0 = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: RubiksCubeGlobal }).ActiveThinkingGame.yaw);
    await page.locator('#btnRcViewRight').click();
    const yaw1 = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: RubiksCubeGlobal }).ActiveThinkingGame.yaw);
    expect(yaw1).not.toBeCloseTo(yaw0, 2);
    await page.locator('#btnRcViewReset').click();
    const yaw2 = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: RubiksCubeGlobal }).ActiveThinkingGame.yaw);
    expect(yaw2).toBeCloseTo(yaw0, 2);

    // Make an extra move then Undo it
    await page.locator('#rcBtns [data-move="F"]').click();
    let moves = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: RubiksCubeGlobal }).ActiveThinkingGame.moves);
    expect(moves).toBe(1);
    await page.locator('#btnRcUndo').click();
    moves = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: RubiksCubeGlobal }).ActiveThinkingGame.moves);
    expect(moves).toBe(0);

    // Follow Hint clicks step by step to solve the Level 1 cube cleanly via UI
    for (let step = 0; step < 6; step++) {
      const done = await page.evaluate(() => (window as unknown as { ActiveThinkingGame: RubiksCubeGlobal }).ActiveThinkingGame.solved);
      if (done) break;
      await page.locator('#btnRcHint').click();
      await expect(page.locator('#rcBtns .rc-move-btn.hinted')).toHaveCount(1);
      await page.locator('#rcBtns .rc-move-btn.hinted').click();
    }

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
