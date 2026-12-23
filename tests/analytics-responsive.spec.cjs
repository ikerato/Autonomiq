const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
const styleStart = source.indexOf('<style>');
const styleEnd = source.indexOf('</style>', styleStart);
const style = styleStart >= 0 && styleEnd > styleStart
  ? source.slice(styleStart + '<style>'.length, styleEnd)
  : '';

test('Analytics charts keep long translated labels inside narrow mobile cards', async ({ page }) => {
  expect(source).toContain('id="analyticsView"');
  expect(source).toContain('id="priorityChart"');
  expect(source).toContain('id="servicesChart"');
  expect(source).toContain('createChart(\'priorityChart\', priorities)');
  expect(source).toContain('createChart(\'servicesChart\', services)');

  await page.setContent(`
    <style>${style}</style>
    <main>
      <section id="analyticsView">
        <div class="card">
          <div id="priorityChart" class="analytics-chart">
            <div class="chart-row">
              <span class="chart-label">Elektroinstallationsarbeiten</span>
              <div class="chart-track"><div class="chart-fill" style="width:100%"></div></div>
              <span class="chart-value">12</span>
            </div>
            <div class="chart-row">
              <span class="chart-label">Wartung und Instandhaltung von Klimaanlagen</span>
              <div class="chart-track"><div class="chart-fill" style="width:55%"></div></div>
              <span class="chart-value">7</span>
            </div>
          </div>
        </div>
      </section>
    </main>
  `);

  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const metrics = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('.chart-row')];
      return {
        viewport: document.documentElement.clientWidth,
        page: document.documentElement.scrollWidth,
        rows: rows.map(row => {
          const label = row.querySelector('.chart-label');
          const track = row.querySelector('.chart-track');
          const value = row.querySelector('.chart-value');
          const rowRect = row.getBoundingClientRect();
          return {
            rowWidth: rowRect.width,
            rowScrollWidth: row.scrollWidth,
            labelClientWidth: label.clientWidth,
            labelScrollWidth: label.scrollWidth,
            trackWidth: track.getBoundingClientRect().width,
            valueRight: value.getBoundingClientRect().right,
            rowRight: rowRect.right
          };
        })
      };
    });

    expect(metrics.page).toBeLessThanOrEqual(metrics.viewport);
    for (const row of metrics.rows) {
      expect(row.rowScrollWidth).toBeLessThanOrEqual(row.rowWidth + 1);
      expect(row.labelScrollWidth).toBeLessThanOrEqual(row.labelClientWidth + 1);
      expect(row.trackWidth).toBeGreaterThan(0);
      expect(row.valueRight).toBeLessThanOrEqual(row.rowRight + 1);
    }
  }
});


test('Analytics translates known priorities and service labels while preserving custom names', async () => {
  expect(source).toContain("function translateAnalyticsPriority(value)");
  expect(source).toContain("return ['high', 'medium', 'low'].includes(normalized) ? tr(normalized, value) : value;");
  expect(source).toContain("function translateAnalyticsService(value)");
  for (const key of ['analyticsGasLeak', 'analyticsAirConditioningRepair', 'analyticsHeatingRepair', 'analyticsElectricalInstallation', 'analyticsPlumbingRepair', 'analyticsSystemTest']) {
    expect(source).toContain(key);
  }
  expect(source).toContain("return key ? tr(key, original) : original;");
  expect(source).toContain("translateAnalyticsPriority(item.ai_priority)");
  expect(source).toContain("translateAnalyticsService(item.ai_category || item.service_type");
});


test('Analytics avoids duplicate text summaries and keeps chart states accessible', async () => {
  expect(source).not.toContain('id="analyticsPriority"');
  expect(source).not.toContain('id="analyticsServices"');
  expect(source).toContain('aria-labelledby="priorityChartTitle"');
  expect(source).toContain('aria-labelledby="servicesChartTitle"');
  expect(source).toContain('role="list"');
  expect(source).toContain("row.setAttribute('role', 'listitem')");
  expect(source).toContain("empty.textContent = tr('noData', 'No data')");
  expect(source).toContain("$('priorityChart').textContent = errorMessage");
  expect(source).toContain("$('servicesChart').textContent = errorMessage");
});
