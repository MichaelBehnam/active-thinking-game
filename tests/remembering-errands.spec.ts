import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface ErrandSpec {
  id: string;
  type: 'event' | 'clock';
  targetTurn: number;
  targetClock: string;
  visitor: { id: string; name: string; shortName: string } | null;
  action: { id: string; buttonLabel: string };
  status: 'pending' | 'done' | 'missed';
}

interface TurnSpec {
  turnNumber: number;
  clock: string;
  kind: 'item' | 'visitor';
  visitor: { id: string; name: string } | null;
  targetErrandId: string | null;
  item: { id: string; name: string; basket: string } | null;
}

interface RoundPlan {
  roundNum: number;
  totalTurns: number;
  baskets: Array<{ id: string; label: string }>;
  errands: ErrandSpec[];
  turns: TurnSpec[];
  actions: Array<{ id: string; buttonLabel: string }>;
}

interface RememberingErrandsGlobal {
  id: string;
  skills: string[];
  level: number;
  phase: string;
  roundIndex: number;
  totalRounds: number;
  turnIndex: number;
  score: number;
  errandsDone: number;
  errandsTotal: number;
  hintsUsed: number;
  currentRound: RoundPlan | null;
}

test.describe('Remembering Errands (לזכור בזמן) — games/remembering-errands.html', () => {
  test('renders briefing and active play across Levels 1, 5, 10 with >=48px targets, xlarge + high contrast zero overflow, and Pause/Resume', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    for (const lvl of [1, 5, 10]) {
      await openGameAndStart(page, '/games/remembering-errands.html', lvl);
      await expect(page.locator('#briefingView')).toBeVisible();
      await assertNoHorizontalOverflow(page);

      const briefingState = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: RememberingErrandsGlobal }).ActiveThinkingGame;
        return {
          id: g.id,
          skills: g.skills,
          level: g.level,
          errandsCount: g.currentRound?.errands.length || 0,
          basketsCount: g.currentRound?.baskets.length || 0,
          actionsCount: g.currentRound?.actions.length || 0
        };
      });

      expect(briefingState.id).toBe('remembering-errands');
      expect(briefingState.skills).toEqual(['memory', 'attention']);
      expect(briefingState.level).toBe(lvl);
      expect(briefingState.errandsCount).toBeGreaterThanOrEqual(1);
      expect(briefingState.basketsCount).toBe(lvl >= 5 ? 3 : 2);
      expect(briefingState.actionsCount).toBe(lvl >= 5 ? 4 : 3);

      await page.locator('#btnReadyToPlay').click();
      await expect(page.locator('#activePlayView')).toBeVisible();
      await assertNoHorizontalOverflow(page);

      // Verify all primary interactive buttons meet >=48px senior touch target height
      const minHeight = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('#activePlayView .basket-btn, #activePlayView .errand-action-btn, #btnPeekNote'));
        return Math.min(...btns.map((el) => el.getBoundingClientRect().height));
      });
      expect(minHeight).toBeGreaterThanOrEqual(48);

      // Verify xlarge font + high contrast has zero horizontal overflow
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

  test('completes full Level 3 session (event + clock errands + peek note) to 100% results and advances to Level 4 on Play Again', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/remembering-errands.html', 3);

    for (let r = 1; r <= 2; r++) {
      await expect(page.locator('#briefingView')).toBeVisible();
      await expect(page.locator('#errandNoteList .errand-note-item')).toHaveCount(2);
      await page.locator('#btnReadyToPlay').click();
      await expect(page.locator('#activePlayView')).toBeVisible();

      if (r === 1) {
        // Test peek note open and close
        await page.locator('#btnPeekNote').click();
        await expect(page.locator('#peekBox')).toHaveClass(/active/);
        await expect(page.locator('#peekList li')).toHaveCount(2);
        await page.locator('#btnClosePeek').click();
        await expect(page.locator('#peekBox')).not.toHaveClass(/active/);
      }

      // Play through every turn of the round via real UI clicks
      while (true) {
        const state = await page.evaluate(() => {
          const g = (window as unknown as { ActiveThinkingGame: RememberingErrandsGlobal }).ActiveThinkingGame;
          const round = g.currentRound;
          const turn = round ? round.turns[g.turnIndex] : null;
          const pendingClock = round && turn
            ? round.errands.find((e) => e.type === 'clock' && e.status === 'pending' && e.targetTurn === turn.turnNumber)
            : null;
          const pendingEvent = round && turn && turn.targetErrandId
            ? round.errands.find((e) => e.id === turn.targetErrandId && e.status === 'pending')
            : null;
          return {
            phase: g.phase,
            turnKind: turn?.kind || null,
            basketId: turn?.item?.basket || null,
            pendingClockActionId: pendingClock?.action.id || null,
            pendingEventActionId: pendingEvent?.action.id || null
          };
        });

        if (state.phase !== 'playing') break;

        if (state.pendingClockActionId) {
          await page.locator(`.errand-action-btn[data-action-id="${state.pendingClockActionId}"]`).click();
          await expect(page.locator('#statusBanner')).toHaveClass(/ok/);
        }

        if (state.turnKind === 'visitor') {
          if (state.pendingEventActionId) {
            await page.locator(`.errand-action-btn[data-action-id="${state.pendingEventActionId}"]`).click();
          } else {
            await page.locator('#btnVisitorGreet').click();
          }
        } else if (state.basketId) {
          await page.locator(`.basket-btn[data-basket-id="${state.basketId}"]`).click();
        }
      }

      await expect(page.locator('#roundOverlay')).toHaveClass(/active/);
      await expect(page.locator('#roundRecapList .round-recap-item.done')).toHaveCount(2);
      await page.locator('#btnNextRound').click();
    }

    await expect(page.locator('#screen-results')).toHaveClass(/active/);
    await expect(page.locator('#resAccuracy')).toHaveText('100%');
    await expect(page.locator('#resErrands')).toHaveText('4 / 4');
    await expect(page.locator('#resLevel')).toHaveText('3');
    await expect(page.locator('#btnPlayAgain')).toContainText('רמה 4');

    const scoreVal = Number(await page.locator('#resScore').textContent());
    expect(scoreVal).toBeGreaterThan(0);

    await page.locator('#btnPlayAgain').click();
    await expect(page.locator('#screen-play')).toHaveClass(/active/);
    await expect(page.locator('#hudLevel')).toHaveText('רמה 4');

    errTracker.expectNoErrors();
  });

  test('handles distractor visitors, wrong baskets, and missed errands gracefully on Level 4', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/remembering-errands.html', 4);
    await page.locator('#btnReadyToPlay').click();

    // Play Round 1 intentionally skipping errands and greeting all visitors
    let sawDistractorVisitor = false;
    while (true) {
      const state = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: RememberingErrandsGlobal }).ActiveThinkingGame;
        const round = g.currentRound;
        const turn = round ? round.turns[g.turnIndex] : null;
        return {
          phase: g.phase,
          turnKind: turn?.kind || null,
          isDistractorVisitor: turn?.kind === 'visitor' && !turn.targetErrandId,
          basketId: turn?.item?.basket || null
        };
      });

      if (state.phase !== 'playing') break;

      if (state.turnKind === 'visitor') {
        if (state.isDistractorVisitor) sawDistractorVisitor = true;
        await page.locator('#btnVisitorGreet').click();
      } else if (state.basketId) {
        await page.locator(`.basket-btn[data-basket-id="${state.basketId}"]`).click();
      }
    }

    expect(sawDistractorVisitor).toBe(true);
    await expect(page.locator('#roundOverlay')).toHaveClass(/active/);
    await expect(page.locator('#roundRecapList .round-recap-item.missed')).toHaveCount(2);

    errTracker.expectNoErrors();
  });

  test('appears in index.html catalog under memory and new filters with new badge and opens cleanly from search', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const counts = await page.evaluate(() => {
      const cat = (window as unknown as {
        ActiveThinkingCatalog?: Array<{ cat: string; isNew?: boolean; num: number; he: string }>;
      }).ActiveThinkingCatalog || [];
      return {
        total: cat.length,
        memory: cat.filter((g) => g.cat === 'memory').length,
        newCount: cat.filter((g) => g.isNew).length
      };
    });

    await expect(page.locator('.filter-btn[data-filter="all"]')).toContainText(String(counts.total));
    await expect(page.locator('.filter-btn[data-filter="memory"]')).toContainText(String(counts.memory));
    await expect(page.locator('.filter-btn[data-filter="new"]')).toContainText(String(counts.newCount));

    // Check under "new" filter
    await page.locator('.filter-btn[data-filter="new"]').click();
    const cardInNew = page.locator('.game-card', { hasText: 'לזכור בזמן' });
    await expect(cardInNew).toBeVisible();
    await expect(cardInNew.locator('.new-tag')).toContainText('חדש');
    await expect(cardInNew).toContainText('#59');

    // Check under "memory" filter and search
    await page.locator('.filter-btn[data-filter="memory"]').click();
    await page.locator('#searchInput').fill('לזכור בזמן');
    const card = page.locator('.game-card', { hasText: 'לזכור בזמן' });
    await expect(card).toBeVisible();

    await card.locator('.play-link').click();
    await expect(page).toHaveURL(/games\/remembering-errands\.html$/);
    await expect(page.locator('#screen-instructions')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
