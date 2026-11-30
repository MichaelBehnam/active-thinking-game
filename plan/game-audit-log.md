# Active Thinking — Per-Game AI Audit & Fix Log

Branch: `feat/audit-and-fix-games` (unmerged — pending user review before any merge to `master`).

---

## Phase 1 — Re-Audit of 4 Existing Games + 13 Classic Board, Picture & Spatial Puzzles

### 1. Solitaire (`games/solitaire.html` — Re-Audit)
- **Visual & Play Inspection**: Green felt table, clear suit pips & colors, 0 horizontal overflow on desktop & mobile, crisp 52-card Klondike gameplay.
- **Issues Found**: Minor Hebrew RTL BiDi ambiguity on `(A→K)` in opening status message.
- **Fixes Applied**: Clarified status banner to `(מאס A עד מלך K)`.
- **Tests**: `tests/solitaire.spec.ts` — passing on desktop + mobile.

### 2. Chess (`games/chess.html` — Re-Audit)
- **Visual & Play Inspection**: Crisp wooden 8×8 board with LTR `a–h` / `1–8` coordinates, high-contrast pieces, captured pieces trays, undo/hint/new game buttons, 0 overflow on desktop & mobile.
- **Issues Found**: None — FIDE rules (castling, en passant, promotion picker, pins, checkmate vs stalemate) and AI pause/resume verified clean.
- **Tests**: `tests/chess.spec.ts` — passing on desktop + mobile.

### 3. Checkers (`games/checkers.html` — Re-Audit)
- **Visual & Play Inspection**: Warm wooden 8×8 board, 3D blue vs orange discs, clear king crowns, undo/hint/new game buttons, 0 overflow on desktop & mobile.
- **Issues Found**: None — mandatory captures, multi-jump chains, crowning ends turn, and victory detection verified clean.
- **Tests**: `tests/checkers.spec.ts` — passing on desktop + mobile.

### 4. Mahjong (`games/mahjong.html` — Re-Audit & Deadlock Fix)
- **Visual & Play Inspection**: Clean green felt board, ivory 3D tiles with icons + Hebrew labels, 0 overflow on desktop & mobile.
- **Critical Bug Found (via mobile play-test)**: When remaining tiles end up vertically stacked (e.g., final 2 tiles with `z=1` directly on top of `z=0`), `shuffle()` only reassigned symbols in-place without unstacking, causing a permanent soft-lock while claiming pairs were available.
- **Fixes Applied**: Updated `shuffle()` to detect unsolvable remaining geometry and automatically unstack/spread remaining tiles neatly onto layer `z=0` (clearing stale undo entries) before running `assignSolvableSymbols()`. Added regression test in `tests/mahjong.spec.ts` verifying recovery from a 2-tile vertical stack deadlock.
- **Tests**: `tests/mahjong.spec.ts` — passing on desktop + mobile.
