// Port of reference/tests/shot.js: nothing is wider than the phone, in light and dark mode. Screenshots go to test-results/ for a look.
import { test, expect } from '@playwright/test';
import { open, helpers } from './helpers.js';

for (const colorScheme of ['light', 'dark']) test.describe(colorScheme, () => {
  test.use({ colorScheme });
  test('fits the phone width', async ({ page }, info) => {
    const errs = await open(page, '/?examples');
    const { btn, admin } = helpers(page);
    const noSideScroll = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const shot = name => page.screenshot({ path: info.outputPath(name + '.png'), fullPage: true });
    // the page follows the device setting, and the button offers the other mode
    await expect(page.locator('#theme')).toHaveText(colorScheme === 'dark' ? 'Light mode' : 'Dark mode');
    await noSideScroll(); await shot('member');
    await admin(); await noSideScroll(); await shot('admin');
    await btn('Add plan').click(); await btn('Add exercise').click();
    await page.locator('.x-name').first().fill('Bent-over row'); await page.locator('.x-sets').first().fill('4'); await page.locator('.x-reps').first().fill('8-10');
    for (const r of await page.locator('.blk').evaluateAll(els => els.map(el => [el.getBoundingClientRect().right, el.querySelector('.x-reps').getBoundingClientRect().right])))
      expect(r[1]).toBeLessThanOrEqual(r[0]);                                           // the reps box stays inside its row
    await noSideScroll(); await shot('plan');
    await btn('Cancel').click(); await btn('Add session').click(); await btn('Add pieces').click();
    await noSideScroll(); await shot('add');
    // tap targets are at least 44px tall, apart from the small buttons the tester made 36px
    expect(await page.locator('button:not(.sm):not(.btns button), input:not([type=hidden]), select').evaluateAll(els => els.filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).length)).toBe(0);
    expect(errs).toEqual([]);
  });
});
