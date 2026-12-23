import { expect, test, type Page } from '@playwright/test';
import { CONTROLS, MODULES } from '../../src/params';
import type { Instrument } from '../../src/engine/instrument';

declare global {
  interface Window { __sc?: Instrument }
}

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
});
test.afterEach(() => expect(errors, 'the page logged errors').toEqual([]));

async function open(page: Page, hash = ''): Promise<void> {
  await page.goto('./?debug' + hash);
  await page.waitForFunction(() => !!window.__sc && window.__sc.activePreset >= 0);
}
const param = (page: Page, key: string): Promise<number> => page.evaluate((k) => (window.__sc!.P as unknown as Record<string, number>)[k], key);
const knob = (page: Page, label: string) => page.getByRole('slider', { name: label, exact: true });

test('draws a picture as soon as it loads', async ({ page }) => {
  await open(page);
  const level = await page.evaluate(() => { const sc = window.__sc!; sc.step(90); const l = sc.core.meas.level; sc.run(); return l; });
  expect(level).toBeGreaterThan(0.001);
  await expect(page.locator('.ptitle b')).toHaveText('Caustic');
});

test('every parameter has exactly one control', async ({ page }) => {
  await open(page);
  const expected = Object.keys(CONTROLS).length;
  expect(await page.locator('.knob, .seg').count()).toBe(expected);
  // and every module's controls are split between the strip and its panel with nothing left out
  for (const m of MODULES) expect(new Set(m.all).size, m.id).toBe(m.all.length);
});

test('programs load from the pads, the number keys and the list', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: '3 Raster', exact: true }).click();
  await expect(page.locator('.ptitle b')).toHaveText('Raster');
  expect(page.url()).toContain('#raster');
  await page.keyboard.press('5');
  await expect(page.locator('.ptitle b')).toHaveText('Bloom');
  await page.locator('#plist button').first().click();
  await expect(page.locator('.ptitle b')).toHaveText('Lissajous');
  await expect(page.locator('[data-bind="about"]').first()).toContainText('a fifth apart');
});

test('a program named in the address loads, and changing the address loads another', async ({ page }) => {
  await open(page, '#murmuration');
  await expect(page.locator('.ptitle b')).toHaveText('Murmuration');
  await page.evaluate(() => { location.hash = '#signature'; });
  await expect(page.locator('.ptitle b')).toHaveText('Signature');
});

test('a group name opens the rest of its controls and Escape closes it', async ({ page }) => {
  await open(page);
  const trigger = page.locator('#groups .gname', { hasText: 'Loop' });
  await expect(trigger).toContainText('+5');
  await trigger.click();
  const panel = page.locator('#panel-loop');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('slider', { name: 'Loop Edges' })).toBeVisible();
  await expect(panel.getByRole('slider', { name: 'Loop Persist' })).toHaveCount(0);
  const [ph, sh] = await page.evaluate(() => [document.getElementById('panel-loop')!.offsetHeight, document.getElementById('stage')!.offsetHeight]);
  expect(ph).toBeLessThanOrEqual(sh * 0.63);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('a knob turns from the keyboard and resets on a double click', async ({ page }) => {
  await open(page);
  const fold = knob(page, 'Beam Fold');
  const before = await param(page, 'fold');
  await fold.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  expect(await param(page, 'fold')).toBeGreaterThan(before);
  await fold.dblclick();
  expect(await param(page, 'fold')).toBe(0);
});

test('a saved sound stays after the page is reloaded and loads back', async ({ page }) => {
  await open(page);
  await expect(page.locator('#mine-empty')).toBeVisible();
  await page.evaluate(() => { window.__sc!.set('fold', 0.6); window.__sc!.set('persist', 0.97); });
  await page.getByRole('button', { name: 'Save sound' }).click();
  await expect(page.locator('#mine li')).toHaveCount(1);
  await expect(page.locator('#mine .mname')).toHaveValue('Caustic 1');

  await page.reload();
  await page.waitForFunction(() => !!window.__sc && window.__sc.activePreset >= 0);
  await expect(page.locator('#mine li')).toHaveCount(1);
  expect(await param(page, 'fold')).toBe(0);
  await page.locator('#mine').getByRole('button', { name: 'Load' }).click();
  expect(await param(page, 'fold')).toBeCloseTo(0.6, 5);
  expect(await param(page, 'persist')).toBeCloseTo(0.97, 5);

  // renaming and deleting
  await page.locator('#mine .mname').fill('Soft caustic');
  await page.locator('#mine .mname').press('Tab');
  await page.reload();
  await expect(page.locator('#mine .mname')).toHaveValue('Soft caustic');
  // the confirmation only waits a few seconds, so stop the picture while clicking through it
  await page.waitForFunction(() => !!window.__sc);
  await page.evaluate(() => window.__sc!.step(0));
  const del = page.locator('#mine').getByRole('button', { name: 'Delete' });
  await del.click();
  await page.locator('#mine').getByRole('button', { name: 'Really delete?' }).click();
  await expect(page.locator('#mine li')).toHaveCount(0);
});

test('a sound link opens the same sound', async ({ page }) => {
  await open(page, '#bloom;fold=0.4&scale=1');
  await expect(page.locator('.ptitle b')).toHaveText('Bloom');
  expect(await param(page, 'fold')).toBeCloseTo(0.4, 5);
  expect(await param(page, 'scale')).toBe(1);
});

test('recording runs until stopped, offers the video and keeps a take that plays back', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start sound' }).click();
  const rec = page.locator('#rec');
  await rec.click();
  await expect(rec).toContainText('Stop');
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__sc!.set('fold', 0.5));
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__sc!.set('fold', 0.9));
  await page.waitForTimeout(500);
  await rec.click();
  await expect(rec).toContainText('Record');

  const card = page.locator('#tcard');
  await expect(card).toBeVisible();
  await expect(page.locator('#mine li')).toHaveCount(1);
  await expect(page.locator('#mine .k')).toContainText('Take');
  const [file] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: 'Download video' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^signal-console-.*\.(mp4|webm)$/);

  // play it back: fold moves through what was recorded and ends where the take ended
  await card.getByRole('button', { name: 'Play it back' }).click();
  await expect.poll(() => param(page, 'fold')).toBeGreaterThan(0.4);
  await expect.poll(() => param(page, 'fold')).toBeCloseTo(0.9, 5);

  // its link carries the take to a fresh page
  await page.locator('#mine').getByRole('button', { name: 'Copy link' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toContain('#t=');
  await page.evaluate(() => localStorage.clear());
  await page.goto('about:blank');
  await page.goto(url);
  await page.waitForFunction(() => !!window.__sc);
  const start = page.locator('#start');
  await expect(start).toContainText('Play the take');
  await start.click();
  await expect.poll(() => param(page, 'fold')).toBeCloseTo(0.9, 5);
});

test('Keys mode plays the scale', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start sound' }).click();
  await page.keyboard.press('k');
  await expect(page.locator('#keysrow')).toBeVisible();
  const before = await param(page, 'pitch');
  await page.keyboard.press('d');
  expect(await param(page, 'pitch')).not.toBe(before);
  // the same notes can be tapped or clicked, and the octave buttons rename them
  const first = page.locator('#notekeys button').first();
  const low = await first.textContent();
  await page.getByRole('button', { name: 'Oct +' }).click();
  expect(await first.textContent()).not.toBe(low);
  const held = await param(page, 'pitch');
  await page.locator('#notekeys button').nth(4).click();
  expect(await param(page, 'pitch')).not.toBe(held);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#keysrow')).toBeHidden();
});

for (const [width, height] of [[1280, 720], [1024, 768], [820, 1180], [390, 844]] as const) {
  test(`fits a ${width} wide window with every strip control in view`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const out = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const off = [...document.querySelectorAll<HTMLElement>('#groups .knob, #groups .seg, .sacts .cap, .site nav a')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > vw + 1; }).map((e) => e.getAttribute('aria-label') ?? e.textContent);
      const small = [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => e.childElementCount === 0 && e.textContent.trim() && e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 11).length;
      return { overflow: document.documentElement.scrollWidth - vw, off, small };
    });
    expect(out.overflow).toBeLessThanOrEqual(0);
    expect(out.off).toEqual([]);
    expect(out.small).toBe(0);
  });
}
