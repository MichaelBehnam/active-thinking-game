import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface SolitaireSuit {
  id: 'S' | 'H' | 'C' | 'D';
  sym: string;
  color: 'black' | 'red';
  heName: string;
}

interface SolitaireCard {
  suit: SolitaireSuit;
  suitIdx: number;
  rank: number;
  faceUp: boolean;
}

interface SolitaireSelection {
  zone: 'waste' | 'tab' | 'found';
  col?: number;
  idx?: number;
  fi?: number;
}

interface SolitaireGameGlobal {
  stock: SolitaireCard[];
  waste: SolitaireCard[];
  foundations: SolitaireCard[][];
  tableau: SolitaireCard[][];
  sel: SolitaireSelection | null;
  undoStack: string[];
  moves: number;
  render: () => void;
}

declare global {
  interface Window {
    ActiveThinkingGame: SolitaireGameGlobal;
  }
}

test.describe('Solitaire (Klondike) — games/solitaire.html', () => {
  test('loads cleanly, deals valid 52-card Klondike layout, and fits viewport without overflow', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/solitaire.html', 1);

    await expect(page.locator('.sol-table')).toBeVisible();
    await expect(page.locator('#solTableau .sol-col')).toHaveCount(7);
    await expect(page.locator('#solFoundations [data-zone="foundation"]')).toHaveCount(4);

    // Verify 52 unique cards distributed as 1..7 in tableau (28) + 24 in stock
    const dealCheck = await page.evaluate(() => {
      const g = window.ActiveThinkingGame;
      const colLengths = g.tableau.map((c) => c.length);
      const faceUpCounts = g.tableau.map((c) => c.filter((x) => x.faceUp).length);
      const topAllFaceUp = g.tableau.every((c) => c[c.length - 1].faceUp === true);
      const allCards: SolitaireCard[] = [
        ...g.stock,
        ...g.waste,
        ...g.foundations.flat(),
        ...g.tableau.flat()
      ];
      const uniqueKeys = new Set(allCards.map((c) => `${c.suit.id}-${c.rank}`));
      return {
        colLengths,
        faceUpCounts,
        topAllFaceUp,
        stockLen: g.stock.length,
        wasteLen: g.waste.length,
        totalCards: allCards.length,
        uniqueCount: uniqueKeys.size
      };
    });

    expect(dealCheck.colLengths).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(dealCheck.faceUpCounts).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(dealCheck.topAllFaceUp).toBe(true);
    expect(dealCheck.stockLen).toBe(24);
    expect(dealCheck.wasteLen).toBe(0);
    expect(dealCheck.totalCards).toBe(52);
    expect(dealCheck.uniqueCount).toBe(52);

    await assertNoHorizontalOverflow(page);
    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('Draw-1 and Draw-3 stock drawing, fan display, recycle, and undo work properly', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    // Level 1 (Draw 1)
    await openGameAndStart(page, '/games/solitaire.html', 1);
    await expect(page.locator('#btnSolUndo')).toBeDisabled();

    await page.locator('#btnSolStock').click();
    await expect(page.locator('#solWaste [data-zone="waste"]')).toHaveCount(1);
    await expect(page.locator('#btnSolUndo')).toBeEnabled();

    // Undo restores stock to 24 and waste to 0
    await page.locator('#btnSolUndo').click();
    const afterUndo = await page.evaluate(() => ({
      stock: window.ActiveThinkingGame.stock.length,
      waste: window.ActiveThinkingGame.waste.length,
      moves: window.ActiveThinkingGame.moves
    }));
    expect(afterUndo).toEqual({ stock: 24, waste: 0, moves: 0 });

    // Level 6 (Draw 3) — fans 3 visible cards in waste, only top is enabled
    await openGameAndStart(page, '/games/solitaire.html', 6);
    await page.locator('#btnSolStock').click();
    await expect(page.locator('#solWaste [data-zone="waste"]')).toHaveCount(3);
    await expect(page.locator('#solWaste [data-zone="waste"][data-top="true"]')).toBeEnabled();
    await expect(page.locator('#solWaste [data-zone="waste"].waste-under')).toHaveCount(2);

    // Exhaust stock (8 clicks of 3 = 24 cards) then recycle
    for (let i = 0; i < 7; i++) {
      await page.locator('#btnSolStock').click();
    }
    const beforeRecycle = await page.evaluate(() => ({
      stock: window.ActiveThinkingGame.stock.length,
      waste: window.ActiveThinkingGame.waste.length
    }));
    expect(beforeRecycle).toEqual({ stock: 0, waste: 24 });

    // Click empty stock to recycle waste back to stock
    await page.locator('#btnSolStock').click();
    const afterRecycle = await page.evaluate(() => ({
      stock: window.ActiveThinkingGame.stock.length,
      waste: window.ActiveThinkingGame.waste.length
    }));
    expect(afterRecycle).toEqual({ stock: 24, waste: 0 });

    errTracker.expectNoErrors();
  });

  test('enforces Klondike rules: alternating colors, King on empty, stack move, foundation & return, double-click, hint', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/solitaire.html', 1);

    // Set up a clean deterministic board state to verify every Klondike rule via real UI clicks
    await page.evaluate(() => {
      const g = window.ActiveThinkingGame;
      const S: SolitaireSuit = { id: 'S', sym: '♠', color: 'black', heName: 'עלה' };
      const H: SolitaireSuit = { id: 'H', sym: '♥', color: 'red', heName: 'לב' };
      const C: SolitaireSuit = { id: 'C', sym: '♣', color: 'black', heName: 'תלתן' };
      const D: SolitaireSuit = { id: 'D', sym: '♦', color: 'red', heName: 'יהלום' };
      const mk = (suit: SolitaireSuit, suitIdx: number, rank: number, faceUp = true): SolitaireCard => ({
        suit,
        suitIdx,
        rank,
        faceUp
      });

      g.stock = [];
      g.waste = [mk(H, 1, 1, true)]; // Ace of Hearts in waste
      g.foundations = [[], [], [], []];
      g.tableau = [
        [mk(C, 2, 9, false), mk(H, 1, 6, true)], // col 0: hidden 9♣, face-up 6♥
        [mk(S, 0, 7, true)],                      // col 1: 7♠
        [mk(D, 3, 7, true)],                      // col 2: 7♦ (same color as 6♥ — illegal target)
        [],                                       // col 3: empty (only K allowed)
        [mk(S, 0, 13, true), mk(H, 1, 12, true)], // col 4: K♠ + Q♥ stack
        [mk(H, 1, 2, true)],                      // col 5: 2♥
        []
      ];
      g.sel = null;
      g.undoStack = [];
      g.moves = 0;
      g.render();
    });

    // 1. Illegal move: 6♥ onto 7♦ (same red color) must NOT move
    await page.locator('[data-zone="tab"][data-col="0"][data-idx="1"]').click();
    await page.locator('[data-zone="tab"][data-col="2"][data-idx="0"]').click();
    let col0Len = await page.evaluate(() => window.ActiveThinkingGame.tableau[0].length);
    expect(col0Len).toBe(2);

    // 2. Illegal move: 6♥ onto empty col 3 (not a King) must NOT move (6♥ remains selected)
    await page.locator('[data-zone="tab"][data-col="0"][data-idx="1"]').click();
    await page.locator('[data-zone="tab-empty"][data-col="3"]').click();
    col0Len = await page.evaluate(() => window.ActiveThinkingGame.tableau[0].length);
    expect(col0Len).toBe(2);

    // 3. Legal move: still-selected 6♥ onto 7♠ moves card AND flips hidden 9♣ face-up
    await page.locator('[data-zone="tab"][data-col="1"][data-idx="0"]').click();
    const afterLegalTab = await page.evaluate(() => ({
      col0Len: window.ActiveThinkingGame.tableau[0].length,
      col0TopFaceUp: window.ActiveThinkingGame.tableau[0][0].faceUp,
      col1Len: window.ActiveThinkingGame.tableau[1].length
    }));
    expect(afterLegalTab).toEqual({ col0Len: 1, col0TopFaceUp: true, col1Len: 2 });

    // 4. Legal multi-card King stack move (K♠ + Q♥) onto empty col 3 (click visible header strip of K♠)
    await page.locator('[data-zone="tab"][data-col="4"][data-idx="0"] .sol-card-head').click();
    await page.locator('[data-zone="tab-empty"][data-col="3"]').click();
    const afterKingMove = await page.evaluate(() => ({
      col4Len: window.ActiveThinkingGame.tableau[4].length,
      col3Ranks: window.ActiveThinkingGame.tableau[3].map((c) => c.rank)
    }));
    expect(afterKingMove).toEqual({ col4Len: 0, col3Ranks: [13, 12] });

    // 5. Double-click A♥ in waste sends it to Hearts foundation (fi=1)
    await page.locator('#solWaste [data-zone="waste"][data-top="true"]').dblclick();
    const heartsCount1 = await page.evaluate(() => window.ActiveThinkingGame.foundations[1].length);
    expect(heartsCount1).toBe(1);

    // 6. Toolbar button "העלה ליסוד" sends 2♥ from col 5 to Hearts foundation
    await page.locator('#btnSolToFound').click();
    const heartsCount2 = await page.evaluate(() => window.ActiveThinkingGame.foundations[1].length);
    expect(heartsCount2).toBe(2);

    // 7. Selecting top card of foundation allows moving it back to tableau
    await page.locator('#solFoundations [data-zone="foundation"][data-fi="1"]').click();
    const selAfterFoundClick = await page.evaluate(() => window.ActiveThinkingGame.sel);
    expect(selAfterFoundClick).toEqual({ zone: 'found', fi: 1 });

    // 8. Hint button produces a status message without errors
    await page.locator('#btnSolHint').click();
    await expect(page.locator('#statusBanner')).not.toBeEmpty();

    errTracker.expectNoErrors();
  });

  test('auto-complete finishes game and transitions to results screen with Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/solitaire.html', 1);

    // Put 50 cards already in foundations and last 2 Kings face-up in tableau
    await page.evaluate(() => {
      const g = window.ActiveThinkingGame;
      const suits: SolitaireSuit[] = [
        { id: 'S', sym: '♠', color: 'black', heName: 'עלה' },
        { id: 'H', sym: '♥', color: 'red', heName: 'לב' },
        { id: 'C', sym: '♣', color: 'black', heName: 'תלתן' },
        { id: 'D', sym: '♦', color: 'red', heName: 'יהלום' }
      ];
      g.stock = [];
      g.waste = [];
      g.foundations = suits.map((s, si) => {
        const maxRank = si < 2 ? 12 : 13;
        const pile: SolitaireCard[] = [];
        for (let r = 1; r <= maxRank; r++) {
          pile.push({ suit: s, suitIdx: si, rank: r, faceUp: true });
        }
        return pile;
      });
      g.tableau = [
        [{ suit: suits[0], suitIdx: 0, rank: 13, faceUp: true }],
        [{ suit: suits[1], suitIdx: 1, rank: 13, faceUp: true }],
        [],
        [],
        [],
        [],
        []
      ];
      g.sel = null;
      g.render();
    });

    // Auto-complete button must be visible
    const autoBtn = page.locator('#btnSolAuto');
    await expect(autoBtn).toBeVisible();
    await autoBtn.click();

    // Victory should transition to #screen-results
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await expect(page.locator('#resAccuracy')).toHaveText('100%');

    // Play Again resets to play screen cleanly
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
