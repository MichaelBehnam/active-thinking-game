import { expect, type Page } from '@playwright/test';

export interface PageErrorTracker {
  readonly errors: string[];
  expectNoErrors: () => void;
}

/**
 * Attach listeners that collect console errors and uncaught page errors.
 * Call `expectNoErrors()` at the end of the test.
 */
export function trackPageErrors(page: Page): PageErrorTracker {
  const errors: string[] = [];

  page.on('pageerror', (err: Error) => {
    errors.push(`pageerror: ${err.message}`);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      const locUrl = msg.location()?.url || '';
      // Ignore offline Google Fonts network errors in air-gapped environments
      if (text.includes('fonts.googleapis.com') || text.includes('fonts.gstatic.com') || locUrl.includes('fonts.googleapis.com')) {
        return;
      }
      errors.push(`console.error: ${text}${locUrl ? ` (${locUrl})` : ''}`);
    }
  });

  return {
    errors,
    expectNoErrors(): void {
      expect(errors, `Unexpected browser errors:\n${errors.join('\n')}`).toEqual([]);
    }
  };
}

/**
 * Navigate to a game, verify instructions screen, pick a level, and start the session.
 */
export async function openGameAndStart(page: Page, gamePath: string, level = 1): Promise<void> {
  await page.goto(gamePath, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#screen-instructions')).toHaveClass(/active/);
  await page.locator('#levelSelect').selectOption(String(level));
  await page.locator('#btnStartSession').click();
  await expect(page.locator('#screen-play')).toHaveClass(/active/);
}

/**
 * Verify the page does not overflow horizontally.
 */
export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth - window.innerWidth;
  });
  expect(overflow, `Horizontal overflow detected: ${overflow}px`).toBeLessThanOrEqual(2);
}

/**
 * Verify pause and resume overlay works cleanly.
 */
export async function verifyPauseAndResume(page: Page): Promise<void> {
  await page.locator('#btnPause').click();
  await expect(page.locator('#pauseOverlay')).toHaveClass(/active/);
  await page.locator('#btnResume').click();
  await expect(page.locator('#pauseOverlay')).not.toHaveClass(/active/);
}
