import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { assertNoHorizontalOverflow, openGameAndStart, trackPageErrors } from './helpers/game-shell';

test.describe('Home button icon and README live URL', () => {
  test('all game HTML files include the home icon on every back-to-home link and README includes live URL', () => {
    const repoRoot = path.resolve(__dirname, '..');
    const readme = fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8');
    expect(readme).toContain('https://michaelbehnam.github.io/active-thinking-game/');

    const gamesDir = path.join(repoRoot, 'games');
    const gameFiles = fs.readdirSync(gamesDir).filter((f) => f.endsWith('.html'));
    expect(gameFiles.length).toBeGreaterThanOrEqual(58);

    for (const file of gameFiles) {
      const html = fs.readFileSync(path.join(gamesDir, file), 'utf8');
      expect(html, `${file} should not contain bare >חזרה לדף הבית</a> without icon`).not.toContain('>חזרה לדף הבית</a>');

      const iconMatches = html.match(/<span aria-hidden="true">🏠<\/span> חזרה לדף הבית<\/a>/g) || [];
      expect(iconMatches.length, `${file} should have home icon on header and results home links`).toBeGreaterThanOrEqual(2);
    }
  });

  test('renders home icon cleanly without horizontal overflow in xlarge font and navigates to hub', async ({ page }) => {
    const errTracker = trackPageErrors(page);

    await openGameAndStart(page, '/games/verbal-numeric-memory.html', 1);

    await page.evaluate(() => {
      document.documentElement.setAttribute('data-font-size', 'xlarge');
      document.documentElement.setAttribute('data-contrast', 'high');
    });

    await assertNoHorizontalOverflow(page);

    const headerHomeLink = page.locator('.header-bar a[href="../index.html"]');
    await expect(headerHomeLink).toBeVisible();
    await expect(headerHomeLink).toContainText('🏠');
    await expect(headerHomeLink).toContainText('חזרה לדף הבית');
    await expect(page.getByRole('link', { name: 'חזרה לדף הבית' })).toBeVisible();

    await headerHomeLink.click();
    await expect(page).toHaveURL(/\/index\.html$/);
    await assertNoHorizontalOverflow(page);

    errTracker.expectNoErrors();
  });
});
