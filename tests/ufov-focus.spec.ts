import { test, expect, type Page } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface UfovTrial {
  centerId: string;
  peripheralIndex: number;
  distractors: number[];
}

interface UfovFocusGlobal {
  id: string;
  skills: string[];
  level: number;
  round: number;
  totalRounds: number;
  phase: string;
  currentTrial: UfovTrial | null;
  exposureMs: number;
  isPaused: boolean;
}

async function waitForUfovPhase(page: Page, targetPhase: string, timeoutMs = 8000): Promise<UfovTrial> {
  await page.waitForFunction(
    (expected) => {
      const g = (window as unknown as { ActiveThinkingGame?: UfovFocusGlobal }).ActiveThinkingGame;
      return Boolean(g && g.phase === expected && g.currentTrial);
    },
    targetPhase,
    { timeout: timeoutMs }
  );
  return page.evaluate(() => {
    const g = (window as unknown as { ActiveThinkingGame: UfovFocusGlobal }).ActiveThinkingGame;
    return g.currentTrial!;
  });
}

test.describe('UFOV Focus (מבט רחב) — games/ufov-focus.html', () => {
  test('renders cleanly across Levels 1, 5, 10 with decreasing exposureMs, >=48px outer targets, relaxed pace toggle, xlarge + high contrast zero overflow, and Pause/Resume', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    const exposures: number[] = [];

    for (const lvl of [1, 5, 10]) {
      await openGameAndStart(page, '/games/ufov-focus.html', lvl);
      await expect(page.locator('#ufovField')).toBeVisible();
      await expect(page.locator('#ufovSlotsLayer .ufov-slot')).toHaveCount(8);

      const state = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: UfovFocusGlobal }).ActiveThinkingGame;
        const fieldDir = getComputedStyle(document.getElementById('ufovField')!).direction;
        return {
          id: g.id,
          skills: g.skills,
          level: g.level,
          totalRounds: g.totalRounds,
          exposureMs: g.exposureMs,
          fieldDir,
          choiceCount: document.querySelectorAll('#ufovCenterChoices .ufov-choice-btn').length
        };
      });

      expect(state.id).toBe('ufov-focus');
      expect(state.skills).toEqual(['speed', 'attention']);
      expect(state.level).toBe(lvl);
      expect(state.fieldDir).toBe('ltr');
      exposures.push(state.exposureMs);

      if (lvl === 1) expect(state.choiceCount).toBe(2);
      if (lvl === 5) expect(state.choiceCount).toBe(3);
      if (lvl === 10) expect(state.choiceCount).toBe(4);

      for (let slot = 1; slot <= 8; slot++) {
        const box = await page.locator(`#ufovSlotsLayer [data-slot="${slot}"]`).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.width).toBeGreaterThanOrEqual(48);
        expect(box!.height).toBeGreaterThanOrEqual(48);
      }

      await assertNoHorizontalOverflow(page);
    }

    // Exposure duration strictly decreases as difficulty rises (L1 > L5 > L10)
    expect(exposures[0]).toBeGreaterThan(exposures[1]);
    expect(exposures[1]).toBeGreaterThan(exposures[2]);

    // Verify Relaxed Pace toggle adds +600ms
    const baseExposure = exposures[2];
    await page.locator('#btnRelaxedPace').click();
    await expect(page.locator('#btnRelaxedPace')).toHaveAttribute('aria-pressed', 'true');
    const relaxedExposure = await page.evaluate(() => {
      return (window as unknown as { ActiveThinkingGame: UfovFocusGlobal }).ActiveThinkingGame.exposureMs;
    });
    expect(relaxedExposure).toBe(baseExposure + 600);
    await page.locator('#btnRelaxedPace').click();
    await expect(page.locator('#btnRelaxedPace')).toHaveAttribute('aria-pressed', 'false');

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

    // Reset comfort settings so later tests aren't affected
    await page.locator('[data-at-font="normal"]').click();
    await page.locator('[data-at-contrast-toggle="true"]').click();
    if (await mobileToggle.isVisible()) {
      const expanded = await mobileToggle.getAttribute('aria-expanded');
      if (expanded === 'true') await mobileToggle.click();
    }

    // Verify Pause & Resume works cleanly and resumes into interactive answering
    await verifyPauseAndResume(page);
    const trialAfterResume = await waitForUfovPhase(page, 'answer-center');
    expect(trialAfterResume.peripheralIndex).toBeGreaterThanOrEqual(1);

    errTracker.expectNoErrors();
  });

  test('completes a full Level 1 session via UI clicks to 100% results and advances to Level 2 on Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/ufov-focus.html', 1);

    const totalRounds = await page.evaluate(() => {
      return (window as unknown as { ActiveThinkingGame: UfovFocusGlobal }).ActiveThinkingGame.totalRounds;
    });
    expect(totalRounds).toBe(6);

    for (let r = 1; r <= totalRounds; r++) {
      const trial = await waitForUfovPhase(page, 'answer-center');
      await page.locator(`#ufovCenterChoices [data-center-id="${trial.centerId}"]`).click();

      await waitForUfovPhase(page, 'answer-peripheral');
      await page.locator(`#ufovSlotsLayer [data-slot="${trial.peripheralIndex}"]`).click();

      await waitForUfovPhase(page, 'feedback');
      await expect(page.locator('#statusBanner')).toHaveClass(/ok/);
      await expect(page.locator('#btnNextTrial')).toBeVisible();
      await page.locator('#btnNextTrial').click();
    }

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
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

  test('gives gentle feedback on wrong answers without crashing and reduces accuracy proportionally', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/ufov-focus.html', 1);

    const totalRounds = await page.evaluate(() => {
      return (window as unknown as { ActiveThinkingGame: UfovFocusGlobal }).ActiveThinkingGame.totalRounds;
    });

    for (let r = 1; r <= totalRounds; r++) {
      const trial = await waitForUfovPhase(page, 'answer-center');

      if (r === 1) {
        // Deliberately pick wrong center symbol and wrong peripheral slot on round 1
        const wrongCenterId = trial.centerId === 'car' ? 'truck' : 'car';
        const wrongSlot = (trial.peripheralIndex % 8) + 1;

        await page.locator(`#ufovCenterChoices [data-center-id="${wrongCenterId}"]`).click();
        await waitForUfovPhase(page, 'answer-peripheral');
        await page.locator(`#ufovSlotsLayer [data-slot="${wrongSlot}"]`).click();

        await waitForUfovPhase(page, 'feedback');
        await expect(page.locator('#statusBanner')).toHaveClass(/warn/);
        await expect(page.locator('#btnNextTrial')).toBeVisible();
      } else {
        await page.locator(`#ufovCenterChoices [data-center-id="${trial.centerId}"]`).click();
        await waitForUfovPhase(page, 'answer-peripheral');
        await page.locator(`#ufovSlotsLayer [data-slot="${trial.peripheralIndex}"]`).click();
        await waitForUfovPhase(page, 'feedback');
      }

      await page.locator('#btnNextTrial').click();
    }

    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
    const accuracyText = (await page.locator('#resAccuracy').textContent()) || '';
    const accuracyNum = Number(accuracyText.replace('%', '').trim());
    expect(accuracyNum).toBeLessThan(100);
    expect(accuracyNum).toBeGreaterThan(0);

    errTracker.expectNoErrors();
  });

  test('appears in index.html catalog under speed filter and opens cleanly from search', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const counts = await page.evaluate(() => {
      const cat = (window as unknown as { ActiveThinkingCatalog?: Array<{ cat: string }> }).ActiveThinkingCatalog || [];
      return {
        total: cat.length,
        speed: cat.filter((g) => g.cat === 'speed').length
      };
    });
    expect(counts.total).toBeGreaterThanOrEqual(54);
    expect(counts.speed).toBeGreaterThanOrEqual(4);
    await expect(page.locator('.filter-btn[data-filter="all"]')).toContainText(String(counts.total));
    await expect(page.locator('.filter-btn[data-filter="speed"]')).toContainText(String(counts.speed));
    await page.locator('.filter-btn[data-filter="speed"]').click();
    await page.locator('#searchInput').fill('מבט רחב');

    const ufovCard = page.locator('.game-card', { hasText: 'מבט רחב' });
    await expect(ufovCard).toBeVisible();
    await expect(ufovCard).toContainText('#54');
    await expect(ufovCard.locator('.new-tag')).toContainText('חדש');

    await ufovCard.locator('a.play-link').click();
    await expect(page).toHaveURL(/games\/ufov-focus\.html$/);
    await expect(page.locator('#screen-instructions')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
