# Active Thinking — Full 51-Game Audit, Fix & TypeScript Playwright Pre-Deploy Test Plan

## 1. Current Repository State & Prerequisites

- **Games on disk**: **51 HTML games** under `games/*.html` (all sharing `games/senior-theme.css`, `games/players.js`, and the 3-screen shell: Instructions → Play → Results + `window.ActiveThinkingGame`).
- **Test & Pre-Deploy Stack**: TypeScript + Playwright (`playwright.config.ts`, `tsconfig.json`, `tests/helpers/game-shell.ts`, `tests/**/*.spec.ts`, `tests/static-server.js`) and GitHub Actions workflow `.github/workflows/pre-deploy-tests.yml` running `npm run typecheck && npm test` before every deploy.

---

## 2. Git Branching & Merge Discipline

Every change is isolated to its own branch and merged into `master` one by one only after TypeScript typecheck and Playwright tests pass:

1. **Infrastructure branches (Completed & Merged)**:
   - `chore/playwright-setup` — Initial Playwright framework, local static server, GitHub Actions pre-deploy workflow.
   - `chore/playwright-typescript` — Migrated Playwright config, helpers, and tests to strict TypeScript (`*.ts` + `tsconfig.json` + `npm run typecheck`) and saved this plan into `plan/`.
2. **Per-game branches**: `fix/<game-slug>` (e.g., `fix/solitaire`, `fix/chess`, `fix/checkers`, `fix/mahjong`, …)
   - One branch per game containing:
     - Functional bug fixes, rule corrections (verified against official rules online where needed), and visual/UX improvements to `games/<game-slug>.html`.
     - Dedicated TypeScript Playwright test file `tests/<game-slug>.spec.ts`.
   - Verified locally with `npm run typecheck && npx playwright test tests/<game-slug>.spec.ts` (desktop + mobile viewports, zero console/page errors).
   - Committed on `fix/<game-slug>`, then merged cleanly into `master` (`git merge --no-ff fix/<game-slug>`) one by one.
3. **Final pre-deploy verification**: Run `npm run predeploy` (`npm run typecheck && npm test`) on `master` across all 51 specs + hub (`index.html`).

---

## 3. Standard Quality & Playwright Test Bar (Every Game)

For **each** of the 51 games, we will audit both **rules/logic** and **visuals/usability**, and write a dedicated `tests/<game-slug>.spec.ts` that asserts:

1. **Clean Load & Shell Integrity**: No `console.error`, no uncaught `pageerror`, no broken assets, Hebrew RTL rendering, level selector (1–10) works, and `#btnStartSession` transitions to `#screen-play`.
2. **Real Gameplay & Rule Enforcement**:
   - Exercises the actual game mechanics (legal vs. illegal moves, scoring, win/loss/round progression, undo/hint/pause/resume, and level-specific differences).
   - For classic games (Solitaire, Chess, Checkers, Mahjong, Rubik's Cube, Sudoku, Sokoban, Sliding Puzzle, Maze, Stroop, N-Back, Trail Making, etc.), rules are verified against official game rules online.
3. **Layout & Visual Sanity (Desktop + Mobile)**:
   - No horizontal overflow (`scrollWidth <= clientWidth`), all primary controls visible and clickable (≥ 44px touch targets on mobile), cards/tiles/board elements do not clip or overlap unintentionally.
4. **Session Completion & Adaptation**:
   - Completing or ending a session transitions to `#screen-results`, displays score/accuracy/reaction time/level adaptation banner, records history, and `btnPlayAgain` cleanly resets state.

---

## 4. Phased Rollout Across All 51 Games

### Phase 0 — Infrastructure & Pilot (Completed)
- [x] `chore/playwright-setup` — Playwright config, local server, shared helpers, GitHub Actions pre-deploy workflow.
- [x] `fix/solitaire` — Full Klondike Solitaire bug fixes, green-felt visual redesign, drag-and-drop + click + double-click + draw-3 fan + auto-complete + hint + new deal + Playwright test.
- [x] `chore/playwright-typescript` — Migrated Playwright config, helpers, and `tests/solitaire.spec.ts` to TypeScript + saved plan to `plan/playwright-audit-and-test-plan.md`.

### Phase 1 — Classic Board, Card & Spatial Puzzles (Bonus Games — 14 remaining)
Highest rule complexity; research official rules where needed:
- [ ] `fix/chess` (`games/chess.html` + `tests/chess.spec.ts`) — Castling, en passant, pawn promotion, check/checkmate/stalemate, AI legality, board visuals
- [ ] `fix/checkers` (`games/checkers.html` + `tests/checkers.spec.ts`) — Mandatory captures, multi-jumps, kinging, draw/win detection, board visuals
- [ ] `fix/mahjong` (`games/mahjong.html` + `tests/mahjong.spec.ts`) — Free-tile rule (left/right + unblocked top), solvable deal generation, reshuffle/hint, tile visuals
- [ ] `fix/rubiks-cube` (`games/rubiks-cube.html` + `tests/rubiks-cube.spec.ts`) — 3D face rotation accuracy, scramble/solve detection, controls & visual clarity
- [ ] `fix/symbol-sudoku` (`games/symbol-sudoku.html` + `tests/symbol-sudoku.spec.ts`) — Unique valid Sudoku grids, row/col/box validation, candidate/hint/conflict visuals
- [ ] `fix/sokoban` (`games/sokoban.html` + `tests/sokoban.spec.ts`) — Box-pushing rules, deadlock awareness, undo, level progression, tile visuals
- [ ] `fix/sliding-puzzle` (`games/sliding-puzzle.html` + `tests/sliding-puzzle.spec.ts`) — Guaranteed solvable permutations (inversion parity), slide animation, win detection
- [ ] `fix/picture-puzzle` (`games/picture-puzzle.html` + `tests/picture-puzzle.spec.ts`) — Piece swapping/placement, crisp artwork rendering, completion check
- [ ] `fix/light-beam-puzzle` (`games/light-beam-puzzle.html` + `tests/light-beam-puzzle.spec.ts`) — Ray-tracing reflection physics, loop prevention, diamond illumination check
- [ ] `fix/emoji-drop` (`games/emoji-drop.html` + `tests/emoji-drop.spec.ts`) — Match-4 detection, gravity/cascades, swap validation, deadlock handling
- [ ] `fix/color-connect` (`games/color-connect.html` + `tests/color-connect.spec.ts`) — Non-crossing paths, full-board coverage / pair completion, touch/mouse drawing
- [ ] `fix/word-clear` (`games/word-clear.html` + `tests/word-clear.spec.ts`) — Hebrew RTL word search selection, valid dictionary words, highlight & completion
- [ ] `fix/maze` (`games/maze.html` + `tests/maze.spec.ts`) — Guaranteed solvable maze generation, keyboard + tap/click movement, wall collision
- [ ] `fix/thinking-city` (`games/thinking-city.html` + `tests/thinking-city.spec.ts`) — Board progression, trivia/puzzle mechanics, property buying, end-game state

### Phase 2 — Logic & Problem Solving (9 games)
- [ ] `fix/pattern-recognition` (`games/pattern-recognition.html` + `tests/pattern-recognition.spec.ts`)
- [ ] `fix/mind-mosaic` (`games/mind-mosaic.html` + `tests/mind-mosaic.spec.ts`)
- [ ] `fix/quantum-tiles` (`games/quantum-tiles.html` + `tests/quantum-tiles.spec.ts`)
- [ ] `fix/shape-fit` (`games/shape-fit.html` + `tests/shape-fit.spec.ts`)
- [ ] `fix/shape-cipher` (`games/shape-cipher.html` + `tests/shape-cipher.spec.ts`)
- [ ] `fix/mental-rotation` (`games/mental-rotation.html` + `tests/mental-rotation.spec.ts`)
- [ ] `fix/logic-scales` (`games/logic-scales.html` + `tests/logic-scales.spec.ts`)
- [ ] `fix/shopping-trip` (`games/shopping-trip.html` + `tests/shopping-trip.spec.ts`)
- [ ] `fix/animal-jigsaw` (`games/animal-jigsaw.html` + `tests/animal-jigsaw.spec.ts`)

### Phase 3 — Flexibility & Processing Speed (5 games)
- [ ] `fix/mind-shift` (`games/mind-shift.html` + `tests/mind-shift.spec.ts`)
- [ ] `fix/track-switcher` (`games/track-switcher.html` + `tests/track-switcher.spec.ts`)
- [ ] `fix/quick-perception` (`games/quick-perception.html` + `tests/quick-perception.spec.ts`)
- [ ] `fix/trail-making` (`games/trail-making.html` + `tests/trail-making.spec.ts`)
- [ ] `fix/sum-clash` (`games/sum-clash.html` + `tests/sum-clash.spec.ts`)

### Phase 4 — Attention & Concentration (6 games)
- [ ] `fix/stroop-test` (`games/stroop-test.html` + `tests/stroop-test.spec.ts`)
- [ ] `fix/object-identification` (`games/object-identification.html` + `tests/object-identification.spec.ts`)
- [ ] `fix/radar-scanner` (`games/radar-scanner.html` + `tests/radar-scanner.spec.ts`)
- [ ] `fix/target-tracker` (`games/target-tracker.html` + `tests/target-tracker.spec.ts`)
- [ ] `fix/candy-factory` (`games/candy-factory.html` + `tests/candy-factory.spec.ts`)
- [ ] `fix/shell-game` (`games/shell-game.html` + `tests/shell-game.spec.ts`)

### Phase 5 — Memory Games (16 games)
- [ ] `fix/memory-game` (`games/memory-game.html` + `tests/memory-game.spec.ts`)
- [ ] `fix/quantitative-memory` (`games/quantitative-memory.html` + `tests/quantitative-memory.spec.ts`)
- [ ] `fix/serial-memory` (`games/serial-memory.html` + `tests/serial-memory.spec.ts`)
- [ ] `fix/n-back` (`games/n-back.html` + `tests/n-back.spec.ts`)
- [ ] `fix/verbal-numeric-memory` (`games/verbal-numeric-memory.html` + `tests/verbal-numeric-memory.spec.ts`)
- [ ] `fix/sequence-forge` (`games/sequence-forge.html` + `tests/sequence-forge.spec.ts`)
- [ ] `fix/shape-sequencer` (`games/shape-sequencer.html` + `tests/shape-sequencer.spec.ts`)
- [ ] `fix/emoji-factory` (`games/emoji-factory.html` + `tests/emoji-factory.spec.ts`)
- [ ] `fix/quantum-memory-maze` (`games/quantum-memory-maze.html` + `tests/quantum-memory-maze.spec.ts`)
- [ ] `fix/synapse-sprinter` (`games/synapse-sprinter.html` + `tests/synapse-sprinter.spec.ts`)
- [ ] `fix/mind-weaver` (`games/mind-weaver.html` + `tests/mind-weaver.spec.ts`)
- [ ] `fix/fast-food-memory` (`games/fast-food-memory.html` + `tests/fast-food-memory.spec.ts`)
- [ ] `fix/constellation` (`games/constellation.html` + `tests/constellation.spec.ts`)
- [ ] `fix/name-cafe` (`games/name-cafe.html` + `tests/name-cafe.spec.ts`)
- [ ] `fix/city-drive` (`games/city-drive.html` + `tests/city-drive.spec.ts`)
- [ ] `fix/code-breach` (`games/code-breach.html` + `tests/code-breach.spec.ts`)

### Phase 6 — Hub & Final Pre-Deploy Gate
- [ ] `test/hub-catalog` (`tests/hub.spec.ts`) — Verifies all 51 game links in `index.html`, search/category filters, and player profile/comfort controls.

---

## 5. Pre-Deploy Automation

- **Local command**: `npm run predeploy` runs `npm run typecheck && npm test` against a local static server serving the repository root.
- **GitHub Actions (`.github/workflows/pre-deploy-tests.yml`)**: Automatically runs `npm ci`, `npm run typecheck`, `npx playwright install --with-deps chromium`, and `npm test` on every push and pull request to `master`.
