import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface CheckerPiece {
  side: 1 | 2;
  king: boolean;
}

interface CheckerMove {
  from: [number, number];
  to: [number, number];
  cap: [number, number] | null;
}

interface CheckersGameGlobal {
  board: (CheckerPiece | null)[][];
  turn: 1 | 2;
  selected: [number, number] | null;
  forcedFrom: [number, number] | null;
  movesMade: number;
  capturesDone: number;
  ended: boolean;
  won: boolean;
  outcome: 'win' | 'loss' | 'draw' | 'resign' | null;
  render: () => void;
  getAllMoves: (b: (CheckerPiece | null)[][], side: 1 | 2, forcedFrom?: [number, number] | null) => CheckerMove[];
}

test.describe('Checkers — games/checkers.html', () => {
  test('loads cleanly with 12v12 setup on dark squares, no overflow, and pause/resume works', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/checkers.html', 1);

    await expect(page.locator('#ckBoard .ck-sq')).toHaveCount(64);
    await expect(page.locator('#btnCkUndo')).toBeDisabled();

    const setup = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: CheckersGameGlobal }).ActiveThinkingGame;
      let blue = 0;
      let orange = 0;
      let allOnDark = true;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = g.board[r][c];
          if (p) {
            if ((r + c) % 2 !== 1) allOnDark = false;
            if (p.side === 1) blue++;
            if (p.side === 2) orange++;
          }
        }
      }
      return { blue, orange, allOnDark, turn: g.turn, openingMoves: g.getAllMoves(g.board, 1).length };
    });

    expect(setup).toEqual({ blue: 12, orange: 12, allOnDark: true, turn: 1, openingMoves: 7 });

    await assertNoHorizontalOverflow(page);
    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('plays opening move, AI responds, hint and undo work cleanly', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/checkers.html', 1);

    // Select blue piece at (5,0) -> legal move to (4,1)
    await page.locator('#ckBoard [data-r="5"][data-c="0"]').click();
    await expect(page.locator('#ckBoard [data-r="4"][data-c="1"]')).toHaveClass(/legal/);
    await page.locator('#ckBoard [data-r="4"][data-c="1"]').click();

    // Wait for AI turn to complete and return to player (turn === 1)
    await expect.poll(async () => {
      return page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: CheckersGameGlobal }).ActiveThinkingGame;
        return g.turn;
      });
    }, { timeout: 5000 }).toBe(1);

    const afterTurn = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: CheckersGameGlobal }).ActiveThinkingGame;
      return { movedPiece: g.board[4][1], oldSq: g.board[5][0], movesMade: g.movesMade };
    });
    expect(afterTurn).toEqual({ movedPiece: { side: 1, king: false }, oldSq: null, movesMade: 1 });

    // Hint highlights a valid move
    await page.locator('#btnCkHint').click();
    await expect(page.locator('#ckBoard .hint-from')).toHaveCount(1);
    await expect(page.locator('#ckBoard .hint-to')).toHaveCount(1);

    // Undo restores initial position
    await page.locator('#btnCkUndo').click();
    const afterUndo = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: CheckersGameGlobal }).ActiveThinkingGame;
      return { startSq: g.board[5][0], movedSq: g.board[4][1], movesMade: g.movesMade };
    });
    expect(afterUndo).toEqual({ startSq: { side: 1, king: false }, movedSq: null, movesMade: 0 });

    errTracker.expectNoErrors();
  });

  test('enforces mandatory capture, multi-jump chain, and crowning ends turn', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/checkers.html', 1);

    // 1. Mandatory capture + double-jump chain
    await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: CheckersGameGlobal }).ActiveThinkingGame;
      const b: (CheckerPiece | null)[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
      b[5][2] = { side: 1, king: false }; // Blue jumper
      b[5][6] = { side: 1, king: false }; // Other blue piece with no capture (must be blocked)
      b[4][3] = { side: 2, king: false }; // First orange target
      b[2][5] = { side: 2, king: false }; // Second orange target (double jump!)
      b[0][1] = { side: 2, king: false }; // Extra orange piece so game continues
      g.board = b;
      g.turn = 1;
      g.selected = null;
      g.forcedFrom = null;
      g.render();
    });

    // Must-cap highlight appears only on (5,2)
    await expect(page.locator('#ckBoard [data-r="5"][data-c="2"]')).toHaveClass(/must-cap/);
    // Clicking non-capturing piece (5,6) must NOT select it
    await page.locator('#ckBoard [data-r="5"][data-c="6"]').click();
    const selAfterBlocked = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: CheckersGameGlobal }).ActiveThinkingGame;
      return g.selected;
    });
    expect(selAfterBlocked).toBeNull();

    // Perform first jump: (5,2) -> (3,4), capturing (4,3)
    await page.locator('#ckBoard [data-r="5"][data-c="2"]').click();
    await page.locator('#ckBoard [data-r="3"][data-c="4"]').click();

    // Still player's turn with forcedFrom = [3,4] for the second jump
    const midChain = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: CheckersGameGlobal }).ActiveThinkingGame;
      return { turn: g.turn, forcedFrom: g.forcedFrom, capturedFirst: g.board[4][3] === null };
    });
    expect(midChain).toEqual({ turn: 1, forcedFrom: [3, 4], capturedFirst: true });

    // Perform second jump: (3,4) -> (1,6), capturing (2,5)
    await page.locator('#ckBoard [data-r="1"][data-c="6"]').click();

    // Wait for AI turn to finish
    await expect.poll(async () => {
      return page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: CheckersGameGlobal }).ActiveThinkingGame;
        return g.turn;
      });
    }, { timeout: 5000 }).toBe(1);

    const afterChain = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: CheckersGameGlobal }).ActiveThinkingGame;
      return { secondCaptured: g.board[2][5] === null, capturesDone: g.capturesDone };
    });
    expect(afterChain).toEqual({ secondCaptured: true, capturesDone: 2 });

    // 2. Crowning on row 0 ends turn immediately even if another enemy is diagonally behind
    await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: CheckersGameGlobal }).ActiveThinkingGame;
      const b: (CheckerPiece | null)[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
      b[2][3] = { side: 1, king: false }; // Jumps (1,4) -> (0,5) and crowns!
      b[1][4] = { side: 2, king: false }; // Captured on crowning jump
      b[1][6] = { side: 2, king: false }; // Would be capturable backwards if crowning didn't end turn
      g.board = b;
      g.turn = 1;
      g.selected = null;
      g.forcedFrom = null;
      g.render();
    });

    await page.locator('#ckBoard [data-r="2"][data-c="3"]').click();
    await page.locator('#ckBoard [data-r="0"][data-c="5"]').click();

    const afterCrown = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: CheckersGameGlobal }).ActiveThinkingGame;
      return {
        crownedPiece: g.board[0][5],
        forcedFrom: g.forcedFrom,
        turnPassedToAI: g.turn === 2
      };
    });
    expect(afterCrown).toEqual({
      crownedPiece: { side: 1, king: true },
      forcedFrom: null,
      turnPassedToAI: true
    });

    errTracker.expectNoErrors();
  });

  test('detects victory when last opponent piece is captured and transitions to results with Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/checkers.html', 1);

    await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: CheckersGameGlobal }).ActiveThinkingGame;
      const b: (CheckerPiece | null)[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
      b[4][3] = { side: 1, king: false };
      b[3][4] = { side: 2, king: false }; // Last orange piece
      g.board = b;
      g.turn = 1;
      g.selected = null;
      g.forcedFrom = null;
      g.render();
    });

    await page.locator('#ckBoard [data-r="4"][data-c="3"]').click();
    await page.locator('#ckBoard [data-r="2"][data-c="5"]').click();

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await expect(page.locator('#resAccuracy')).toHaveText('92%');

    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
