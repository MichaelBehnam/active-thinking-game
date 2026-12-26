import { test, expect } from '@playwright/test';
import { assertNoHorizontalOverflow, trackPageErrors } from './helpers/game-shell';

test.describe('Catalog new games filter', () => {
  test('filters catalog to only new games and combines cleanly with search', async ({ page }) => {
    const errTracker = trackPageErrors(page);
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page);

    const catalogInfo = await page.evaluate(() => {
      const cat = (window as unknown as {
        ActiveThinkingCatalog?: Array<{ num: number; he: string; isNew?: boolean }>;
      }).ActiveThinkingCatalog || [];
      return {
        total: cat.length,
        newGames: cat.filter((g) => g.isNew).map((g) => ({ num: g.num, he: g.he }))
      };
    });

    expect(catalogInfo.newGames.length).toBeGreaterThan(0);

    const newFilterBtn = page.locator('.filter-btn[data-filter="new"]');
    await expect(newFilterBtn).toBeVisible();
    await expect(newFilterBtn).toContainText(String(catalogInfo.newGames.length));

    await newFilterBtn.click();
    await expect(newFilterBtn).toHaveClass(/active/);

    const cards = page.locator('#catalogRoot .game-card');
    await expect(cards).toHaveCount(catalogInfo.newGames.length);

    for (const game of catalogInfo.newGames) {
      const card = page.locator('#catalogRoot .game-card', { hasText: game.he });
      await expect(card).toBeVisible();
      await expect(card.locator('.new-tag')).toContainText('חדש');
    }

    // Searching for an active new game keeps it visible
    await page.locator('#searchInput').fill('נקודה לנקודה');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('נקודה לנקודה');

    // Searching for graduated games no longer marked as new shows empty state under "new" filter
    await page.locator('#searchInput').fill('רמיקוב');
    await expect(cards).toHaveCount(0);
    await expect(page.locator('#emptyState')).toHaveClass(/active/);

    // Searching for an older game under the "new" filter shows empty state
    await page.locator('#searchInput').fill('שחמט');
    await expect(cards).toHaveCount(0);
    await expect(page.locator('#emptyState')).toHaveClass(/active/);

    // Resetting search and clicking "all" restores full catalog
    await page.locator('#searchInput').fill('');
    await page.locator('.filter-btn[data-filter="all"]').click();
    await expect(cards).toHaveCount(catalogInfo.total);

    errTracker.expectNoErrors();
  });
});
