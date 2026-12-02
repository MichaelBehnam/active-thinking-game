import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface TowerMove {
  from: number;
  to: number;
}

interface TowerOfLondonGlobal {
  id: string;
  skills: string[];
  level: number;
  round: number;
  totalRounds: number;
  pegs: string[][];
  startPegs: string[][];
  goal: string[][];
  capacities: number[];
  moves: number;
  minMoves: number;
  selectedPeg: number | null;
  hintsUsed: number;
  isPaused: boolean;
  sessionPuzzles: Array<{ start: string[][]; goal: string[][]; minMoves: number }>;
  getOptimalNextMove: () => TowerMove | null;
  solveMinMoves: (start: string[][], goal: string[][], caps: number[]) => number;
}

test.describe('Tower of London (מגדלי התכנון) — games/tower-of-london.html', () => {
  test('generates exact-BFS puzzles for L1 (2), L5 (5), L10 (7) with LTR pegs, >=48px targets, xlarge + high contrast zero overflow, and Pause/Resume', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    const expectedByLevel: Record<number, { minMoves: number; caps: number[]; ballCount: number }> = {
      1:  { minMoves: 2, caps: [3, 2, 1], ballCount: 3 },
      5:  { minMoves: 5, caps: [3, 2, 1], ballCount: 3 },
      10: { minMoves: 7, caps: [4, 3, 2], ballCount: 4 }
    };

    for (const lvl of [1, 5, 10]) {
      await openGameAndStart(page, '/games/tower-of-london.html', lvl);
      await expect(page.locator('#tolPlayBoard .tol-peg-btn')).toHaveCount(3);
      await expect(page.locator('#tolGoalBoard .tol-goal-peg')).toHaveCount(3);

      const info = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame;
        const playDir = getComputedStyle(document.getElementById('tolPlayBoard')!).direction;
        const goalDir = getComputedStyle(document.getElementById('tolGoalBoard')!).direction;
        const pegRects = Array.from(document.querySelectorAll('#tolPlayBoard .tol-peg-btn')).map((el) =>
          el.getBoundingClientRect()
        );

        const roundChecks = g.sessionPuzzles.map((p) => {
          const solvedDist = g.solveMinMoves(p.start, p.goal, g.capacities);
          const startKey = p.start.map((x) => x.join(',')).join('|');
          const goalKey = p.goal.map((x) => x.join(',')).join('|');
          return {
            minMoves: p.minMoves,
            bfsDist: solvedDist,
            notEqual: startKey !== goalKey,
            sig: startKey + '->' + goalKey
          };
        });

        const totalBalls = g.pegs.reduce((acc, p) => acc + p.length, 0);

        return {
          id: g.id,
          skills: g.skills,
          level: g.level,
          round: g.round,
          totalRounds: g.totalRounds,
          capacities: g.capacities,
          minMoves: g.minMoves,
          totalBalls,
          playDir,
          goalDir,
          pegXs: pegRects.map((r) => r.x),
          minPegW: Math.min(...pegRects.map((r) => r.width)),
          minPegH: Math.min(...pegRects.map((r) => r.height)),
          roundChecks,
          uniqueRounds: new Set(roundChecks.map((r) => r.sig)).size
        };
      });

      const exp = expectedByLevel[lvl];
      expect(info.id).toBe('tower-of-london');
      expect(info.skills).toEqual(['problemSolving', 'flexibility']);
      expect(info.level).toBe(lvl);
      expect(info.round).toBe(1);
      expect(info.totalRounds).toBe(3);
      expect(info.capacities).toEqual(exp.caps);
      expect(info.minMoves).toBe(exp.minMoves);
      expect(info.totalBalls).toBe(exp.ballCount);
      expect(info.playDir).toBe('ltr');
      expect(info.goalDir).toBe('ltr');
      expect(info.pegXs[0]).toBeLessThan(info.pegXs[1]);
      expect(info.pegXs[1]).toBeLessThan(info.pegXs[2]);
      expect(info.minPegW).toBeGreaterThanOrEqual(48);
      expect(info.minPegH).toBeGreaterThanOrEqual(48);
      expect(info.uniqueRounds).toBe(3);

      for (const rc of info.roundChecks) {
        expect(rc.notEqual).toBe(true);
        expect(rc.minMoves).toBe(exp.minMoves);
        expect(rc.bfsDist).toBe(exp.minMoves);
      }

      await assertNoHorizontalOverflow(page);
    }

    // Verify xlarge font + high contrast comfort controls keep zero horizontal overflow
    const mobileToggle = page.locator('#atPlayerMobileToggle');
    if (await mobileToggle.isVisible()) {
      const expanded = await mobileToggle.getAttribute('aria-expanded');
      if (expanded !== 'true') await mobileToggle.click();
    }
    await page.locator('[data-at-font="xlarge"]').click();
    await page.locator('[data-at-contrast-toggle="true"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-font-size', 'xlarge');
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
    await assertNoHorizontalOverflow(page);

    // Reset comfort settings
    await page.locator('[data-at-font="normal"]').click();
    await page.locator('[data-at-contrast-toggle="true"]').click();
    if (await mobileToggle.isVisible()) {
      const expanded = await mobileToggle.getAttribute('aria-expanded');
      if (expanded === 'true') await mobileToggle.click();
    }

    await verifyPauseAndResume(page);
    await expect(page.locator('#tolPlayBoard [data-peg="0"]')).toBeEnabled();

    errTracker.expectNoErrors();
  });

  test('enforces peg capacity limits, supports same-peg cancel, Undo restoration, optimal Hint highlighting, Reset round, and keyboard shortcuts', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/tower-of-london.html', 2);

    // 1. Tap a non-empty peg -> lifts top ball; tap same peg -> puts back down with 0 moves
    const nonEmptyPeg = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame;
      return g.pegs.findIndex((p) => p.length > 0);
    });
    expect(nonEmptyPeg).toBeGreaterThanOrEqual(0);

    await page.locator(`#tolPlayBoard [data-peg="${nonEmptyPeg}"]`).click();
    await expect(page.locator(`#tolPlayBoard [data-peg="${nonEmptyPeg}"]`)).toHaveClass(/is-selected/);
    await expect(page.locator(`#tolPlayBoard [data-peg="${nonEmptyPeg}"] .tol-ball.lifted`)).toBeVisible();

    await page.locator(`#tolPlayBoard [data-peg="${nonEmptyPeg}"]`).click();
    await expect(page.locator(`#tolPlayBoard [data-peg="${nonEmptyPeg}"]`)).not.toHaveClass(/is-selected/);
    const movesAfterCancel = await page.evaluate(
      () => (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame.moves
    );
    expect(movesAfterCancel).toBe(0);

    // 2. Enforce peg 3 capacity = 1: fill peg 2 (index 2) if empty, then try placing another ball onto peg 2
    const setupPeg3Info = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame;
      const srcForFill = g.pegs.findIndex((p, idx) => idx !== 2 && p.length > 0);
      return {
        peg2Count: g.pegs[2].length,
        srcForFill
      };
    });
    if (setupPeg3Info.peg2Count === 0) {
      await page.locator(`#tolPlayBoard [data-peg="${setupPeg3Info.srcForFill}"]`).click();
      await page.locator('#tolPlayBoard [data-peg="2"]').click();
    }

    // Now peg 2 has 1 ball (at capacity 1). Try moving another ball onto peg 2
    const otherSource = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame;
      return g.pegs.findIndex((p, idx) => idx !== 2 && p.length > 0);
    });
    expect(otherSource).toBeGreaterThanOrEqual(0);
    const movesBeforeFullAttempt = await page.evaluate(
      () => (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame.moves
    );

    await page.locator(`#tolPlayBoard [data-peg="${otherSource}"]`).click();
    await page.locator('#tolPlayBoard [data-peg="2"]').click();

    await expect(page.locator('#statusBanner')).toHaveClass(/warn/);
    await expect(page.locator('#statusBanner')).toContainText('העמוד מלא');
    const afterFullAttempt = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame;
      return { moves: g.moves, peg2Len: g.pegs[2].length, selectedPeg: g.selectedPeg };
    });
    expect(afterFullAttempt.moves).toBe(movesBeforeFullAttempt);
    expect(afterFullAttempt.peg2Len).toBe(1);
    expect(afterFullAttempt.selectedPeg).toBe(otherSource);

    // Cancel selection cleanly via Escape
    await page.keyboard.press('Escape');

    // 3. Ensure at least 1 move has been made before testing Reset Round
    const legalMoveForReset = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame;
      if (g.moves > 0) return null;
      return g.getOptimalNextMove();
    });
    if (legalMoveForReset) {
      await page.locator(`#tolPlayBoard [data-peg="${legalMoveForReset.from}"]`).click();
      await page.locator(`#tolPlayBoard [data-peg="${legalMoveForReset.to}"]`).click();
    }

    // Reset Round restores exact startPegs & moves = 0
    await page.locator('#btnResetRound').click();
    const afterReset = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame;
      return {
        moves: g.moves,
        matchesStart: JSON.stringify(g.pegs) === JSON.stringify(g.startPegs)
      };
    });
    expect(afterReset.moves).toBe(0);
    expect(afterReset.matchesStart).toBe(true);

    // 4. Hint highlights optimal (from -> to) pegs and explains in #statusBanner
    await page.locator('#btnHint').click();
    const optHint = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame;
      return { opt: g.getOptimalNextMove(), hintsUsed: g.hintsUsed };
    });
    expect(optHint.opt).not.toBeNull();
    expect(optHint.hintsUsed).toBe(1);
    await expect(page.locator(`#tolPlayBoard [data-peg="${optHint.opt!.from}"]`)).toHaveClass(/hint-from/);
    await expect(page.locator(`#tolPlayBoard [data-peg="${optHint.opt!.to}"]`)).toHaveClass(/hint-to/);
    await expect(page.locator('#statusBanner')).toContainText(`עמוד ${optHint.opt!.from + 1}`);
    await expect(page.locator('#statusBanner')).toContainText(`עמוד ${optHint.opt!.to + 1}`);

    // 5. Execute that move via keyboard keys ('1'/'2'/'3') and Undo via #btnUndo and Ctrl+Z
    const pegsBeforeMove = await page.evaluate(
      () => JSON.stringify((window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame.pegs)
    );
    await page.keyboard.press(String(optHint.opt!.from + 1));
    await page.keyboard.press(String(optHint.opt!.to + 1));

    const pegsAfterMove = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame;
      return { pegs: JSON.stringify(g.pegs), moves: g.moves };
    });
    expect(pegsAfterMove.moves).toBe(1);
    expect(pegsAfterMove.pegs).not.toBe(pegsBeforeMove);

    await page.locator('#btnUndo').click();
    const afterUndo = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame;
      return { pegs: JSON.stringify(g.pegs), moves: g.moves };
    });
    expect(afterUndo.moves).toBe(0);
    expect(afterUndo.pegs).toBe(pegsBeforeMove);

    // Move again and undo via Ctrl+Z
    await page.keyboard.press(String(optHint.opt!.from + 1));
    await page.keyboard.press(String(optHint.opt!.to + 1));
    await page.keyboard.press('Control+z');
    const afterCtrlZ = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame;
      return { pegs: JSON.stringify(g.pegs), moves: g.moves };
    });
    expect(afterCtrlZ.moves).toBe(0);
    expect(afterCtrlZ.pegs).toBe(pegsBeforeMove);

    errTracker.expectNoErrors();
  });

  test('plays through all 3 rounds of Level 1 via optimal UI clicks to 100% results and advances to Level 2 on Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/tower-of-london.html', 1);

    for (let r = 1; r <= 3; r++) {
      await expect(page.locator('#hudStats')).toContainText(`שלב: ${r} / 3`);

      // Solve current round step by step using UI peg clicks following getOptimalNextMove()
      for (let step = 0; step < 10; step++) {
        const move = await page.evaluate(() => {
          const g = (window as unknown as { ActiveThinkingGame: TowerOfLondonGlobal }).ActiveThinkingGame;
          return g.getOptimalNextMove();
        });
        if (!move) break;

        await page.locator(`#tolPlayBoard [data-peg="${move.from}"]`).click();
        await page.locator(`#tolPlayBoard [data-peg="${move.to}"]`).click();
      }

      if (r < 3) {
        await expect(page.locator('#hudStats')).toContainText(`שלב: ${r + 1} / 3`, { timeout: 5000 });
      }
    }

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    const scoreText = await page.locator('#resScore').textContent();
    expect(Number(scoreText)).toBeGreaterThan(0);
    await expect(page.locator('#resAccuracy')).toHaveText('100%');
    await expect(page.locator('#resLevel')).toHaveText('1');

    // Play Again advances to Level 2 cleanly
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);
    await expect(page.locator('#headerLevelInfo')).toContainText('2');
    await expect(page.locator('#hudStats')).toContainText('רמה: 2');

    errTracker.expectNoErrors();
  });

  test('appears in index.html catalog under problemSolving filter and opens cleanly from search', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const counts = await page.evaluate(() => {
      const cat = (window as unknown as { ActiveThinkingCatalog?: Array<{ cat: string }> }).ActiveThinkingCatalog || [];
      return {
        total: cat.length,
        problemSolving: cat.filter((g) => g.cat === 'problemSolving').length
      };
    });
    expect(counts.total).toBeGreaterThanOrEqual(57);
    expect(counts.problemSolving).toBeGreaterThanOrEqual(11);
    await expect(page.locator('.filter-btn[data-filter="all"]')).toContainText(String(counts.total));
    await expect(page.locator('.filter-btn[data-filter="problemSolving"]')).toContainText(String(counts.problemSolving));
    await page.locator('.filter-btn[data-filter="problemSolving"]').click();
    await page.locator('#searchInput').fill('מגדלי התכנון');

    const card = page.locator('.game-card', { hasText: 'מגדלי התכנון' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('#57');
    await expect(card.locator('.new-tag')).toContainText('חדש');

    await card.locator('a.play-link').click();
    await expect(page).toHaveURL(/games\/tower-of-london\.html$/);
    await expect(page.locator('#screen-instructions')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
