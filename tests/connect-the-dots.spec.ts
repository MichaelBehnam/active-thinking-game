import { test, expect, type Page } from '@playwright/test';
import {
  trackPageErrors,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface DotSpec {
  index: number;
  number: number;
  label: string;
  x: number;
  y: number;
  lx: number;
  ly: number;
  connected: boolean;
}

interface PuzzleSummary {
  level: number;
  id: string;
  icon: string;
  title: string;
  subtitle: string;
  dots: number;
  dotsCount: number;
  closeLoop: boolean;
  regionCount: number;
}

interface PuzzleMeta {
  level: number;
  id: string;
  icon: string;
  title: string;
  dotsCount: number;
  regionCount: number;
  closeLoop: boolean;
  preferOutward: boolean;
}

interface ActiveTwist {
  id: string;
  mode: string;
  label: string;
  ruleText: string;
  labels: string[];
  hideGuides: boolean;
  hideStartArrow: boolean;
}

interface ConnectTheDotsGlobal {
  id: string;
  skills: string[];
  level: number;
  maxLevel: number;
  totalPuzzles: number;
  phase: 'instructions' | 'connecting' | 'coloring' | 'results';
  difficultyMode: string;
  activeTwist: ActiveTwist | null;
  puzzle: PuzzleSummary | null;
  dots: DotSpec[];
  nextIndex: number;
  nextLabel: string;
  errors: number;
  hintsUsed: number;
  score: number;
  coloredCount: number;
  init: (level: number, options?: { puzzleId?: string; avoidPuzzleId?: string; difficultyMode?: string }) => void;
  start: () => void;
  switchPuzzle: () => void;
  getAllPuzzlesMeta: () => PuzzleMeta[];
}

interface PlayerGameStats {
  gamesPlayed: number;
  bestScore: number;
  lastLevel: number;
  history: Array<{ level: number; score: number; accuracy: number }>;
}

interface PlayersApi {
  getActivePlayer: () => {
    id: string;
    name: string;
    games: Record<string, PlayerGameStats>;
  } | null;
}

async function getGameState(page: Page): Promise<Omit<ConnectTheDotsGlobal, 'init' | 'start' | 'switchPuzzle' | 'getAllPuzzlesMeta'>> {
  return page.evaluate(() => {
    const g = (window as unknown as { ActiveThinkingGame: ConnectTheDotsGlobal }).ActiveThinkingGame;
    return {
      id: g.id,
      skills: [...g.skills],
      level: g.level,
      maxLevel: g.maxLevel,
      totalPuzzles: g.totalPuzzles,
      phase: g.phase,
      difficultyMode: g.difficultyMode,
      activeTwist: g.activeTwist ? { ...g.activeTwist, labels: [...g.activeTwist.labels] } : null,
      puzzle: g.puzzle ? { ...g.puzzle } : null,
      dots: g.dots.map((d) => ({ ...d })),
      nextIndex: g.nextIndex,
      nextLabel: g.nextLabel,
      errors: g.errors,
      hintsUsed: g.hintsUsed,
      score: g.score,
      coloredCount: g.coloredCount
    };
  });
}

async function openConnectTheDots(page: Page, level = 1, difficultyMode?: string): Promise<void> {
  await page.goto('/games/connect-the-dots.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#screen-instructions')).toHaveClass(/active/);
  await page.locator('#levelSelect').selectOption(String(level));
  if (difficultyMode) {
    await page.locator('#difficultySelect').selectOption(difficultyMode);
  }
  await page.locator('#btnStartSession').click();
  await expect(page.locator('#screen-play')).toHaveClass(/active/);
}

async function connectAllDotsInOrder(page: Page, totalDots: number): Promise<void> {
  for (let num = 1; num <= totalDots; num++) {
    await page.locator(`#dotsLayer .dot-group[data-dot-number="${num}"] .dot-core`).click();
  }
}

test.describe('Connect the Dots (נקודה לנקודה) — games/connect-the-dots.html', () => {
  test('validates all 15 levels and 30 unique puzzles programmatically with zero label overlaps and valid regions', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    await page.goto('/games/connect-the-dots.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#levelSelect option')).toHaveCount(15);
    await expect(page.locator('#difficultySelect option')).toHaveCount(7);

    // Start play screen so #dotsSvg is rendered and SVG getBBox() returns true geometry
    await page.locator('#difficultySelect').selectOption('classic');
    await page.locator('#btnStartSession').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    const audit = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: ConnectTheDotsGlobal }).ActiveThinkingGame;
      const allMeta = g.getAllPuzzlesMeta();
      const seenIds = new Set<string>();
      const countByLevel: Record<number, number> = {};
      const issues: string[] = [];

      const checkLabelLayout = (tag: string, expectedDots: number, expectedRegions: number): void => {
        const dotGroups = document.querySelectorAll('#dotsLayer .dot-group');
        const labelEls = Array.from(document.querySelectorAll('#dotsLayer .dot-label')) as SVGTextElement[];
        const regions = document.querySelectorAll('#coloringRegions .color-region');

        if (dotGroups.length !== expectedDots) {
          issues.push(`${tag}: expected ${expectedDots} dot groups, got ${dotGroups.length}`);
        }
        if (labelEls.length !== expectedDots) {
          issues.push(`${tag}: expected ${expectedDots} labels, got ${labelEls.length}`);
        }
        if (regions.length !== expectedRegions || regions.length === 0) {
          issues.push(`${tag}: invalid color regions count ${regions.length} (expected ${expectedRegions})`);
        }

        const boxes = labelEls.map((el, idx) => {
          const b = el.getBBox();
          if (b.x < 0 || b.y < 0 || b.x + b.width > 640 || b.y + b.height > 500) {
            issues.push(`${tag}: label[${idx}] ("${el.textContent}") clipped outside viewBox (${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)}x${Math.round(b.height)})`);
          }
          return { idx, text: el.textContent || '', x: b.x, y: b.y, w: b.width, h: b.height };
        });

        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i];
            const b = boxes[j];
            const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
            const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
            if (ox > 0 && oy > 0) {
              issues.push(`${tag}: labels "${a.text}" and "${b.text}" overlap by ${ox.toFixed(1)}x${oy.toFixed(1)}px`);
            }
          }
        }
      };

      for (const p of allMeta) {
        if (seenIds.has(p.id)) {
          issues.push(`Duplicate puzzle ID: ${p.id}`);
        }
        seenIds.add(p.id);
        countByLevel[p.level] = (countByLevel[p.level] || 0) + 1;

        g.init(p.level, { puzzleId: p.id, difficultyMode: 'classic' });
        checkLabelLayout(`L${p.level}/${p.id}/classic`, p.dotsCount, p.regionCount);

        // Also audit dense Level 15 puzzles under Hebrew and Skip modes
        if (p.level === 15) {
          g.init(p.level, { puzzleId: p.id, difficultyMode: 'hebrew' });
          checkLabelLayout(`L${p.level}/${p.id}/hebrew`, p.dotsCount, p.regionCount);

          g.init(p.level, { puzzleId: p.id, difficultyMode: 'skip' });
          checkLabelLayout(`L${p.level}/${p.id}/skip`, p.dotsCount, p.regionCount);
        }
      }

      return {
        maxLevel: g.maxLevel,
        totalPuzzles: g.totalPuzzles,
        metaCount: allMeta.length,
        uniqueIdCount: seenIds.size,
        countByLevel,
        minDotsL1: Math.min(...allMeta.filter((p) => p.level === 1).map((p) => p.dotsCount)),
        maxDotsL15: Math.max(...allMeta.filter((p) => p.level === 15).map((p) => p.dotsCount)),
        issues
      };
    });

    expect(audit.maxLevel).toBe(15);
    expect(audit.totalPuzzles).toBe(30);
    expect(audit.metaCount).toBe(30);
    expect(audit.uniqueIdCount).toBe(30);
    for (let lvl = 1; lvl <= 15; lvl++) {
      expect(audit.countByLevel[lvl], `Level ${lvl} should have exactly 2 puzzles`).toBe(2);
    }
    expect(audit.minDotsL1).toBeGreaterThanOrEqual(14);
    expect(audit.maxDotsL15).toBeGreaterThanOrEqual(56);
    expect(audit.issues, `Puzzle audit issues:\n${audit.issues.join('\n')}`).toEqual([]);

    errTracker.expectNoErrors();
  });

  test('renders Levels 1, 8, and 15 with >=48px touch targets, xlarge + high contrast zero overflow, and Pause/Resume', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    const levelChecks: Array<{ level: number; minDots: number }> = [
      { level: 1, minDots: 16 },
      { level: 8, minDots: 36 },
      { level: 15, minDots: 58 }
    ];

    for (const { level, minDots } of levelChecks) {
      await page.goto('/games/connect-the-dots.html', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#screen-instructions')).toHaveClass(/active/);
      await assertNoHorizontalOverflow(page);

      const startBtnHeight = await page.locator('#btnStartSession').evaluate((el) => el.getBoundingClientRect().height);
      expect(startBtnHeight).toBeGreaterThanOrEqual(48);

      await page.locator('#levelSelect').selectOption(String(level));
      await page.locator('#difficultySelect').selectOption('classic');
      await page.locator('#btnStartSession').click();
      await expect(page.locator('#screen-play')).toHaveClass(/active/);
      await assertNoHorizontalOverflow(page);

      await expect(page.locator('#dotsSvg')).toBeVisible();
      await expect(page.locator('#modeBadgePlay')).toBeVisible();
      await expect(page.locator('#startArrowHint')).toBeVisible();
      await expect(page.locator('#startArrowHint')).not.toHaveClass(/hidden/);

      const state = await getGameState(page);
      expect(state.id).toBe('connect-the-dots');
      expect(state.skills).toEqual(['attention', 'speed']);
      expect(state.level).toBe(level);
      expect(state.maxLevel).toBe(15);
      expect(state.totalPuzzles).toBe(30);
      expect(state.phase).toBe('connecting');
      expect(state.difficultyMode).toBe('classic');
      expect(state.puzzle?.dotsCount).toBeGreaterThanOrEqual(minDots);
      expect(state.dots).toHaveLength(state.puzzle!.dotsCount);
      expect(state.nextIndex).toBe(0);
      expect(state.nextLabel).toBe('1');
      await expect(page.locator('#dotsLayer .dot-group')).toHaveCount(state.dots.length);

      // Verify all play HUD action buttons (#btnNewPuzzle, #btnHint, #btnPause) meet >= 48px height
      const minPlayBtnHeight = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('#screen-play .hud-actions .btn'));
        return Math.min(...btns.map((el) => el.getBoundingClientRect().height));
      });
      expect(minPlayBtnHeight).toBeGreaterThanOrEqual(48);

      // Verify xlarge font + high contrast mode has zero horizontal overflow
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-font-size', 'xlarge');
        document.documentElement.setAttribute('data-contrast', 'high');
      });
      await assertNoHorizontalOverflow(page);

      await page.evaluate(() => {
        document.documentElement.setAttribute('data-font-size', 'normal');
        document.documentElement.setAttribute('data-contrast', 'normal');
      });

      await verifyPauseAndResume(page);
    }

    errTracker.expectNoErrors();
  });

  test('supports all 7 difficulty modes with accurate sequence labels and mystery/expert visual rules', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    await page.goto('/games/connect-the-dots.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#difficultySelect')).toHaveValue('varied');

    const optionValues = await page.locator('#difficultySelect option').evaluateAll((opts) =>
      opts.map((o) => (o as HTMLOptionElement).value)
    );
    expect(optionValues).toEqual(['varied', 'classic', 'skip', 'countdown', 'hebrew', 'mystery', 'expert']);

    // 1. Classic mode
    await openConnectTheDots(page, 1, 'classic');
    let state = await getGameState(page);
    expect(state.activeTwist?.id).toBe('classic');
    expect(state.activeTwist?.labels.slice(0, 5)).toEqual(['1', '2', '3', '4', '5']);
    expect(state.activeTwist?.hideGuides).toBe(false);
    expect(state.activeTwist?.hideStartArrow).toBe(false);
    await expect(page.locator('#dotsSvg')).not.toHaveClass(/is-mystery/);
    await expect(page.locator('#startArrowHint')).not.toHaveClass(/hidden/);
    const classicGuidesDisplay = await page.locator('#dotsSvg .puzzle-guides').evaluate((el) => getComputedStyle(el).display);
    expect(classicGuidesDisplay).not.toBe('none');

    // 2. Skip-counting mode + rotation on switch
    await openConnectTheDots(page, 2, 'skip');
    state = await getGameState(page);
    const skip1Id = state.activeTwist?.id;
    const skip1Nums = (state.activeTwist?.labels || []).map(Number);
    const step1 = skip1Nums[1] - skip1Nums[0];
    expect([2, 3, 5]).toContain(step1);
    for (let i = 1; i < skip1Nums.length; i++) {
      expect(skip1Nums[i] - skip1Nums[i - 1]).toBe(step1);
    }
    await page.locator('#btnNewPuzzle').click();
    state = await getGameState(page);
    expect(state.activeTwist?.id).not.toBe(skip1Id);

    // 3. Countdown mode (N down to 1)
    await openConnectTheDots(page, 1, 'countdown');
    state = await getGameState(page);
    const nCount = state.dots.length;
    expect(state.activeTwist?.id).toBe('countdown');
    expect(state.activeTwist?.labels[0]).toBe(String(nCount));
    expect(state.activeTwist?.labels[1]).toBe(String(nCount - 1));
    expect(state.activeTwist?.labels[nCount - 1]).toBe('1');
    expect(state.nextLabel).toBe(String(nCount));
    await expect(page.locator('#dotsLayer .dot-group[data-dot-index="0"] .dot-label')).toHaveText(String(nCount));

    // 4. Hebrew alternating numbers & letters (including Level 15 wrap past 22 letters)
    await openConnectTheDots(page, 1, 'hebrew');
    state = await getGameState(page);
    expect(state.activeTwist?.labels.slice(0, 6)).toEqual(['1', 'א', '2', 'ב', '3', 'ג']);
    await expect(page.locator('#dotsLayer .dot-group[data-dot-index="1"] .dot-label')).toHaveText('א');

    await openConnectTheDots(page, 15, 'hebrew');
    state = await getGameState(page);
    expect(state.dots.length).toBeGreaterThanOrEqual(56);
    expect(state.activeTwist?.labels[43]).toBe('ת'); // 22nd letter (index 43 -> k=21 -> ת)
    expect(state.activeTwist?.labels[45]).toBe('א2'); // 23rd letter cycles cleanly

    // 5. Mystery mode hides guides during connecting and reveals picture in coloring phase
    await openConnectTheDots(page, 1, 'mystery');
    state = await getGameState(page);
    const hiddenTitle = state.puzzle!.title;
    expect(state.activeTwist?.hideGuides).toBe(true);
    await expect(page.locator('#dotsSvg')).toHaveClass(/is-mystery/);
    await expect(page.locator('#puzzleTitleLabel')).toContainText('ציור הפתעה');
    await expect(page.locator('#startArrowHint')).not.toHaveClass(/hidden/);

    const mysteryGuidesDuringConnect = await page.locator('#dotsSvg .puzzle-guides').evaluate((el) => getComputedStyle(el).display);
    const mysteryOverlayDuringConnect = await page.locator('#dotsSvg .puzzle-overlay-art').evaluate((el) => getComputedStyle(el).display);
    expect(mysteryGuidesDuringConnect).toBe('none');
    expect(mysteryOverlayDuringConnect).toBe('none');

    await connectAllDotsInOrder(page, state.dots.length);
    await expect(page.locator('#dotsSvg')).toHaveClass(/is-coloring/);
    await expect(page.locator('#puzzleTitleLabel')).toContainText(hiddenTitle);
    const mysteryOverlayRevealed = await page.locator('#dotsSvg .puzzle-overlay-art').evaluate((el) => getComputedStyle(el).display);
    expect(mysteryOverlayRevealed).not.toBe('none');

    // 6. Expert mode hides guides AND hides starter arrow AND uses non-classic sequence
    await openConnectTheDots(page, 3, 'expert');
    state = await getGameState(page);
    expect(state.activeTwist?.mode).toBe('expert');
    expect(state.activeTwist?.hideGuides).toBe(true);
    expect(state.activeTwist?.hideStartArrow).toBe(true);
    expect(state.activeTwist?.id).not.toBe('classic');
    await expect(page.locator('#dotsSvg')).toHaveClass(/is-mystery/);
    await expect(page.locator('#startArrowHint')).toHaveClass(/hidden/);
    const expertGuidesDisplay = await page.locator('#dotsSvg .puzzle-guides').evaluate((el) => getComputedStyle(el).display);
    expect(expertGuidesDisplay).toBe('none');

    errTracker.expectNoErrors();
  });

  test('changes puzzle and challenge twist across plays via #btnNewPuzzle and varied mode', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    // Default difficulty mode is 'varied'
    await openConnectTheDots(page, 1);
    const s1 = await getGameState(page);
    expect(s1.difficultyMode).toBe('varied');

    // Clicking #btnNewPuzzle switches to the other puzzle on Level 1 AND changes the challenge twist
    await page.locator('#btnNewPuzzle').click();
    const s2 = await getGameState(page);
    expect(s2.level).toBe(1);
    expect(s2.puzzle?.id).not.toBe(s1.puzzle?.id);
    expect(s2.activeTwist?.id).not.toBe(s1.activeTwist?.id);
    await expect(page.locator('#modeBadgePlay')).toContainText(s2.activeTwist!.label);

    // Clicking #btnNewPuzzle a second time switches again with another fresh twist
    await page.locator('#btnNewPuzzle').click();
    const s3 = await getGameState(page);
    expect(s3.level).toBe(1);
    expect(s3.puzzle?.id).not.toBe(s2.puzzle?.id);
    expect(s3.activeTwist?.id).not.toBe(s2.activeTwist?.id);

    // Starting a new game from instructions in varied mode also rotates puzzle and twist
    await page.locator('#btnPause').click();
    await page.locator('#btnQuitToInstructions').click();
    await expect(page.locator('#screen-instructions')).toHaveClass(/active/);
    await page.locator('#btnStartSession').click();

    const s4 = await getGameState(page);
    expect(s4.puzzle?.id).not.toBe(s3.puzzle?.id);
    expect(s4.activeTwist?.id).not.toBe(s3.activeTwist?.id);

    errTracker.expectNoErrors();
  });

  test('completes Level 1 gameplay, coloring, results -> Level 2, and saves Level 15 cleanly in players.js', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    // Part A: Level 1 full gameplay -> coloring -> results -> Play Again (Level 2)
    await openConnectTheDots(page, 1, 'classic');
    let state = await getGameState(page);
    expect(state.puzzle?.id).toBe('smiling-lion');
    expect(state.dots).toHaveLength(18);

    // Wrong dot (dot 5 instead of dot 1) shows gentle warning without advancing
    await page.locator('#dotsLayer .dot-group[data-dot-number="5"] .dot-core').click();
    await expect(page.locator('#statusBanner')).toHaveClass(/warn/);
    state = await getGameState(page);
    expect(state.nextIndex).toBe(0);
    expect(state.errors).toBe(1);

    // Hint highlights dot 1
    await page.locator('#btnHint').click();
    await expect(page.locator('#dotsLayer .dot-group[data-dot-number="1"]')).toHaveClass(/is-hinted/);
    state = await getGameState(page);
    expect(state.hintsUsed).toBe(1);

    // Connect dot 1, double-tap dot 1 ignored, connect dot 2 hides start arrow
    await page.locator('#dotsLayer .dot-group[data-dot-number="1"] .dot-core').click();
    await expect(page.locator('#dotsLayer .dot-group[data-dot-number="1"]')).toHaveClass(/is-connected/);
    await page.locator('#dotsLayer .dot-group[data-dot-number="1"] .dot-core').click();
    state = await getGameState(page);
    expect(state.nextIndex).toBe(1);
    expect(state.errors).toBe(1);

    await page.locator('#dotsLayer .dot-group[data-dot-number="2"] .dot-core').click();
    await expect(page.locator('#connectedLines .connected-line')).toHaveCount(1);
    await expect(page.locator('#startArrowHint')).toHaveClass(/hidden/);

    // Connect remaining dots 3..18 -> draws all 18 loop segments & enters coloring phase
    for (let num = 3; num <= 18; num++) {
      await page.locator(`#dotsLayer .dot-group[data-dot-number="${num}"] .dot-core`).click();
    }
    await expect(page.locator('#connectedLines .connected-line')).toHaveCount(18);
    await expect(page.locator('#dotsSvg')).toHaveClass(/is-coloring/);
    await expect(page.locator('#coloringToolbar')).toHaveClass(/active/);
    await expect(page.locator('#btnHint')).toBeHidden();

    // Verify coloring action buttons >= 48px
    const minColoringBtnHeight = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('#coloringToolbar .coloring-actions .btn'));
      return Math.min(...btns.map((el) => el.getBoundingClientRect().height));
    });
    expect(minColoringBtnHeight).toBeGreaterThanOrEqual(48);

    // Verify Auto-color and Clear-colors
    await page.locator('#btnAutoColor').click();
    state = await getGameState(page);
    expect(state.coloredCount).toBe(11);
    await page.locator('#btnClearColors').click();
    state = await getGameState(page);
    expect(state.coloredCount).toBe(0);

    // Pick swatches and color specific SVG regions
    await page.locator('#colorPalette .color-swatch[data-color="#DF5353"]').click();
    const faceRegion = page.locator('#coloringRegions .color-region[data-region-id="face"]');
    await faceRegion.click();
    await expect(faceRegion).toHaveAttribute('fill', '#DF5353');
    await expect(faceRegion).toHaveAttribute('data-colored', 'true');

    await page.locator('#colorPalette .color-swatch[data-color="#5CB86E"]').click();
    const grassRegion = page.locator('#coloringRegions .color-region[data-region-id="grass"]');
    await grassRegion.click();
    await expect(grassRegion).toHaveAttribute('fill', '#5CB86E');
    await expect(grassRegion).toHaveAttribute('data-colored', 'true');

    state = await getGameState(page);
    expect(state.coloredCount).toBe(2);
    await expect(page.locator('#coloringCounter')).toContainText('2 /');

    // Finish -> #screen-results (18/19 = 95% accuracy > 80% -> adapts to Level 2)
    await page.locator('#btnFinishColoring').click();
    await expect(page.locator('#screen-results')).toHaveClass(/active/);
    await assertNoHorizontalOverflow(page);

    expect(Number(await page.locator('#resScore').textContent())).toBeGreaterThan(0);
    await expect(page.locator('#resAccuracy')).toHaveText('95%');
    await expect(page.locator('#resLevel')).toHaveText('1');
    await expect(page.locator('#adaptationBanner')).toHaveClass(/up/);
    await expect(page.locator('#adaptationBanner')).toContainText('רמה 2');
    await expect(page.locator('#btnPlayAgain')).toContainText('רמה 2');
    await expect(page.locator('#resultsArtworkPreview svg')).toBeVisible();

    // Play Again advances to Level 2
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);
    state = await getGameState(page);
    expect(state.level).toBe(2);
    expect(state.phase).toBe('connecting');
    await expect(page.locator('#headerLevelInfo')).toContainText('2');

    // Part B: Level 15 session saves cleanly in players.js as level 15 (not clamped to 10)
    await page.locator('#btnPause').click();
    await page.locator('#btnQuitToInstructions').click();
    await expect(page.locator('#screen-instructions')).toHaveClass(/active/);

    // Add an active player via the player bar UI (open mobile toggle first if collapsed)
    const mobileToggle = page.locator('#atPlayerMobileToggle');
    if (await mobileToggle.isVisible()) {
      const expanded = await mobileToggle.getAttribute('aria-expanded');
      if (expanded !== 'true') {
        await mobileToggle.click();
      }
    }
    await page.locator('#atToggleAddBtn').click();
    await page.locator('#atNewPlayerInput').fill('דוד');
    await page.locator('#atAddPlayerForm button[type="submit"]').click();

    await page.locator('#levelSelect').selectOption('15');
    await page.locator('#difficultySelect').selectOption('classic');
    await page.locator('#btnStartSession').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);

    state = await getGameState(page);
    expect(state.level).toBe(15);
    const l15Dots = state.dots.length;
    expect(l15Dots).toBeGreaterThanOrEqual(58);

    await connectAllDotsInOrder(page, l15Dots);
    await expect(page.locator('#coloringToolbar')).toHaveClass(/active/);
    await page.locator('#btnAutoColor').click();
    await page.locator('#btnFinishColoring').click();
    await expect(page.locator('#screen-results')).toHaveClass(/active/);

    await expect(page.locator('#resLevel')).toHaveText('15');
    await expect(page.locator('#resAccuracy')).toHaveText('100%');
    await expect(page.locator('#adaptationBanner')).toContainText('רמה 15');
    await expect(page.locator('#resultsHistoryBody tr')).toHaveCount(1);
    await expect(page.locator('#resultsHistoryBody tr').first()).toContainText('רמה 15');

    const savedPlayerStats = await page.evaluate(() => {
      const api = (window as unknown as { ActiveThinkingPlayers: PlayersApi }).ActiveThinkingPlayers;
      const player = api.getActivePlayer();
      const gs = player?.games['connect-the-dots'] || null;
      return {
        playerName: player?.name || null,
        lastLevel: gs?.lastLevel ?? null,
        historyLevel: gs?.history?.[0]?.level ?? null,
        gamesPlayed: gs?.gamesPlayed ?? 0
      };
    });

    expect(savedPlayerStats.playerName).toBe('דוד');
    expect(savedPlayerStats.gamesPlayed).toBe(1);
    expect(savedPlayerStats.lastLevel).toBe(15);
    expect(savedPlayerStats.historyLevel).toBe(15);

    errTracker.expectNoErrors();
  });

  test('appears in index.html catalog under bonus and new filters and links to games/connect-the-dots.html', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const counts = await page.evaluate(() => {
      const cat = (window as unknown as {
        ActiveThinkingCatalog?: Array<{ cat: string; isNew?: boolean; num: number; he: string; file: string; desc: string }>;
      }).ActiveThinkingCatalog || [];
      return {
        total: cat.length,
        bonus: cat.filter((g) => g.cat === 'bonus').length,
        newCount: cat.filter((g) => g.isNew).length,
        entry: cat.find((g) => g.num === 60) || null
      };
    });

    expect(counts.entry).not.toBeNull();
    expect(counts.entry?.he).toBe('נקודה לנקודה');
    expect(counts.entry?.cat).toBe('bonus');
    expect(counts.entry?.isNew).toBe(true);
    expect(counts.entry?.file).toBe('games/connect-the-dots.html');
    expect(counts.entry?.desc).toContain('30');
    expect(counts.entry?.desc).toContain('15');

    await expect(page.locator('.filter-btn[data-filter="all"]')).toContainText(String(counts.total));
    await expect(page.locator('.filter-btn[data-filter="bonus"]')).toContainText(String(counts.bonus));
    await expect(page.locator('.filter-btn[data-filter="new"]')).toContainText(String(counts.newCount));

    // Verify under "new" filter
    await page.locator('.filter-btn[data-filter="new"]').click();
    const cardInNew = page.locator('#catalogRoot .game-card', { hasText: 'נקודה לנקודה' });
    await expect(cardInNew).toBeVisible();
    await expect(cardInNew.locator('.new-tag')).toContainText('חדש');
    await expect(cardInNew).toContainText('#60');
    await expect(cardInNew.locator('.play-link')).toHaveAttribute('href', 'games/connect-the-dots.html');

    // Verify under "bonus" filter + search and follow link to game
    await page.locator('.filter-btn[data-filter="bonus"]').click();
    await page.locator('#searchInput').fill('נקודה לנקודה');
    const cardInBonus = page.locator('#catalogRoot .game-card', { hasText: 'נקודה לנקודה' });
    await expect(cardInBonus).toBeVisible();
    await expect(cardInBonus).toContainText('#60');

    await cardInBonus.locator('.play-link').click();
    await expect(page).toHaveURL(/games\/connect-the-dots\.html$/);
    await expect(page.locator('#screen-instructions')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
