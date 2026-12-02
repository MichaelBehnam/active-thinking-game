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

### 1.1 Sliding Puzzle (`games/sliding-puzzle.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - `.sp-grid` inherited `dir="rtl"` from `<html>`, rendering numbers right-to-left (`3 | 2 | 1`) and placing the empty slot at bottom-left instead of bottom-right.
  - Plain flat tiles, small desktop board, no multi-tile row/column slide, no arrow-key controls, no Undo / Hint / Restart / New Board buttons, and pause didn't disable tiles visually.
  - Legend text `(1, 2, 3...)` rendered backwards in RTL bidi without `dir="ltr"` isolation.
- **Fixes Applied**:
  - Forced `dir="ltr"` / `direction: ltr` on `#spGrid` and isolated LTR sequences in Hebrew instructions & legend.
  - Upgraded to warm wooden tray with large 3D ivory tiles, green checkmarks (`✓`) on placed tiles, clear empty slot, and full responsive sizing (desktop + mobile).
  - Added multi-tile row/column sliding, Arrow-key keyboard support, Undo, BFS/Manhattan Hint, Reset current board, and New Shuffle.
- **Test**: `tests/sliding-puzzle.spec.ts` (asserts `direction: ltr`, bounding-box `x` strictly left-to-right for tiles `1 < 2 < 3`, guaranteed solvability across 3×3/4×4/5×5, hint, arrow keys, undo, multi-tile slide, completion & Play Again).

### 1.1 Sliding Puzzle (`games/sliding-puzzle.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  1. **Critical RTL Number Reversal**: `#spGrid` inherited `dir="rtl"`, rendering `1, 2, 3` right-to-left (`3 | 2 | 1`) and placing the empty cell at bottom-left instead of bottom-right.
  2. Legend sequence `(1, 2, 3...)` reversed in RTL bidi without `dir="ltr"` isolation.
  3. Basic flat UI, small board, no multi-tile row/column slide, no keyboard arrows, no Undo/Hint/Reset/New Board buttons, and no pause re-render.
- **Fixes Implemented**:
  - Enforced `direction: ltr` + `dir="ltr"` on `#spGrid` and isolated LTR number sequences in captions.
  - Warm walnut wooden tray + 3D ivory tactile tiles, green checkmark (`✓`) on in-place tiles (no reliance on color alone), and orange pulse for hints.
  - Added multi-tile row/column slide, arrow key controls, exact BFS hint on 3×3 (Manhattan heuristic on 4×4–5×5), Undo, Reset same board, New board, and timer cleanup.
- **Test**: `tests/sliding-puzzle.spec.ts` (desktop + mobile) verifying LTR bounding boxes across 3×3/4×4/5×5, solvability, BFS hint, keyboard slide, undo, multi-tile row slide win, results, and Play Again.

### 1.2 Picture Puzzle (`games/picture-puzzle.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - `#ppGrid` inherited `dir="rtl"` from `<html>`, mirroring every row's columns horizontally so even solved pieces were split/reversed.
  - Tiny board (`164×136px` on desktop) and low-res `360×300` canvas with integer-floored slice widths that dropped edge pixels on 5–6 column grids.
  - Only one simple triangle/boat graphic across all 10 levels, no reference preview image, no drag-and-drop, no Hint/Undo/Reshuffle controls, and pause didn't lock tiles.
- **Fixes Applied**:
  - Enforced `dir="ltr"` / `direction: ltr` on `#ppGrid` and exact fractional canvas slicing on a crisp `720×540` canvas so seams align pixel-perfectly.
  - Created 5 rich Mediterranean & nature illustrations rotating across levels (Sailboat at Sunset, Mountain Village, Coastal Lighthouse, Sunflower Field, Garden Bridge).
  - Enlarged board with warm wooden frame, added toggleable side/top Reference Preview, Drag-and-Drop + Tap-to-Swap, Hint, Undo, Reshuffle, and seamless borderless reveal when solved.
- **Test**: `tests/picture-puzzle.spec.ts` (asserts `direction: ltr`, bounding-box `x` left-to-right, tile size ≥ 44px, preview toggle, hint, swap/undo, full solve to results & Play Again across desktop + mobile).

### 1.3 Animal Jigsaw (`games/animal-jigsaw.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - `#ajGrid` inherited `dir="rtl"` from `<html>`, flipping every row's columns horizontally and splitting the owl's face outward with an empty gap/hole down the middle.
  - Non-square grids on rotation levels (e.g., Level 7 `5×4`, Level 9 `6×5`) cut rectangular slices from a `360×360` canvas and forced them into square buttons, distorting & stretching the animal when rotated 90°.
  - Tiny `152×152px` board on desktop, only 2 drawings across 10 levels, no Undo, no step Hint, no Drag-and-Drop, and no visual indicator for rotated pieces.
- **Fixes Applied**:
  - Forced `dir="ltr"` / `direction: ltr` on `#ajGrid` and generated each source canvas at `(cols × 150) × (rows × 150)` so every individual tile is a true 1:1 square even on rectangular levels.
  - Designed 5 high-contrast, cheerful animal illustrations rotating across levels (Forest Owl, Ginger Cat, Happy Puppy, Baby Elephant, Colorful Butterfly).
  - Upgraded to warm wooden frame, visible toggleable Reference Preview card, `↻` badge on rotated pieces, Drag-and-Drop + Tap-to-Swap, Step Hint, Undo, and seamless borderless completion.
- **Test**: `tests/animal-jigsaw.spec.ts` (asserts `direction: ltr`, left-to-right bounding boxes, exact 1:1 square tiles on Level 7 `5×4`, rotate mode + undo on Level 6, preview toggle, step hint, full Level 1 solve & Play Again across desktop + mobile).

### 1.4 Backgammon (`games/backgammon.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - Illegal bearing-off overshoot: allowed bearing off from lower home points even when checkers remained on higher points.
  - Missing official must-play-both-dice and larger-die enforcement when rolling non-doubles.
  - Pause/Resume AI deadlock: pausing during the AI timer permanently froze the turn on `"תור המחשב..."`.
  - Flat spreadsheet-style boxes (`●×5`, `◆×3`) instead of triangular points & stacked discs, and mobile scrambled the 24 points into 4 confusing rows.
  - Missing turn Undo, Hint, New Game, Finish button, pip counter, and visual pip dice.
- **Fixes Applied**:
  - Implemented official Backgammon rules: strict bearing-off overshoot (highest occupied point only), must-use-both-dice and larger-die filter, bar re-entry priority, hitting blots, and pause-safe AI scheduling.
  - Rebuilt UI into a warm wooden 24-point Backgammon board with triangular mahogany/sand points, 3D stacked discs (with count badge above 5), center bar badges, visual 3D pip dice (dimmed when used), glowing movable/destination markers, and clean responsive 2-half layout on both desktop and mobile.
  - Added within-turn Undo, smart Hint, New Game, and Finish buttons.
- **Test**: `tests/backgammon.spec.ts` (verifies 15v15 setup, LTR geometry, bearing-off overshoot rule, larger-die rule, bar re-entry, pip dice, hint, undo, bearing off 15th checker to victory & Play Again across desktop + mobile).

### 1.5 Rubik's Cube (`games/rubiks-cube.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - Critical 3D rotation math bug on the `Z` axis (`F`/`B` moves): sticker normal mapping was inverted relative to coordinate rotation, pushing exterior stickers onto interior faces and leaving giant holes and floating colored panels inside the cube!
  - Flat paper-thin stickers without cubie chassis and broken backface test (`centerProj.z <= baseProj.z + 0.02`) caused faces to clip through each other.
  - Scramble could cancel itself out on Level 1 (`scrambleMoves: 2`), starting the cube already solved.
  - Plain text-only move buttons made it hard to tell which color face corresponds to Front/Right/Up, and there were no camera-angle buttons, Undo, or Hint.
- **Fixes Applied**:
  - Corrected exact SO(3) rigid-body 90° rotation mappings for all 3 axes (`x`, `y`, `z`) and verified standard WCA clockwise/counter-clockwise directions; added runtime outer-sticker integrity check.
  - Rebuilt 3D Canvas renderer with solid dark-plastic cubie bodies, crisp color+symbol stickers, true perspective camera-vector backface culling, and overlap-free back-to-front cubie painter's sorting.
  - Guaranteed non-cancelling scrambles, added color+symbol swatches to all 12 move buttons, added view-angle rotation buttons (Left/Right/Flip/Reset), Undo, and exact-path Hint.
- **Test**: `tests/rubiks-cube.spec.ts` (asserts outer-sticker integrity after every one of the 12 rotations and Level 10 full scramble, non-solved start, camera buttons, undo, hint-guided solve to results & Play Again across desktop + mobile).

### 1.6 Symbol Sudoku (`games/symbol-sudoku.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - `#suGrid` inherited `dir="rtl"` and had weak box divider styling.
  - Clue removal did not check solution uniqueness, allowing ambiguous boards with multiple solutions.
  - Plain monochrome Unicode shapes with no color+name coding, no row/col/box peer highlight, no Undo, no Hint, and no New Board button.
- **Fixes Applied**:
  - Added backtracking solution counter (`countSolutions`) so every generated 4×4 and 6×6 Sudoku board is guaranteed to have a **strictly unique solution**.
  - Forced `dir="ltr"` with thick dark sub-box borders and alternating warm box tinting.
  - Dual-coded all 6 symbols with distinct high-contrast colors + shapes + Hebrew labels in the palette, added row/column/box & same-symbol highlighting, Undo, Hint, New Board, and Backspace/Delete support.
- **Test**: `tests/symbol-sudoku.spec.ts` (asserts strictly 1 unique solution on Level 1 & Level 10, LTR layout, conflict flagging, undo, hint, full completion to results & Play Again across desktop + mobile).

### 1.7 Sokoban (`games/sokoban.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - `#skGrid` inherited `dir="rtl"`, flipping the warehouse horizontally so pressing Right (`►` / ArrowRight) moved the worker LEFT and pressing Left moved RIGHT!
  - Multiple original levels (Levels 2, 5, 6) were mathematically unsolvable (crates spawned flush against walls with goals off-wall or pinned against walls with no space to push).
  - Plain flat gray/white cells, no tap-to-move on board tiles, no corner deadlock warning, and no Hint.
- **Fixes Applied**:
  - Enforced `dir="ltr"` on `#skGrid` so D-pad, arrow keys, swipe, and board taps match screen directions 100%.
  - Replaced all 10 levels with handcrafted progressive puzzles (1–4 crates) mathematically verified solvable via an embedded A* solver.
  - Upgraded to warm dark-wood warehouse frame with textured stone walls, oak floorboards, glowing golden targets, emerald checkmark crates, tap-to-move cells, corner deadlock alerts, Undo, Reset, and A* next-step Hint.
- **Test**: `tests/sokoban.spec.ts` (mathematically verifies all 10 levels are solvable, verifies `►` moves visually right (`x` increases), tests hint, push, undo, completion & Play Again across desktop + mobile).

### 1.8 Light Beam Puzzle (`games/light-beam-puzzle.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - `#lbGrid` inherited `dir="rtl"`, flipping the board horizontally so the flashlight sat on the top-right shooting left while `/` and `\` mirror reflections behaved physically backwards!
  - No continuous beam graphic (only static yellow cell backgrounds & `✦` characters), literal markdown backticks in Hebrew instructions, no infinite-loop guard, and no Hint, Undo, or New Puzzle controls.
- **Fixes Applied**:
  - Enforced `dir="ltr"` so the flashlight sits at top-left shooting right and `/` & `\` mirrors reflect with 100% true visual optics.
  - Added a continuous glowing SVG laser beam overlay and crisp angled cyan-silver SVG mirrors, visited-state infinite-loop protection, and verified guaranteed-solvable puzzle generation.
  - Added Undo, exact misaligned-mirror Hint, New Puzzle button, and cleaned up Hebrew instruction text.
- **Test**: `tests/light-beam-puzzle.spec.ts` (asserts `direction: ltr`, `(0,0)` flashlight on left, SVG beam rendering, closed-loop termination guard, undo, hint-guided solve to results & Play Again across desktop + mobile).

### 1.9 Emoji Drop (`games/emoji-drop.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - Board frequently deadlocked with zero valid 4-in-a-row swaps after refills (no deadlock detection or reshuffle after init).
  - Original `ensurePlayableMove()` blindly overwrote 4 cells, sometimes creating pre-matched 4-in-a-row lines at start.
  - Missing `ended` lock allowed double-completing the session during the 850ms transition delay.
  - `#edGrid` inherited `dir="rtl"`, plain white tiles, no progress bar, no Hint, and no Reshuffle button.
- **Fixes Applied**:
  - Implemented `findAllValidSwaps()` and `buildPlayableBoard()` to guarantee zero pre-existing matches and ≥1 valid 4-match swap at init AND automatically after every cascade.
  - Added `ended` lock + `endTimer` cleanup, forced `dir="ltr"` on `#edGrid`, added pastel color-tinted tiles paired with clear emojis, visual progress bar, Hint (highlighting a real 4-match swap), and Reshuffle button.
- **Test**: `tests/emoji-drop.spec.ts` (asserts LTR grid, zero pre-matches, valid swap availability on Level 1 & Level 10, reshuffle safety, hint-guided valid swaps reaching target score to results & Play Again across desktop + mobile).

### 1.10 Color Connect (`games/color-connect.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - Original plain serpentine generator stacked all endpoints adjacently on one edge column (e.g., Red 1 right above Red 1, Blue 2 right above Blue 2 on the right edge!).
  - `#ccGrid` inherited `dir="rtl"`, paths rendered as plain filled squares with `•` instead of connected pipes, no pointer drag-to-draw, no backtracking on your own path, and no Undo/Hint/New Board controls.
- **Fixes Applied**:
  - Implemented randomized backbite Hamiltonian-path mutation generator ensuring organic, varied full-board solvable puzzles where every pair's endpoints are well-separated (Manhattan distance ≥ 2).
  - Forced `dir="ltr"` on `#ccGrid`, added smooth glowing SVG pipe overlays, numbered circular color+number endpoints, pointer drag-to-draw + tap-by-tap drawing, self-path backtracking, Undo, Hint (auto-connects one pair), Clear, and New Board.
- **Test**: `tests/color-connect.spec.ts` (verifies full-board coverage & endpoint separation ≥ 2 on Level 1 & Level 10, LTR layout, SVG pipe drawing, undo, hint completion to results & Play Again across desktop + mobile).

### 1.11 Word Clear (`games/word-clear.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - Gravity drop after erasing a word frequently shattered remaining embedded words and left zero valid Hebrew words on the board (permanent deadlock); on levels where `targetWords > size`, fewer than `targetWords` words were embedded initially.
  - Small 60-word dictionary rejected many everyday Hebrew words and did not normalize final-form letters (`ך ם ן ף ץ`) after gravity shifts.
  - Plain white tiles, no selection order indicator, no found-words display, no Hint, no Reshuffle, and no `ended` lock.
- **Fixes Applied**:
  - Expanded Hebrew dictionary to 180+ everyday words with final-letter normalization and added a live board word scanner (`findAvailableWord`) that guarantees playable words remain after every gravity drop (auto-refreshing if needed).
  - Kept natural Hebrew RTL letter order (`dir="rtl"`), upgraded to warm wooden-frame ivory Scrabble tiles with selection order numbers (`1, 2, 3`), found-words chip bar, Hint, and Reshuffle.
- **Test**: `tests/word-clear.spec.ts` (asserts Hebrew RTL right-to-left column order, available words on Level 1 & Level 10, hint, clearing + gravity without deadlock, completion to results & Play Again across desktop + mobile).

### 1.12 Maze (`games/maze.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - Stark black-and-white maze without breadcrumb trail, no Hint, no Undo, and no New Maze button.
  - Window keyboard listener fired even when on the Instructions or Results screen; `pause()` did not disable D-pad buttons; clicking a corridor only moved 1 cell.
  - Hebrew typo `"בחצי המקלדת"` instead of `"בחיצי המקלדת"`.
- **Fixes Applied**:
  - Upgraded to warm garden-hedge walls & parchment stone paths on a crisp `520×520` canvas with soft blue walked breadcrumb trail and glossy player avatar.
  - Added BFS shortest-path solver powering a golden dotted Hint path, Undo, New Maze, smooth straight-corridor click walking, active-screen keyboard guard, and pause-safe controls.
- **Test**: `tests/maze.spec.ts` (verifies guaranteed BFS solvability on Level 1 & Level 10, wall collision, hint path, undo, full D-pad walkthrough to exit & Play Again across desktop + mobile).

### 1.13 Thinking City (`games/thinking-city.html`) — Fixed ✅
- **Bugs Found during Live Play-Test**:
  - Math questions and number sequences (`3, 6, 9, ?`, `4 × 5 + 3 = ?`) rendered inside RTL prose without LTR isolation, flipping order visually.
  - Option generator on difficulty 2 could produce duplicate answer buttons whenever `step === 3` (`ans + step === ans + 3`).
  - Plain 4×4 box grid didn't resemble a Monopoly loop, had no visual die, no `ended` lock during the 700ms completion timeout, and wasted turns without challenges when low on cash.
- **Fixes Applied**:
  - Rebuilt into a color-coded 5×5 Monopoly perimeter loop (responsive 2-column ordered layout on mobile) with central City Park hub, live 3D pip die, numbered street cards, and Finish/New Game buttons.
  - Wrapped all math expressions and number sequences in LTR-isolated spans (`.ltr-math`), guaranteed 4 strictly unique answer options, added low-cash earning challenges (+₪50), and added `ended` + `endTimer` safety.
- **Test**: `tests/thinking-city.spec.ts` (verifies 16 squares, 3D die, LTR-isolated math, 4 strictly unique answer buttons, rolling/answering/buying properties to completion & Play Again across desktop + mobile).

---

## Phase 2 — New Game Addition

### 2.1 Classic 9×9 Sudoku (`games/sudoku.html`) — Added & Verified ✅
- **Branch**: `feat/classic-sudoku` (unmerged — pending user review before merge to `master` and push to remote).
- **Design & Engine**:
  - Classic 9×9 Sudoku (`1–9`) with a bitmask MRV backtracking generator & uniqueness counter (`countSolutions`) guaranteeing strictly 1 unique solution across all 10 levels (Levels 1–4 verified solvable via Naked/Hidden Singles alone; Levels 5–10 scale up to challenging boards).
  - Senior-friendly dual-platform UX: RTL Hebrew interface with strict `dir="ltr"` 9×9 grid & numpad, high-contrast warm palette + `senior-theme.css` (`א` / `א+` / `א++` & `WCAG AAA` high-contrast support), clear 3×3 borders, alternating box tinting, distinct underlined givens vs. blue user digits, row/column/box & same-digit highlighting, conflict indicators (`!` + red highlight + gentle Hebrew warning), Pencil Notes (`3×3` mini-grid inside cells with auto-cleanup and Undo restoration), Smart Logical Hints (wrong-cell fix, Naked Single, Hidden Single), full keyboard navigation (`Arrows`, `1–9`, `N`, `Backspace`, `Ctrl+Z`), and responsive Desktop (2-column + 3×3 numpad) & Mobile (`5×2` thumb-zone numpad + 2-column actions) layouts.
- **AI Playtest Findings & Fixes**:
  - Live desktop & mobile browser playtesting caught a flex-wrapping issue in `#screen-instructions .rules-list li` where `senior-theme.css`'s `display: flex` split inline `<strong>` / `<span dir="ltr">` elements onto separate vertical lines; wrapped rule text inside a single `<span>` per `<li>`.
  - Refined conflict `'!'` badge padding, kept `#suSelectedText` single-line, and streamlined mobile HUD chips so the entire 9×9 board and `5×2` numpad appear together cleanly on `390×844` mobile screens.
- **Test**: `tests/sudoku.spec.ts` (verifies unique-solution 9×9 grids across Levels 1/5/10, LTR ordering, `>= 48px` touch targets, `xlarge` font + `high` contrast with 0 horizontal overflow, pause/resume, conflict detection on both colliding cells, pencil notes + auto-clean + Undo restoration, keyboard input, smart logical hint, full UI completion to results & Play Again, and `index.html` catalog integration across desktop + mobile).
