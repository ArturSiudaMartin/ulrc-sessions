// Port of reference/tests/shot.js: nothing is wider than the phone, in light and dark mode. Screenshots go to test-results/ for a look.
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { open, helpers } from './helpers.js';

for (const colorScheme of ['light', 'dark']) test.describe(colorScheme, () => {
  test.use({ colorScheme });
  test('fits the phone width', async ({ page }, info) => {
    const errs = await open(page, '/?mock&examples');
    const { btn, swap, settings, home } = helpers(page);
    const noSideScroll = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const shot = name => page.screenshot({ path: info.outputPath(name + '.png'), fullPage: true });
    // the page follows the device setting, and the icon button offers the other mode (a sun for light, a moon for dark), at the top; the page buttons are in a bar fixed to the bottom of the screen
    await expect(page.locator('#theme')).toHaveAccessibleName(colorScheme === 'dark' ? 'Light mode' : 'Dark mode'); await expect(page.locator('#theme svg')).toHaveCount(1);
    const nav = await page.locator('#nav').boundingBox(), high = page.viewportSize().height;
    expect((await page.locator('#theme').boundingBox()).y).toBeLessThan(100); expect(Math.round(nav.y + nav.height)).toBe(high);
    await page.evaluate(() => scrollTo(0, 1e5)); expect(Math.round((await page.locator('#nav').boundingBox()).y)).toBe(Math.round(nav.y));   // it stays put when the page scrolls
    expect(await page.evaluate(() => document.querySelector('#list').getBoundingClientRect().bottom <= document.querySelector('#nav').getBoundingClientRect().top)).toBe(true);   // and never covers the end of the page
    await swap(); await noSideScroll(); await shot('member');
    await swap(); await noSideScroll(); await shot('admin');
    await settings(); await noSideScroll(); await shot('settings');
    await page.setInputFiles('#t-file', path.resolve('reference/Nov_26.pdf')); await expect(page.locator('form[data-kind=tt] fieldset')).toHaveCount(28, { timeout: 20000 });
    await noSideScroll(); await page.locator('form[data-kind=tt]').screenshot({ path: info.outputPath('timetable.png') }); await btn('Cancel').click();
    await btn('Add plan').click(); await btn('Add exercise').click();
    await page.locator('.x-name').first().fill('Bent-over row'); await page.locator('.x-sets').first().fill('4'); await page.locator('.x-reps').first().fill('8-10');
    for (const r of await page.locator('.blk').evaluateAll(els => els.map(el => [el.getBoundingClientRect().right, el.querySelector('.x-reps').getBoundingClientRect().right])))
      expect(r[1]).toBeLessThanOrEqual(r[0]);                                           // the reps box stays inside its row
    await noSideScroll(); await shot('plan');
    await btn('Cancel').click(); await home(); await btn('Add session').click(); await btn('Add pieces').click();
    await noSideScroll(); await shot('add');
    // every tap target is at least 44px tall
    expect(await page.locator('button, input:not([type=hidden]), select').evaluateAll(els => els.filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).length)).toBe(0);
    expect(errs).toEqual([]);
  });
});
