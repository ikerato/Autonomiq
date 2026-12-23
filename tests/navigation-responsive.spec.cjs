const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
const styleStart = source.indexOf('<style>');
const styleEnd = source.indexOf('</style>', styleStart);
const style = styleStart >= 0 && styleEnd > styleStart
  ? source.slice(styleStart + '<style>'.length, styleEnd)
  : '';

test('mobile navigation exposes all eight modules through its own horizontal scroller', async ({ page }) => {
  expect(source).toContain('scroll-snap-type: x proximity;');
  expect(source).toContain('scroll-snap-align: start;');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.setContent(`
    <style>${style}</style>
    <main style="width:94%;margin:20px auto">
      <aside class="sidebar">
        <h3>AUTONOMIQ</h3>
        ${['Dashboard','Customers','Requests','AI Manager','Automations','Calendar','Analytics','Settings'].map((name, i) => `<button class="nav-button" data-view="view${i}">${name}</button>`).join('')}
      </aside>
    </main>
  `);

  const sidebar = page.locator('.sidebar');
  const buttons = sidebar.locator('.nav-button');
  await expect(buttons).toHaveCount(8);

  const before = await page.evaluate(() => ({
    pageWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
    navWidth: document.querySelector('.sidebar').clientWidth,
    navContentWidth: document.querySelector('.sidebar').scrollWidth
  }));
  expect(before.navContentWidth).toBeGreaterThan(before.navWidth);
  expect(before.pageWidth).toBeLessThanOrEqual(before.viewportWidth);

  await sidebar.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  await expect(buttons.last()).toBeVisible();

  const after = await page.evaluate(() => ({
    pageWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
    lastRight: document.querySelector('.nav-button:last-child').getBoundingClientRect().right,
    navRight: document.querySelector('.sidebar').getBoundingClientRect().right
  }));
  expect(after.lastRight).toBeLessThanOrEqual(after.navRight + 1);
  expect(after.pageWidth).toBeLessThanOrEqual(after.viewportWidth);
});
