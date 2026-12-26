import { test, expect, type Page } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface DotSpec {
  index: number;
  number: number;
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

interface ConnectTheDotsGlobal {
  id: string;
  skills: string[];
  level: number;
  phase: 'instructions' | 'connecting' | 'coloring' | 'results';
  puzzle: PuzzleSummary | null;
  dots: DotSpec[];
  nextIndex: number;
  errors: number;
  hintsUsed: number;
  score: number;
  coloredCount: number;
}

async function getGameState(page: Page): Promise<ConnectTheDotsGlobal> {
  return page.evaluate(() => {
    const g = (window as unknown as { ActiveThinkingGame: ConnectTheDotsGlobal }).ActiveThinkingGame;
    return {
      id: g.id,
      skills: [...g.skills],
      level: g.level,
      phase: g.phase,
      puzzle: g.puzzle ? { ...g.puzzle } : null,
      dots: g.dots.map((d) => ({ ...d })),
      nextIndex: g.nextIndex,
      errors: g.errors,
      hintsUsed: g.hintsUsed,
      score: g.score,
      coloredCount: g.coloredCount
    };
  });
}

async function connectAllDotsInOrder(page: Page, totalDots: number): Promise<void> {
  for (let num = 1; num <= totalDots; num++) {
    await page.locator(`#dotsLayer .dot-group[data-dot-number="${num}"] .dot-core`).click();
  }
}

test.describe('Connect the Dots (נקודה לנקודה) — games/connect-the-dots.html', () => {
  test('renders Levels 1, 5, 10 with clean SVG dots, >=48px targets, xlarge + high contrast zero overflow, and Pause/Resume', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    const levelExpectations: Array<{ level: number; expectedDots: number; title: string }> = [
      { level: 1, expectedDots: 18, title: 'האריה המחייך' },
      { level: 5, expectedDots: 26, title: 'דג שמח' },
      { level: 10, expectedDots: 46, title: 'הטירה המלכותית' }
    ];

    for (const { level, expectedDots, title } of levelExpectations) {
      await page.goto('/games/connect-the-dots.html', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#screen-instructions')).toHaveClass(/active/);
      await assertNoHorizontalOverflow(page);

      const startBtnHeight = await page.locator('#btnStartSession').evaluate((el) => el.getBoundingClientRect().height);
      expect(startBtnHeight).toBeGreaterThanOrEqual(48);

      await page.locator('#levelSelect').selectOption(String(level));
      await page.locator('#btnStartSession').click();
      await expect(page.locator('#screen-play')).toHaveClass(/active/);
      await assertNoHorizontalOverflow(page);

      await expect(page.locator('#dotsSvg')).toBeVisible();
      await expect(page.locator('#puzzleTitleLabel')).toContainText(title);
      await expect(page.locator('#startArrowHint')).toBeVisible();
      await expect(page.locator('#startArrowHint')).not.toHaveClass(/hidden/);

      const dotsLocator = page.locator('#dotsLayer .dot-group');
      await expect(dotsLocator).toHaveCount(expectedDots);
      await expect(page.locator('#dotsLayer .dot-label')).toHaveCount(expectedDots);
      await expect(page.locator('#dotsLayer .dot-group[data-dot-number="1"]')).toHaveClass(/is-start/);

      const state = await getGameState(page);
      expect(state.id).toBe('connect-the-dots');
      expect(state.skills).toEqual(['attention', 'speed']);
      expect(state.level).toBe(level);
      expect(state.phase).toBe('connecting');
      expect(state.puzzle?.title).toBe(title);
      expect(state.puzzle?.dotsCount).toBe(expectedDots);
      expect(state.dots).toHaveLength(expectedDots);
      expect(state.nextIndex).toBe(0);
      expect(state.errors).toBe(0);
      expect(state.hintsUsed).toBe(0);

      // Verify primary play-screen buttons meet >= 48px senior touch target height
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

      // Reset comfort attributes for next iteration
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-font-size', 'normal');
        document.documentElement.setAttribute('data-contrast', 'normal');
      });

      await verifyPauseAndResume(page);
    }

    errTracker.expectNoErrors();
  });

  test('handles wrong-dot feedback, Hint highlight, and connects all Level 1 dots into coloring phase', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/connect-the-dots.html', 1);

    // 1. Clicking a wrong dot (dot 5 instead of dot 1) gives gentle warning without advancing
    const wrongDot = page.locator('#dotsLayer .dot-group[data-dot-number="5"]');
    await wrongDot.locator('.dot-core').click();
    await expect(page.locator('#statusBanner')).toHaveClass(/warn/);
    await expect(page.locator('#statusBanner')).toContainText('1');

    let state = await getGameState(page);
    expect(state.nextIndex).toBe(0);
    expect(state.errors).toBe(1);
    await expect(page.locator('#connectedLines .connected-line')).toHaveCount(0);

    // 2. Clicking the Hint button highlights the next dot (dot 1)
    await page.locator('#btnHint').click();
    await expect(page.locator('#dotsLayer .dot-group[data-dot-number="1"]')).toHaveClass(/is-hinted/);
    await expect(page.locator('#statusBanner')).toContainText('1');

    state = await getGameState(page);
    expect(state.hintsUsed).toBe(1);

    // 3. Connect dot 1, verify double-tapping an already-connected dot does not add errors
    await page.locator('#dotsLayer .dot-group[data-dot-number="1"] .dot-core').click();
    await expect(page.locator('#dotsLayer .dot-group[data-dot-number="1"]')).toHaveClass(/is-connected/);
    await expect(page.locator('#dotsLayer .dot-group[data-dot-number="1"]')).not.toHaveClass(/is-hinted/);

    await page.locator('#dotsLayer .dot-group[data-dot-number="1"] .dot-core').click();
    state = await getGameState(page);
    expect(state.nextIndex).toBe(1);
    expect(state.errors).toBe(1);

    // 4. Connect dot 2 -> first segment drawn and 1->2 directional arrow hides
    await page.locator('#dotsLayer .dot-group[data-dot-number="2"] .dot-core').click();
    await expect(page.locator('#connectedLines .connected-line')).toHaveCount(1);
    await expect(page.locator('#startArrowHint')).toHaveClass(/hidden/);

    // 5. Connect remaining dots 3..18 -> draws all 18 loop segments and enters coloring phase
    for (let num = 3; num <= 18; num++) {
      await page.locator(`#dotsLayer .dot-group[data-dot-number="${num}"] .dot-core`).click();
    }

    await expect(page.locator('#connectedLines .connected-line')).toHaveCount(18);
    await expect(page.locator('#dotsSvg')).toHaveClass(/is-coloring/);
    await expect(page.locator('#coloringToolbar')).toHaveClass(/active/);
    await expect(page.locator('#btnHint')).toBeHidden();
    await expect(page.locator('#coloringRegions .color-region').first()).toBeVisible();

    state = await getGameState(page);
    expect(state.phase).toBe('coloring');
    expect(state.nextIndex).toBe(18);
    expect(state.coloredCount).toBe(0);

    errTracker.expectNoErrors();
  });

  test('supports coloring regions, finishes to #screen-results with adaptation, and advances to Level 2 on Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/connect-the-dots.html', 1);

    // Connect all 18 dots cleanly (100% accuracy) to enter coloring phase
    await connectAllDotsInOrder(page, 18);
    await expect(page.locator('#coloringToolbar')).toHaveClass(/active/);
    await assertNoHorizontalOverflow(page);

    // Verify coloring action buttons meet >= 48px touch target height
    const minColoringBtnHeight = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('#coloringToolbar .coloring-actions .btn'));
      return Math.min(...btns.map((el) => el.getBoundingClientRect().height));
    });
    expect(minColoringBtnHeight).toBeGreaterThanOrEqual(48);

    // Verify Auto-color and Clear-colors toolbar controls work cleanly
    await page.locator('#btnAutoColor').click();
    let state = await getGameState(page);
    expect(state.coloredCount).toBe(11);
    await page.locator('#btnClearColors').click();
    state = await getGameState(page);
    expect(state.coloredCount).toBe(0);

    // Pick a specific color swatch and click an unobstructed SVG region (face)
    const redSwatch = page.locator('#colorPalette .color-swatch[data-color="#DF5353"]');
    await redSwatch.click();
    await expect(redSwatch).toHaveClass(/selected/);
    await expect(redSwatch).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#selectedColorLabel')).toContainText('אדום תות');

    const faceRegion = page.locator('#coloringRegions .color-region[data-region-id="face"]');
    await expect(faceRegion).toHaveAttribute('data-colored', 'false');
    await faceRegion.click();
    await expect(faceRegion).toHaveAttribute('fill', '#DF5353');
    await expect(faceRegion).toHaveAttribute('data-colored', 'true');

    // Pick green swatch and color the grass region
    const greenSwatch = page.locator('#colorPalette .color-swatch[data-color="#5CB86E"]');
    await greenSwatch.click();
    const grassRegion = page.locator('#coloringRegions .color-region[data-region-id="grass"]');
    await grassRegion.click();
    await expect(grassRegion).toHaveAttribute('fill', '#5CB86E');
    await expect(grassRegion).toHaveAttribute('data-colored', 'true');

    state = await getGameState(page);
    expect(state.coloredCount).toBe(2);
    await expect(page.locator('#coloringCounter')).toContainText('2 /');

    // Verify xlarge + high contrast zero overflow during coloring stage
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-font-size', 'xlarge');
      document.documentElement.setAttribute('data-contrast', 'high');
    });
    await assertNoHorizontalOverflow(page);
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-font-size', 'normal');
      document.documentElement.setAttribute('data-contrast', 'normal');
    });

    // Click finish button -> transitions to #screen-results
    await page.locator('#btnFinishColoring').click();
    await expect(page.locator('#screen-results')).toHaveClass(/active/);
    await assertNoHorizontalOverflow(page);

    state = await getGameState(page);
    expect(state.phase).toBe('results');

    const scoreValue = Number(await page.locator('#resScore').textContent());
    expect(scoreValue).toBeGreaterThan(0);
    await expect(page.locator('#resAccuracy')).toHaveText('100%');
    await expect(page.locator('#resLevel')).toHaveText('1');
    await expect(page.locator('#adaptationBanner')).toHaveClass(/up/);
    await expect(page.locator('#adaptationBanner')).toContainText('רמה 2');
    await expect(page.locator('#btnPlayAgain')).toContainText('רמה 2');
    await expect(page.locator('#resultsExtra')).toContainText('אזורים שנצבעו: 2');
    await expect(page.locator('#resultsHistoryBody')).toBeAttached();
    await expect(page.locator('#resultsArtworkPreview svg')).toBeVisible();

    // Clicking Play Again advances directly to Level 2 (סירת מפרש)
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);
    await expect(page.locator('#headerLevelInfo')).toContainText('2');
    await expect(page.locator('#puzzleTitleLabel')).toContainText('סירת מפרש');

    state = await getGameState(page);
    expect(state.level).toBe(2);
    expect(state.phase).toBe('connecting');
    expect(state.puzzle?.dotsCount).toBe(20);
    await expect(page.locator('#dotsLayer .dot-group')).toHaveCount(20);

    errTracker.expectNoErrors();
  });

  test('appears in index.html catalog under bonus and new filters and links to games/connect-the-dots.html', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const counts = await page.evaluate(() => {
      const cat = (window as unknown as {
        ActiveThinkingCatalog?: Array<{ cat: string; isNew?: boolean; num: number; he: string; file: string }>;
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
