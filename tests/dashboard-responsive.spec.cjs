const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
const styleStart = source.indexOf('<style>');
const styleEnd = source.indexOf('</style>', styleStart);
const style = styleStart >= 0 && styleEnd > styleStart
  ? source.slice(styleStart + '<style>'.length, styleEnd)
  : '';

test('Dashboard notifications render as compact readable cards on mobile without hiding items', async ({ page }) => {
  expect(source).toContain('notifications.forEach(notification => {');
  expect(source).toContain('list.appendChild(item);');
  expect(source).toContain('item.textContent = notification.text;');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.setContent(`
    <style>${style}</style>
    <main>
      <div id="notificationList">
        ${Array.from({ length: 11 }, (_, i) => `<p>Seguimiento atrasado: Cliente ${i + 1} — Servicio de mantenimiento</p>`).join('')}
      </div>
    </main>
  `);

  const list = page.locator('#notificationList');
  await expect(list.locator('p')).toHaveCount(11);
  await expect(list).toHaveCSS('display', 'grid');
  await expect(list.locator('p').first()).toHaveCSS('border-radius', '10px');
  await expect(list.locator('p').first()).toHaveCSS('font-size', '13px');

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth
  }));
  expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
});
