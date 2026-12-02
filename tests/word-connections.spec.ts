import { test, expect } from '@playwright/test';
import {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
} from './helpers/game-shell';

interface WordGroup {
  title: string;
  tier: number;
  symbol: string;
  words: string[];
}

interface WordPuzzle {
  id: string;
  level: number;
  groups: WordGroup[];
}

interface WordConnectionsGlobal {
  id: string;
  skills: string[];
  level: number;
  puzzles: WordPuzzle[];
  currentPuzzle: WordPuzzle | null;
  remainingWords: string[];
  selectedWords: string[];
  solvedGroups: WordGroup[];
  mistakes: number;
  hintsUsed: number;
  isPaused: boolean;
}

test.describe('Word Connections (קבוצות מילים) — games/word-connections.html', () => {
  test('all 20 embedded puzzles have 4 groups x 4 unique Hebrew words (16 distinct words) and valid levels 1-10', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/games/word-connections.html', { waitUntil: 'domcontentloaded' });

    const validation = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame?: WordConnectionsGlobal }).ActiveThinkingGame;
      if (!g) return { ok: false, reason: 'missing ActiveThinkingGame' };
      if (g.id !== 'word-connections') return { ok: false, reason: 'unexpected id: ' + g.id };
      if (!Array.isArray(g.puzzles) || g.puzzles.length !== 20) {
        return { ok: false, reason: 'expected 20 puzzles, got ' + (g.puzzles ? g.puzzles.length : 0) };
      }

      const levelCounts: Record<number, number> = {};
      const hebrewRe = /[\u0590-\u05FF]/;

      for (const puzzle of g.puzzles) {
        if (!puzzle || !Array.isArray(puzzle.groups) || puzzle.groups.length !== 4) {
          return { ok: false, reason: 'puzzle ' + (puzzle && puzzle.id) + ' does not have 4 groups' };
        }
        levelCounts[puzzle.level] = (levelCounts[puzzle.level] || 0) + 1;

        const wordSet = new Set<string>();
        const titleSet = new Set<string>();
        for (const grp of puzzle.groups) {
          const cleanTitle = (grp.title || '').trim();
          if (!cleanTitle || !hebrewRe.test(cleanTitle)) {
            return { ok: false, reason: 'invalid Hebrew title in ' + puzzle.id + ': ' + cleanTitle };
          }
          if (titleSet.has(cleanTitle)) {
            return { ok: false, reason: 'duplicate title in ' + puzzle.id + ': ' + cleanTitle };
          }
          titleSet.add(cleanTitle);

          if (!Array.isArray(grp.words) || grp.words.length !== 4) {
            return { ok: false, reason: 'group "' + cleanTitle + '" in ' + puzzle.id + ' does not have 4 words' };
          }
          for (const rawW of grp.words) {
            const w = (rawW || '').trim();
            if (!w || !hebrewRe.test(w)) {
              return { ok: false, reason: 'invalid Hebrew word in ' + puzzle.id + ': ' + w };
            }
            if (wordSet.has(w)) {
              return { ok: false, reason: 'duplicate word "' + w + '" in ' + puzzle.id };
            }
            wordSet.add(w);
          }
        }
        if (wordSet.size !== 16) {
          return { ok: false, reason: 'puzzle ' + puzzle.id + ' has ' + wordSet.size + ' unique words instead of 16' };
        }
      }

      for (let lvl = 1; lvl <= 10; lvl++) {
        if (levelCounts[lvl] !== 2) {
          return { ok: false, reason: 'level ' + lvl + ' has ' + (levelCounts[lvl] || 0) + ' puzzles instead of 2' };
        }
      }

      return { ok: true, skills: g.skills, totalPuzzles: g.puzzles.length, levelCounts };
    });

    expect(validation).toMatchObject({ ok: true, skills: ['problemSolving', 'memory'], totalPuzzles: 20 });
    errTracker.expectNoErrors();
  });

  test('renders 16 tiles across L1, L5, L10 (4 cols desktop / 2 cols mobile), >=48px targets, xlarge + high contrast zero overflow, and Pause/Resume', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    const viewport = page.viewportSize();
    const expectedCols = viewport && viewport.width < 640 ? 2 : 4;

    for (const lvl of [1, 5, 10]) {
      await openGameAndStart(page, '/games/word-connections.html', lvl);
      await expect(page.locator('#wcGrid .wc-tile')).toHaveCount(16);
      await expect(page.locator('#wcSelectedCount')).toContainText('נבחרו 0 מתוך 4');

      const layoutInfo = await page.evaluate(() => {
        const g = (window as unknown as { ActiveThinkingGame: WordConnectionsGlobal }).ActiveThinkingGame;
        const grid = document.getElementById('wcGrid')!;
        const colsStyle = getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
        const tiles = Array.from(grid.querySelectorAll('.wc-tile'));
        const rects = tiles.map((el) => el.getBoundingClientRect());
        return {
          level: g.level,
          remainingCount: g.remainingWords.length,
          colsStyle,
          minWidth: Math.min(...rects.map((r) => r.width)),
          minHeight: Math.min(...rects.map((r) => r.height))
        };
      });

      expect(layoutInfo.level).toBe(lvl);
      expect(layoutInfo.remainingCount).toBe(16);
      expect(layoutInfo.colsStyle).toBe(expectedCols);
      expect(layoutInfo.minWidth).toBeGreaterThanOrEqual(48);
      expect(layoutInfo.minHeight).toBeGreaterThanOrEqual(56);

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
    await expect(page.locator('#wcGrid .wc-tile').first()).toBeEnabled();

    errTracker.expectNoErrors();
  });

  test('supports 3-of-4 feedback ("קרוב מאוד"), Clear Selection, Shuffle, and 2-step Hint', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/word-connections.html', 1);

    const puzzle = await page.evaluate(() => {
      return (window as unknown as { ActiveThinkingGame: WordConnectionsGlobal }).ActiveThinkingGame.currentPuzzle!;
    });

    // 1. Select 3 words from group 0 and 1 word from group 1 -> "קרוב מאוד!"
    const oneAwayWords = [...puzzle.groups[0].words.slice(0, 3), puzzle.groups[1].words[0]];
    for (const w of oneAwayWords) {
      await page.locator(`#wcGrid .wc-tile[data-word="${w}"]`).click();
    }
    await expect(page.locator('#wcSelectedCount')).toContainText('נבחרו 4 מתוך 4');
    await expect(page.locator('#btnSubmitGroup')).toBeEnabled();

    await page.locator('#btnSubmitGroup').click();
    await expect(page.locator('#statusBanner')).toHaveClass(/warn/);
    await expect(page.locator('#statusBanner')).toContainText('קרוב מאוד');

    // 2. Clear Selection (#btnClearSel)
    await page.locator('#btnClearSel').click();
    await expect(page.locator('#wcSelectedCount')).toContainText('נבחרו 0 מתוך 4');
    await expect(page.locator('#btnSubmitGroup')).toBeDisabled();

    // 3. Shuffle (#btnShuffle) preserves all 16 words
    const beforeWords = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#wcGrid .wc-tile')).map((el) => el.getAttribute('data-word') || '')
    );
    await page.locator('#btnShuffle').click();
    const afterWords = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#wcGrid .wc-tile')).map((el) => el.getAttribute('data-word') || '')
    );
    expect(afterWords.slice().sort()).toEqual(beforeWords.slice().sort());

    // 4. Hint (#btnHint): 1st click reveals category name; 2nd click pre-selects 2 words from that group
    await expect(page.locator('#wcHintBanner')).toBeHidden();
    await page.locator('#btnHint').click();
    await expect(page.locator('#wcHintBanner')).toBeVisible();
    await expect(page.locator('#wcHintBanner')).toContainText(puzzle.groups[0].title);

    await page.locator('#btnHint').click();
    await expect(page.locator('#wcSelectedCount')).toContainText('נבחרו 2 מתוך 4');

    const hintState = await page.evaluate(() => {
      const g = (window as unknown as { ActiveThinkingGame: WordConnectionsGlobal }).ActiveThinkingGame;
      return { hintsUsed: g.hintsUsed, selectedWords: g.selectedWords.slice() };
    });
    expect(hintState.hintsUsed).toBe(2);
    expect(hintState.selectedWords.length).toBe(2);
    for (const w of hintState.selectedWords) {
      expect(puzzle.groups[0].words).toContain(w);
    }

    errTracker.expectNoErrors();
  });

  test('completes a full Level 1 board with 100% accuracy and score > 0, and Play Again advances to Level 2', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await openGameAndStart(page, '/games/word-connections.html', 1);

    const groups = await page.evaluate(() => {
      return (window as unknown as { ActiveThinkingGame: WordConnectionsGlobal }).ActiveThinkingGame.currentPuzzle!.groups;
    });

    for (let i = 0; i < groups.length; i++) {
      const grp = groups[i];
      for (const word of grp.words) {
        await page.locator(`#wcGrid .wc-tile[data-word="${word}"]`).click();
      }
      await page.locator('#btnSubmitGroup').click();

      await expect(page.locator('#wcSolvedList .wc-solved-banner')).toHaveCount(i + 1);
      await expect(page.locator(`#wcSolvedList .wc-solved-banner[data-group-title="${grp.title}"]`)).toBeVisible();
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
    await expect(page.locator('#wcGrid .wc-tile')).toHaveCount(16);

    errTracker.expectNoErrors();
  });

  test('appears in index.html catalog under problemSolving filter and opens cleanly from search', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const counts = await page.evaluate(() => {
      const cat = (window as unknown as { ActiveThinkingCatalog?: Array<{ cat: string }> }).ActiveThinkingCatalog || [];
      return {
        total: cat.length,
        problemSolving: cat.filter((g) => g.cat === 'problemSolving').length
      };
    });
    expect(counts.total).toBeGreaterThanOrEqual(56);
    expect(counts.problemSolving).toBeGreaterThanOrEqual(10);
    await expect(page.locator('.filter-btn[data-filter="all"]')).toContainText(String(counts.total));
    await expect(page.locator('.filter-btn[data-filter="problemSolving"]')).toContainText(String(counts.problemSolving));
    await page.locator('.filter-btn[data-filter="problemSolving"]').click();
    await page.locator('#searchInput').fill('קבוצות מילים');

    const card = page.locator('.game-card', { hasText: 'קבוצות מילים' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('#56');
    await expect(card.locator('.new-tag')).toContainText('חדש');

    await card.locator('a.play-link').click();
    await expect(page).toHaveURL(/games\/word-connections\.html$/);
    await expect(page.locator('#screen-instructions')).toHaveClass(/active/);

    errTracker.expectNoErrors();
  });
});
