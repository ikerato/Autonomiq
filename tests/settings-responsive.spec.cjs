const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
const styleStart = source.indexOf('<style>');
const styleEnd = source.indexOf('</style>', styleStart);
const style = styleStart >= 0 && styleEnd > styleStart
  ? source.slice(styleStart + '<style>'.length, styleEnd)
  : '';

test('Settings fields and long translated text fit narrow mobile screens', async ({ page }) => {
  expect(source).toContain('id="settingsView"');
  expect(source).toContain('id="interfaceLanguage"');
  expect(source).toContain('id="companySettingsForm"');
  expect(source).toContain('id="settingsCompanyName"');

  await page.setContent(`
    <style>${style}</style>
    <main>
      <section id="settingsView">
        <div class="card">
          <h2>Einstellungen</h2>
          <p class="sub">Verwalten Sie Unternehmensinformationen und Einstellungen.</p>
          <div class="card">
            <h3>Präferenzen</h3>
            <label for="interfaceLanguage">Sprache der Benutzeroberfläche</label>
            <select id="interfaceLanguage"><option>Deutsch</option></select>
            <p class="sub">Die Sprache der Benutzeroberfläche wird in Ihrem Konto gespeichert und auf Ihren Geräten synchronisiert. Anfrageinhalte und KI-generierte Antworten behalten ihre jeweilige Sprache.</p>
          </div>
          <div class="card">
            <h3>Unternehmensinformationen</h3>
            <form id="companySettingsForm">
              <label for="settingsCompanyName">Unternehmensname</label>
              <input id="settingsCompanyName" value="AUTONOMIQ Demo Services">
              <button type="submit">Änderungen speichern</button>
              <p>Änderungen gespeichert.</p>
            </form>
          </div>
        </div>
      </section>
    </main>
  `);

  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const metrics = await page.evaluate(() => {
      const ids = ['settingsView', 'interfaceLanguage', 'settingsCompanyName', 'companySettingsForm'];
      const rects = Object.fromEntries(ids.map(id => {
        const rect = document.getElementById(id).getBoundingClientRect();
        return [id, { left: rect.left, right: rect.right, width: rect.width }];
      }));
      return {
        viewport: document.documentElement.clientWidth,
        page: document.documentElement.scrollWidth,
        formColumns: getComputedStyle(document.getElementById('companySettingsForm')).gridTemplateColumns,
        languageWidth: rects.interfaceLanguage.width,
        companyWidth: rects.settingsCompanyName.width,
        formWidth: rects.companySettingsForm.width,
        rects
      };
    });

    expect(metrics.page).toBeLessThanOrEqual(metrics.viewport);
    expect(metrics.formColumns.trim().split(/\\s+/)).toHaveLength(1);
    expect(metrics.languageWidth).toBeLessThanOrEqual(metrics.formWidth);
    expect(metrics.companyWidth).toBeLessThanOrEqual(metrics.formWidth);
    for (const rect of Object.values(metrics.rects)) {
      expect(rect.left).toBeGreaterThanOrEqual(-1);
      expect(rect.right).toBeLessThanOrEqual(width + 1);
    }
  }
});
