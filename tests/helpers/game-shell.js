const { expect } = require('@playwright/test');

/**
 * Attach listeners that collect console errors and uncaught page errors.
 * Call `expectNoErrors()` at the end of the test.
 */
function trackPageErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Ignore offline Google Fonts network errors in air-gapped environments
      if (text.includes('fonts.googleapis.com') || text.includes('fonts.gstatic.com')) return;
      errors.push(`console.error: ${text}`);
    }
  });
  return {
    errors,
    expectNoErrors() {
      expect(errors, `Unexpected browser errors:\n${errors.join('\n')}`).toEqual([]);
    }
  };
}

/**
 * Navigate to a game, verify instructions screen, pick a level, and start the session.
 */
async function openGameAndStart(page, gamePath, level = 1) {
  await page.goto(gamePath, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#screen-instructions')).toHaveClass(/active/);
  await page.locator('#levelSelect').selectOption(String(level));
  await page.locator('#btnStartSession').click();
  await expect(page.locator('#screen-play')).toHaveClass(/active/);
}

/**
 * Verify the page does not overflow horizontally.
 */
async function assertNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth - window.innerWidth;
  });
  expect(overflow, `Horizontal overflow detected: ${overflow}px`).toBeLessThanOrEqual(2);
}

/**
 * Verify pause and resume overlay works cleanly.
 */
async function verifyPauseAndResume(page) {
  await page.locator('#btnPause').click();
  await expect(page.locator('#pauseOverlay')).toHaveClass(/active/);
  await page.locator('#btnResume').click();
  await expect(page.locator('#pauseOverlay')).not.toHaveClass(/active/);
}

module.exports = {
  trackPageErrors,
  openGameAndStart,
  assertNoHorizontalOverflow,
  verifyPauseAndResume
};
