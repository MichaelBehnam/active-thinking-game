import { test, expect, type Page } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface CardDescriptor {
  index?: number;
  count: number;
  shape: string;
  color: string;
  border: string;
}

interface HiddenRuleCardsGlobal {
  id: string;
  skills: string[];
  level: number;
  activeRule: string;
  availableRules: string[];
  referenceCards: CardDescriptor[];
  currentCard: CardDescriptor | null;
  trialIndex: number;
  totalTrials: number;
  streak: number;
  streakToShift: number;
  shiftsCompleted: number;
  hintsUsed: number;
  isPaused: boolean;
  isTransitioning: boolean;
  getMatchingRefIndex: () => number;
}

async function waitForReadyTrial(page: Page, expectedTrialIndex: number): Promise<number> {
  await page.waitForFunction(
    (idx) => {
      const g = (window as unknown as { ActiveThinkingGame?: HiddenRuleCardsGlobal }).ActiveThinkingGame;
      return Boolean(g && g.trialIndex === idx && !g.isTransitioning && g.currentCard);
    },
    expectedTrialIndex,
    { timeout: 5000 }
  );
  return page.evaluate(() => {
    const g = (window as unknown as { ActiveThinkingGame: HiddenRuleCardsGlobal }).ActiveThinkingGame;
    return g.getMatchingRefIndex();
  });
}

test.describe('Hidden Rule Cards (הכלל הנסתר) — games/hidden-rule-cards.html', () => {
  test('renders 4 reference cards + active card across L1, L5, L10 with distinct SVG patterns, >=48px targets, xlarge + high contrast zero overflow, and Pause/Resume', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const lvl of [1, 5, 10]) {
      await openGameAndStart(page, '/games/hidden-rule-cards.html', lvl);
      await expect(page.locator('#refCardsGrid .hrc-ref-card')).toHaveCount(4);
      await expect(page.locator('#activeCardBox')).toBeVisible();

      const state = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: HiddenRuleCardsGlobal }).ActiveThinkingGame;
        const patternsCount = document.querySelectorAll('#refCardsGrid svg pattern').length;
        const refShapes = Array.from(document.querySelectorAll('#refCardsGrid .hrc-ref-card')).map((el) => el.getAttribute('aria-label') || '');
        const hasActiveSvg = document.querySelectorAll('#activeCardBox svg').length === 1;
        return {
          id: g.id,
          skills: g.skills,
          level: g.level,
          availableRules: g.availableRules,
          streakToShift: g.streakToShift,
          totalTrials: g.totalTrials,
          patternsCount,
          refShapes,
          hasActiveSvg
        };
      });

      expect(state.id).toBe('hidden-rule-cards');
      expect(state.skills).toEqual(['flexibility', 'problemSolving']);
      expect(state.level).toBe(lvl);
      expect(state.patternsCount).toBe(4);
      expect(state.hasActiveSvg).toBe(true);
      expect(state.refShapes.length).toBe(4);

      if (lvl === 1) {
        expect(state.availableRules).toEqual(['shape', 'count']);
        expect(state.streakToShift).toBe(4);
        expect(state.totalTrials).toBe(12);
      } else if (lvl === 5) {
        expect(state.availableRules).toEqual(['shape', 'color', 'count']);
        expect(state.streakToShift).toBe(4);
        expect(state.totalTrials).toBe(18);
      } else if (lvl === 10) {
        expect(state.availableRules).toEqual(['shape', 'color', 'count', 'border']);
        expect(state.streakToShift).toBe(5);
        expect(state.totalTrials).toBe(24);
      }

      for (let i = 0; i < 4; i++) {
        const box = await page.locator(`#refCardsGrid [data-ref-index="${i}"]`).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.width).toBeGreaterThanOrEqual(48);
        expect(box!.height).toBeGreaterThanOrEqual(48);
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

    // Verify Pause & Resume
    await verifyPauseAndResume(page);
    await expect(page.locator('#refCardsGrid [data-ref-index="0"]')).toBeEnabled();

    errTracker.expectNoErrors();
  });

  test('Hint button reveals guidance cleanly and wrong card selection gives gentle feedback without crashing', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/hidden-rule-cards.html', 1);

    // Click Hint button
    await expect(page.locator('#hintBanner')).toBeHidden();
    await page.locator('#btnHint').click();
    await expect(page.locator('#hintBanner')).toBeVisible();
    await expect(page.locator('#hintBanner')).toContainText('רמז');

    const hintCount = await page.evaluate(() => {
      return (window as unknown as { ActiveThinkingGame: HiddenRuleCardsGlobal }).ActiveThinkingGame.hintsUsed;
    });
    expect(hintCount).toBe(1);

    // Deliberately pick a wrong reference card on trial 0
    const matchingIdx = await waitForReadyTrial(page, 0);
    const wrongIdx = (matchingIdx + 1) % 4;
    await page.locator(`#refCardsGrid [data-ref-index="${wrongIdx}"]`).click();

    await expect(page.locator('#statusBanner')).toHaveClass(/warn/);
    await expect(page.locator(`#refCardsGrid [data-ref-index="${wrongIdx}"]`)).toHaveClass(/feedback-miss/);

    // Wait for next trial (trialIndex === 1)
    await waitForReadyTrial(page, 1);
    await expect(page.locator('#hintBanner')).toBeHidden();

    const streakAfterMiss = await page.evaluate(() => {
      return (window as unknown as { ActiveThinkingGame: HiddenRuleCardsGlobal }).ActiveThinkingGame.streak;
    });
    expect(streakAfterMiss).toBe(0);

    errTracker.expectNoErrors();
  });

  test('completes a full Level 1 session with rule shift(s), reaches 100% results, and advances to Level 2 on Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/hidden-rule-cards.html', 1);

    const totalTrials = await page.evaluate(() => {
      return (window as unknown as { ActiveThinkingGame: HiddenRuleCardsGlobal }).ActiveThinkingGame.totalTrials;
    });
    expect(totalTrials).toBe(12);

    for (let t = 0; t < totalTrials; t++) {
      const matchingIdx = await waitForReadyTrial(page, t);
      expect(matchingIdx).toBeGreaterThanOrEqual(0);
      expect(matchingIdx).toBeLessThanOrEqual(3);

      await page.locator(`#refCardsGrid [data-ref-index="${matchingIdx}"]`).click();
      await expect(page.locator(`#refCardsGrid [data-ref-index="${matchingIdx}"]`)).toHaveClass(/feedback-ok/);
    }

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });

    const shiftsCompleted = await page.evaluate(() => {
      return (window as unknown as { ActiveThinkingGame: HiddenRuleCardsGlobal }).ActiveThinkingGame.shiftsCompleted;
    });
    expect(shiftsCompleted).toBeGreaterThanOrEqual(1);

    const scoreText = await page.locator('#resScore').textContent();
    expect(Number(scoreText)).toBeGreaterThan(0);
    await expect(page.locator('#resAccuracy')).toHaveText('100%');
    await expect(page.locator('#resLevel')).toHaveText('1');

    // Play Again advances to Level 2 cleanly
    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);
    await expect(page.locator('#headerLevelInfo')).toContainText('2');

    errTracker.expectNoErrors();
  });

  test('appears in index.html catalog under flexibility filter and opens cleanly from search', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const counts = await page.evaluate(() => {
      const cat = (window as unknown as { ActiveThinkingCatalog?: Array<{ cat: string }> }).ActiveThinkingCatalog || [];
      return {
        total: cat.length,
        flexibility: cat.filter((g) => g.cat === 'flexibility').length
      };
    });
    expect(counts.total).toBeGreaterThanOrEqual(55);
    expect(counts.flexibility).toBeGreaterThanOrEqual(3);
    await expect(page.locator('.filter-btn[data-filter="all"]')).toContainText(String(counts.total));
    await expect(page.locator('.filter-btn[data-filter="flexibility"]')).toContainText(String(counts.flexibility));
    await page.locator('.filter-btn[data-filter="flexibility"]').click();
    await page.locator('#searchInput').fill('הכלל הנסתר');

    const card = page.locator('.game-card', { hasText: 'הכלל הנסתר' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('#55');
    await expect(card.locator('.new-tag')).toContainText('חדש');

    await card.locator('a.play-link').click();
    await expect(page).toHaveURL(/games\/hidden-rule-cards\.html$/);
    await expect(page.locator('#screen-instructions')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
