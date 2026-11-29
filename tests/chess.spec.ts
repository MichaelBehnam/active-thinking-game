import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface ChessMove {
  fr: number;
  fc: number;
  tr: number;
  tc: number;
  prom?: string | null;
  dbl?: boolean;
  castle?: 'K' | 'Q';
  epCap?: [number, number];
}

interface ChessState {
  b: (string | null)[][];
  turn: 'w' | 'b';
  castling: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  ep: [number, number] | null;
  halfMoveClock: number;
}

interface ChessGameGlobal {
  state: ChessState;
  undoStack: unknown[];
  selected: [number, number] | null;
  movesCount: number;
  ended: boolean;
  won: boolean;
  outcome: 'win' | 'loss' | 'draw' | 'resign' | null;
  render: () => void;
  legalMoves: (st: ChessState) => ChessMove[];
}

test.describe('Chess — games/chess.html', () => {
  test('loads cleanly with valid 32-piece FIDE setup, no overflow, and pause/resume works', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/chess.html', 1);

    await expect(page.locator('#chBoard .ch-sq')).toHaveCount(64);
    await expect(page.locator('#btnChUndo')).toBeDisabled();

    const setup = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ChessGameGlobal }).ActiveThinkingGame;
      let whiteCount = 0;
      let blackCount = 0;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = g.state.b[r][c];
          if (p?.startsWith('w')) whiteCount++;
          if (p?.startsWith('b')) blackCount++;
        }
      }
      return {
        whiteCount,
        blackCount,
        turn: g.state.turn,
        legalOpeningCount: g.legalMoves(g.state).length,
        whiteKing: g.state.b[7][4],
        blackKing: g.state.b[0][4]
      };
    });

    expect(setup).toEqual({
      whiteCount: 16,
      blackCount: 16,
      turn: 'w',
      legalOpeningCount: 20, // 16 pawn moves + 4 knight moves
      whiteKing: 'wK',
      blackKing: 'bK'
    });

    await assertNoHorizontalOverflow(page);
    await verifyPauseAndResume(page);
    errTracker.expectNoErrors();
  });

  test('plays opening move, AI responds legally, undo and hint work cleanly', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/chess.html', 1);

    // Click e2 pawn, verify e3 and e4 are highlighted as legal
    await page.locator('#chBoard [data-sq="e2"]').click();
    await expect(page.locator('#chBoard [data-sq="e2"]')).toHaveClass(/sel/);
    await expect(page.locator('#chBoard [data-sq="e3"]')).toHaveClass(/legal/);
    await expect(page.locator('#chBoard [data-sq="e4"]')).toHaveClass(/legal/);

    // Move e2 -> e4
    await page.locator('#chBoard [data-sq="e4"]').click();

    // Wait for AI (black) to finish its turn and return turn to white
    await expect.poll(async () => {
      return page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: ChessGameGlobal }).ActiveThinkingGame;
        return g.state.turn;
      });
    }, { timeout: 5000 }).toBe('w');

    const afterTurn = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ChessGameGlobal }).ActiveThinkingGame;
      return {
        e4: g.state.b[4][4],
        e2: g.state.b[6][4],
        movesCount: g.movesCount,
        undoLen: g.undoStack.length
      };
    });
    expect(afterTurn).toEqual({ e4: 'wP', e2: null, movesCount: 1, undoLen: 1 });

    // Hint highlights a move without errors
    await page.locator('#btnChHint').click();
    await expect(page.locator('#chBoard .hint-from')).toHaveCount(1);
    await expect(page.locator('#chBoard .hint-to')).toHaveCount(1);

    // Undo restores initial board and movesCount = 0
    await page.locator('#btnChUndo').click();
    const afterUndo = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ChessGameGlobal }).ActiveThinkingGame;
      return {
        e2: g.state.b[6][4],
        e4: g.state.b[4][4],
        movesCount: g.movesCount
      };
    });
    expect(afterUndo).toEqual({ e2: 'wP', e4: null, movesCount: 0 });

    errTracker.expectNoErrors();
  });

  test('enforces FIDE special rules: castling, en passant, promotion choice, and pins', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/chess.html', 1);

    // 1. Castling + Rook-missing guard + Pin check
    const ruleChecks = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ChessGameGlobal }).ActiveThinkingGame;
      const empty = (): (string | null)[][] => Array.from({ length: 8 }, () => Array(8).fill(null));

      // Board where White can castle kingside (e1-g1)
      const b1 = empty();
      b1[7][4] = 'wK';
      b1[7][7] = 'wR';
      b1[0][4] = 'bK';
      const st1: ChessState = { b: b1, turn: 'w', castling: { wK: true, wQ: false, bK: false, bQ: false }, ep: null, halfMoveClock: 0 };
      const canCastleNormal = g.legalMoves(st1).some(m => m.castle === 'K');

      // Same castling flag, but rook on h1 was captured (missing) -> must NOT allow castling!
      const b2 = empty();
      b2[7][4] = 'wK';
      b2[0][4] = 'bK';
      const st2: ChessState = { b: b2, turn: 'w', castling: { wK: true, wQ: false, bK: false, bQ: false }, ep: null, halfMoveClock: 0 };
      const canCastleWithoutRook = g.legalMoves(st2).some(m => m.castle === 'K');

      // Transit square f1 attacked by black rook -> must NOT allow castling
      const b3 = empty();
      b3[7][4] = 'wK';
      b3[7][7] = 'wR';
      b3[0][5] = 'bR';
      b3[0][0] = 'bK';
      const st3: ChessState = { b: b3, turn: 'w', castling: { wK: true, wQ: false, bK: false, bQ: false }, ep: null, halfMoveClock: 0 };
      const canCastleThroughCheck = g.legalMoves(st3).some(m => m.castle === 'K');

      // En passant: White pawn on e5 (3,4), Black pawn on d5 (3,3), ep target d6 (2,3)
      const b4 = empty();
      b4[7][4] = 'wK';
      b4[0][4] = 'bK';
      b4[3][4] = 'wP';
      b4[3][3] = 'bP';
      const st4: ChessState = { b: b4, turn: 'w', castling: { wK: false, wQ: false, bK: false, bQ: false }, ep: [2, 3], halfMoveClock: 0 };
      const hasEnPassant = g.legalMoves(st4).some(m => m.fr === 3 && m.fc === 4 && m.tr === 2 && m.tc === 3 && Boolean(m.epCap));

      // Pinned piece: White rook on e2 pinned by Black rook on e8 against White king on e1
      const b5 = empty();
      b5[7][4] = 'wK';
      b5[6][4] = 'wR';
      b5[0][4] = 'bR';
      b5[0][0] = 'bK';
      const st5: ChessState = { b: b5, turn: 'w', castling: { wK: false, wQ: false, bK: false, bQ: false }, ep: null, halfMoveClock: 0 };
      const pinnedMovesOffFile = g.legalMoves(st5).filter(m => m.fr === 6 && m.fc === 4 && m.tc !== 4);

      return { canCastleNormal, canCastleWithoutRook, canCastleThroughCheck, hasEnPassant, pinnedOffFileCount: pinnedMovesOffFile.length };
    });

    expect(ruleChecks).toEqual({
      canCastleNormal: true,
      canCastleWithoutRook: false,
      canCastleThroughCheck: false,
      hasEnPassant: true,
      pinnedOffFileCount: 0
    });

    // 2. Interactive Pawn Promotion picker (promote to Knight via UI)
    await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ChessGameGlobal }).ActiveThinkingGame;
      const b: (string | null)[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
      b[7][4] = 'wK';
      b[1][0] = 'wP'; // a7 -> promotes on a8
      b[0][7] = 'bK';
      b[1][7] = 'bP';
      g.state = { b, turn: 'w', castling: { wK: false, wQ: false, bK: false, bQ: false }, ep: null, halfMoveClock: 0 };
      g.selected = null;
      g.render();
    });

    await page.locator('#chBoard [data-sq="a7"]').click();
    await page.locator('#chBoard [data-sq="a8"]').click();
    await expect(page.locator('#promoOverlay')).toHaveClass(/active/);
    await page.locator('#promoOverlay [data-promo="N"]').click();
    await expect(page.locator('#promoOverlay')).not.toHaveClass(/active/);

    const promotedPiece = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ChessGameGlobal }).ActiveThinkingGame;
      return g.state.b[0][0];
    });
    expect(promotedPiece).toBe('wN');

    errTracker.expectNoErrors();
  });

  test('distinguishes Checkmate (win) from Stalemate (draw) and transitions to results cleanly', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/chess.html', 1);

    // 1. Stalemate test: Black king on h8 (0,7), White king on f7 (1,5), White queen moves g5 -> g6 (2,6) => stalemate!
    await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ChessGameGlobal }).ActiveThinkingGame;
      const b: (string | null)[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
      b[0][7] = 'bK'; // h8
      b[1][5] = 'wK'; // f7
      b[3][6] = 'wQ'; // g5 -> moving to g6 (2,6) leaves Black with no legal moves and NOT in check
      g.state = { b, turn: 'w', castling: { wK: false, wQ: false, bK: false, bQ: false }, ep: null, halfMoveClock: 0 };
      g.selected = null;
      g.render();
    });

    await page.locator('#chBoard [data-sq="g5"]').click();
    await page.locator('#chBoard [data-sq="g6"]').click();

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await expect(page.locator('#resAccuracy')).toHaveText('75%');
    await expect(page.locator('#resultsExtra')).toContainText('תיקו');

    // Play Again resets to play screen
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    // 2. Checkmate test: Black king on h8 (0,7), White king on f7 (1,5), White queen moves g5 -> g7 (1,6) => checkmate!
    await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ChessGameGlobal }).ActiveThinkingGame;
      const b: (string | null)[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
      b[0][7] = 'bK'; // h8
      b[1][5] = 'wK'; // f7
      b[3][6] = 'wQ'; // g5 -> g7 (1,6) is checkmate
      g.state = { b, turn: 'w', castling: { wK: false, wQ: false, bK: false, bQ: false }, ep: null, halfMoveClock: 0 };
      g.selected = null;
      g.render();
    });

    await page.locator('#chBoard [data-sq="g5"]').click();
    await page.locator('#chBoard [data-sq="g7"]').click();

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    await expect(page.locator('#resAccuracy')).toHaveText('95%');
    await expect(page.locator('#resultsExtra')).toContainText('שח-מט');

    errTracker.expectNoErrors();
  });
});
