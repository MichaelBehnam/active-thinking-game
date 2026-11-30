import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface AnimalPiece {
  correctIdx: number;
  dataUrl: string;
  rot: number;
}

interface AnimalJigsawGlobal {
  pieces: AnimalPiece[];
  moves: number;
  solved: boolean;
  rotateMode: boolean;
  config: { cols: number; rows: number; rotate: boolean };
  render: () => void;
}

test.describe('Animal Jigsaw — games/animal-jigsaw.html', () => {
  test('loads cleanly on Level 1 and Level 7 (rectangular + rotate) with LTR grid order, preview, and no overflow', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const [lvl, expectedCount] of [[1, 4], [7, 20]] as const) {
      await openGameAndStart(page, '/games/animal-jigsaw.html', lvl);
      await expect(page.locator('#ajGrid .aj-tile')).toHaveCount(expectedCount);
      await expect(page.locator('#ajPreviewImg')).toBeVisible();

      const gridDir = await page.evaluate(() => getComputedStyle(document.getElementById('ajGrid')!).direction);
      expect(gridDir).toBe('ltr');

      // Row 0 tiles must flow strictly left-to-right (no mirrored split-face gap!)
      const box0 = await page.locator('#ajGrid [data-idx="0"]').boundingBox();
      const box1 = await page.locator('#ajGrid [data-idx="1"]').boundingBox();
      expect(box0 && box1).toBeTruthy();
      expect(box0!.x).toBeLessThan(box1!.x);
      // Every tile must be an exact square so 90-degree rotation never distorts
      expect(Math.abs(box0!.width - box0!.height)).toBeLessThanOrEqual(1);

      await assertNoHorizontalOverflow(page);
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('supports rotation mode on Level 6, hint, undo, and completes Level 1 to results with Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    // Level 6: verify rotate mode rotates piece by 90 degrees and undo reverses it
    await openGameAndStart(page, '/games/animal-jigsaw.html', 6);
    await expect(page.locator('#btnAjMode')).toBeVisible();
    await page.locator('#btnAjMode').click();

    const rotBefore = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: AnimalJigsawGlobal }).ActiveThinkingGame.pieces[0].rot
    );
    await page.locator('#ajGrid [data-idx="0"]').click();
    const rotAfter = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: AnimalJigsawGlobal }).ActiveThinkingGame.pieces[0].rot
    );
    expect(rotAfter).toBe((rotBefore + 90) % 360);

    await page.locator('#btnAjUndo').click();
    const rotUndo = await page.evaluate(() =>
      (window as unknown as { ActiveThinkingGame: AnimalJigsawGlobal }).ActiveThinkingGame.pieces[0].rot
    );
    expect(rotUndo).toBe(rotBefore);

    // Level 1: toggle preview, trigger step hint, solve all 4 pieces via clicks
    await openGameAndStart(page, '/games/animal-jigsaw.html', 1);
    await page.locator('#btnAjHint').click();
    await expect(page.locator('#ajHintBox')).toHaveClass(/hidden/);
    await page.locator('#btnAjHint').click();
    await expect(page.locator('#ajHintBox')).not.toHaveClass(/hidden/);

    await page.locator('#btnAjStepHint').click();
    await expect(page.locator('#ajGrid .aj-tile.hinted')).toHaveCount(2);

    for (let step = 0; step < 6; step++) {
      const pair = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: AnimalJigsawGlobal }).ActiveThinkingGame;
        const wrong = g.pieces.findIndex((p, i) => p.correctIdx !== i);
        if (wrong === -1) return null;
        return [wrong, g.pieces[wrong].correctIdx];
      });
      if (!pair) break;
      await page.locator(`#ajGrid [data-idx="${pair[0]}"]`).click();
      await page.locator(`#ajGrid [data-idx="${pair[1]}"]`).click();
    }

    await expect(page.locator('#ajGrid')).toHaveClass(/solved/);
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });

    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);
    errTracker.expectNoErrors();
  });
});
