import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface ClassicSudokuGlobal {
  id: string;
  level: number;
  board: number[][];
  solution: number[][];
  given: boolean[][];
  notes: number[][];
  notesMode: boolean;
  autoCheck: boolean;
  mistakes: number;
  hintsUsed: number;
  solved: boolean;
  selected: [number, number] | null;
  countSolutions: () => number;
  hasConflict: (r: number, c: number) => boolean;
  getCandidates: (r: number, c: number) => number[];
}

test.describe('Classic 9x9 Sudoku — games/sudoku.html', () => {
  test('generates valid unique-solution 9x9 grids across Levels 1, 5, 10 with LTR layout, large touch targets, and zero overflow (including xlarge + high contrast)', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const lvl of [1, 5, 10]) {
      await openGameAndStart(page, '/games/sudoku.html', lvl);
      await expect(page.locator('#suGrid .cs-cell')).toHaveCount(81);

      const info = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: ClassicSudokuGlobal }).ActiveThinkingGame;
        const gridDir = getComputedStyle(document.getElementById('suGrid')!).direction;
        const padDir = getComputedStyle(document.getElementById('suNumpad')!).direction;

        // Verify 9x9 solution validity (rows, columns, 3x3 boxes each contain 1..9)
        let solutionValid = g.solution.length === 9;
        for (let i = 0; i < 9 && solutionValid; i++) {
          const rowSet = new Set(g.solution[i]);
          const colSet = new Set(g.solution.map((r) => r[i]));
          const boxSr = Math.floor(i / 3) * 3;
          const boxSc = (i % 3) * 3;
          const boxSet = new Set<number>();
          for (let rr = boxSr; rr < boxSr + 3; rr++) {
            for (let cc = boxSc; cc < boxSc + 3; cc++) {
              boxSet.add(g.solution[rr][cc]);
            }
          }
          if (rowSet.size !== 9 || colSet.size !== 9 || boxSet.size !== 9) solutionValid = false;
          for (let d = 1; d <= 9; d++) {
            if (!rowSet.has(d) || !colSet.has(d) || !boxSet.has(d)) solutionValid = false;
          }
        }

        // Verify all givens match the solution
        let givensMatch = true;
        let blanks = 0;
        for (let r = 0; r < 9; r++) {
          for (let c = 0; c < 9; c++) {
            if (g.board[r][c] === 0) {
              blanks++;
              if (g.given[r][c]) givensMatch = false;
            } else if (!g.given[r][c] || g.board[r][c] !== g.solution[r][c]) {
              givensMatch = false;
            }
          }
        }

        return {
          gridDir,
          padDir,
          solutionValid,
          givensMatch,
          blanks,
          solutions: g.countSolutions()
        };
      });

      expect(info.gridDir).toBe('ltr');
      expect(info.padDir).toBe('ltr');
      expect(info.solutionValid).toBe(true);
      expect(info.givensMatch).toBe(true);
      expect(info.blanks).toBeGreaterThanOrEqual(30);
      expect(info.solutions).toBe(1);

      // Verify row-0 columns flow strictly left-to-right
      const boxes = [];
      for (let c = 0; c < 9; c++) {
        const box = await page.locator(`#suGrid [data-r="0"][data-c="${c}"]`).boundingBox();
        expect(box).not.toBeNull();
        boxes.push(box!);
      }
      for (let c = 0; c < 8; c++) {
        expect(boxes[c].x).toBeLessThan(boxes[c + 1].x);
      }

      // Verify senior-friendly touch targets on numpad (>= 48px height)
      const num1Box = await page.locator('#suNumpad [data-num="1"]').boundingBox();
      expect(num1Box).not.toBeNull();
      expect(num1Box!.height).toBeGreaterThanOrEqual(48);

      await assertNoHorizontalOverflow(page);
    }

    // Verify xlarge font + high contrast comfort controls also keep zero horizontal overflow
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

    // Reset comfort settings so later tests aren't affected by persisted prefs
    await page.locator('[data-at-font="normal"]').click();
    await page.locator('[data-at-contrast-toggle="true"]').click();
    if (await mobileToggle.isVisible()) {
      const expanded = await mobileToggle.getAttribute('aria-expanded');
      if (expanded === 'true') await mobileToggle.click();
    }

    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('protects givens, flags both colliding cells on conflict, supports Notes with auto-clean & Undo restoration, keyboard input, and logical Hint', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/sudoku.html', 1);

    // 1. Clicking a given cell keeps numpad disabled
    const givenPos = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ClassicSudokuGlobal }).ActiveThinkingGame;
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          if (g.given[r][c]) return { r, c };
        }
      }
      return null;
    });
    expect(givenPos).not.toBeNull();
    await page.locator(`#suGrid [data-r="${givenPos!.r}"][data-c="${givenPos!.c}"]`).click();
    await expect(page.locator('#suNumpad [data-num="1"]')).toBeDisabled();

    // 2. Deliberately create a conflict and verify BOTH cells get .conflict, then Undo clears it
    const conflictTarget = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ClassicSudokuGlobal }).ActiveThinkingGame;
      for (let r = 0; r < 9; r++) {
        const emptyC = g.board[r].findIndex((v) => v === 0);
        const existingC = g.board[r].findIndex((v) => v > 0);
        if (emptyC >= 0 && existingC >= 0) {
          return { r, emptyC, existingC, dupVal: g.board[r][existingC] };
        }
      }
      return null;
    });
    expect(conflictTarget).not.toBeNull();

    await page.locator(`#suGrid [data-r="${conflictTarget!.r}"][data-c="${conflictTarget!.emptyC}"]`).click();
    await page.locator(`#suNumpad [data-num="${conflictTarget!.dupVal}"]`).click();

    await expect(page.locator(`#suGrid [data-r="${conflictTarget!.r}"][data-c="${conflictTarget!.emptyC}"]`)).toHaveClass(/conflict/);
    await expect(page.locator(`#suGrid [data-r="${conflictTarget!.r}"][data-c="${conflictTarget!.existingC}"]`)).toHaveClass(/conflict/);

    await page.locator('#btnSuUndo').click();
    await expect(page.locator(`#suGrid [data-r="${conflictTarget!.r}"][data-c="${conflictTarget!.emptyC}"]`)).not.toHaveClass(/conflict/);
    await expect(page.locator(`#suGrid [data-r="${conflictTarget!.r}"][data-c="${conflictTarget!.existingC}"]`)).not.toHaveClass(/conflict/);

    // 3. Notes mode + auto-clean peer note when placing digit + Undo restoration
    const notePair = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ClassicSudokuGlobal }).ActiveThinkingGame;
      for (let r = 0; r < 9; r++) {
        const empties: number[] = [];
        for (let c = 0; c < 9; c++) {
          if (g.board[r][c] === 0) empties.push(c);
        }
        if (empties.length >= 2) {
          const c1 = empties[0];
          const c2 = empties[1];
          const val2 = g.solution[r][c2];
          const altDigit = val2 === 9 ? 8 : val2 + 1;
          return { r, c1, c2, val2, altDigit };
        }
      }
      return null;
    });
    expect(notePair).not.toBeNull();

    await page.locator('#btnSuNotes').click();
    await expect(page.locator('#btnSuNotes')).toHaveAttribute('aria-pressed', 'true');

    await page.locator(`#suGrid [data-r="${notePair!.r}"][data-c="${notePair!.c1}"]`).click();
    await page.locator(`#suNumpad [data-num="${notePair!.val2}"]`).click();
    await page.locator(`#suNumpad [data-num="${notePair!.altDigit}"]`).click();
    await expect(page.locator(`#suGrid [data-r="${notePair!.r}"][data-c="${notePair!.c1}"] .cs-notes-grid`)).toBeVisible();

    // Turn Notes off via keyboard 'n', place val2 in peer cell (r, c2), verify note val2 auto-cleaned
    await page.keyboard.press('n');
    await expect(page.locator('#btnSuNotes')).toHaveAttribute('aria-pressed', 'false');

    await page.locator(`#suGrid [data-r="${notePair!.r}"][data-c="${notePair!.c2}"]`).click();
    await page.keyboard.press(String(notePair!.val2));

    const notesAfterPlace = await page.evaluate(
      ({ r, c1 }) => (window as unknown as { ActiveThinkingGame: ClassicSudokuGlobal }).ActiveThinkingGame.notes[r][c1],
      { r: notePair!.r, c1: notePair!.c1 }
    );
    expect((notesAfterPlace & (1 << notePair!.val2)) === 0).toBe(true);
    expect((notesAfterPlace & (1 << notePair!.altDigit)) !== 0).toBe(true);

    // Undo restores both the peer cell and the cleaned note!
    await page.locator('#btnSuUndo').click();
    const notesAfterUndo = await page.evaluate(
      ({ r, c1 }) => (window as unknown as { ActiveThinkingGame: ClassicSudokuGlobal }).ActiveThinkingGame.notes[r][c1],
      { r: notePair!.r, c1: notePair!.c1 }
    );
    expect((notesAfterUndo & (1 << notePair!.val2)) !== 0).toBe(true);

    // 4. Keyboard arrow navigation + digit placement + Backspace erase
    await page.locator(`#suGrid [data-r="${notePair!.r}"][data-c="${notePair!.c1}"]`).click();
    await page.keyboard.press('ArrowRight');
    const expectedNextC = (notePair!.c1 + 1) % 9;
    await expect(page.locator(`#suGrid [data-r="${notePair!.r}"][data-c="${expectedNextC}"]`)).toHaveClass(/sel/);

    await page.locator(`#suGrid [data-r="${notePair!.r}"][data-c="${notePair!.c1}"]`).click();
    await page.keyboard.press(String(notePair!.val2));
    await expect(page.locator(`#suGrid [data-r="${notePair!.r}"][data-c="${notePair!.c1}"]`)).toHaveText(String(notePair!.val2));
    await page.keyboard.press('Backspace');
    await expect(page.locator(`#suGrid [data-r="${notePair!.r}"][data-c="${notePair!.c1}"]`)).toHaveText('');

    // 5. Smart Logical Hint fills a cell accurately and marks it .hinted
    await page.locator('#btnSuHint').click();
    await expect(page.locator('#suGrid .cs-cell.hinted')).toHaveCount(1);
    const hintMatches = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ClassicSudokuGlobal }).ActiveThinkingGame;
      const el = document.querySelector('#suGrid .cs-cell.hinted') as HTMLElement | null;
      if (!el) return false;
      const r = Number(el.dataset.r);
      const c = Number(el.dataset.c);
      return g.board[r][c] === g.solution[r][c];
    });
    expect(hintMatches).toBe(true);

    errTracker.expectNoErrors();
  });

  test('completes a full Level 1 9x9 puzzle via UI interactions to results screen and supports Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/sudoku.html', 1);

    // Play through every empty cell via cell click + numpad digit click
    for (let step = 0; step < 60; step++) {
      const nextCell = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: ClassicSudokuGlobal }).ActiveThinkingGame;
        for (let r = 0; r < 9; r++) {
          for (let c = 0; c < 9; c++) {
            if (g.board[r][c] === 0) return { r, c, val: g.solution[r][c] };
          }
        }
        return null;
      });
      if (!nextCell) break;
      await page.locator(`#suGrid [data-r="${nextCell.r}"][data-c="${nextCell.c}"]`).click();
      await page.locator(`#suNumpad [data-num="${nextCell.val}"]`).click();
    }

    // All 9 digits should be marked completed (.num-done) before screen transitions
    await expect(page.locator('#suNumpad .cs-num-btn.num-done')).toHaveCount(9);

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    const scoreText = await page.locator('#resScore').textContent();
    expect(Number(scoreText)).toBeGreaterThan(0);
    await expect(page.locator('#resAccuracy')).toHaveText('100%');

    // Play Again advances to Level 2 cleanly
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);
    await expect(page.locator('#headerLevelInfo')).toContainText('2');

    errTracker.expectNoErrors();
  });

  test('appears in index.html catalog and opens cleanly from search', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const catalogCount = await page.evaluate(() => {
      const cat = (window as unknown as { ActiveThinkingCatalog?: unknown[] }).ActiveThinkingCatalog;
      return Array.isArray(cat) ? cat.length : 0;
    });
    expect(catalogCount).toBeGreaterThanOrEqual(54);
    await expect(page.locator('.filter-btn[data-filter="all"]')).toContainText(String(catalogCount));
    await page.locator('#searchInput').fill('סודוקו');

    await expect(page.locator('.game-card', { hasText: 'סודוקו סמלים' })).toBeVisible();
    const classicCard = page.locator('.game-card', { hasText: 'סודוקו קלאסי' });
    await expect(classicCard).toBeVisible();

    await classicCard.locator('a.play-link').click();
    await expect(page).toHaveURL(/games\/sudoku\.html$/);
    await expect(page.locator('#screen-instructions')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
