const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
const style = source.match(/<style>([\s\S]*?)<\/style>/i)?.[1] || '';

test('Requests renders as readable stacked cards on narrow mobile screens', async ({ page }) => {
  expect(source).toContain('id="requestsTableContainer"');
  for (const labelAssignment of [
    "name.dataset.label = tr('customer'",
    "service.dataset.label = tr('service'",
    "status.dataset.label = tr('status'",
    "priority.dataset.label = tr('priority'",
    "summary.dataset.label = tr('aiSummary'",
    "reply.dataset.label = tr('suggestedReply'",
    "action.dataset.label = tr('action'"
  ]) {
    expect(source).toContain(labelAssignment);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.setContent(`
    <style>${style}</style>
    <main id="requestsView">
      <div id="requestsTableContainer">
        <table>
          <thead><tr><th>Customer</th><th>Service</th><th>Status</th><th>Priority</th><th>AI Summary</th><th>Suggested Reply</th><th>Action</th></tr></thead>
          <tbody>
            <tr>
              <td data-label="Customer">Test customer</td>
              <td data-label="Service">Plumbing repair</td>
              <td data-label="Status"><select><option>Pending</option></select></td>
              <td data-label="Priority">Medium</td>
              <td data-label="AI Summary">A summary that should wrap naturally without widening the page.</td>
              <td data-label="Suggested Reply">A suggested reply that remains readable in a compact card.</td>
              <td data-label="Action"><button>View details</button><button>Analyze again</button></td>
            </tr>
          </tbody>
        </table>
      </div>
    </main>
  `);

  await expect(page.locator('#requestsView tbody tr')).toHaveCSS('display', 'grid');
  await expect(page.locator('#requestsView tbody td').first()).toHaveCSS('display', 'grid');
  await expect(page.locator('#requestsView table')).toHaveCSS('min-width', '0px');
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth
  }));
  expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
});


test('Customers renders as readable stacked cards without horizontal page scrolling on mobile', async ({ page }) => {
  expect(source).toContain('id="customersTableContainer"');
  for (const labelAssignment of [
    "name.dataset.label = tr('customer'",
    "email.dataset.label = tr('email'",
    "phone.dataset.label = tr('phone'",
    "actions.dataset.label = tr('action'"
  ]) {
    expect(source).toContain(labelAssignment);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.setContent(`
    <style>${style}</style>
    <main id="customersView">
      <div id="customersTableContainer">
        <table>
          <thead><tr><th>Customer</th><th>Email</th><th>Phone</th><th>Action</th></tr></thead>
          <tbody>
            <tr>
              <td data-label="Customer">Test customer</td>
              <td data-label="Email">customer@example.com</td>
              <td data-label="Phone">+34 600 000 000</td>
              <td data-label="Action"><button>View profile</button><button>Delete</button></td>
            </tr>
          </tbody>
        </table>
      </div>
    </main>
  `);

  await expect(page.locator('#customersView tbody tr')).toHaveCSS('display', 'grid');
  await expect(page.locator('#customersView tbody td').first()).toHaveCSS('display', 'grid');
  await expect(page.locator('#customersView table')).toHaveCSS('min-width', '0px');
  const labelWordBreak = await page.locator('#customersView tbody td').nth(1).evaluate(el => getComputedStyle(el, '::before').wordBreak);
  expect(labelWordBreak).toBe('normal');
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      labelColumn: parseFloat(getComputedStyle(document.querySelector('#customersView tbody td')).gridTemplateColumns.split(' ')[0])
    }));
    expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
    expect(dimensions.labelColumn).toBeGreaterThanOrEqual(104);
  }
});


test('Customers keeps multiword labels readable on 320px screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.setContent(`
    <style>${style}</style>
    <main id="customersView">
      <div id="customersTableContainer">
        <table><tbody><tr>
          <td data-label="Correo electrónico">autonomiq.contact@example.com</td>
          <td data-label="Cliente">AUTONOMIQ TEST</td>
          <td data-label="Teléfono">—</td>
          <td data-label="Acción"><button>Ver perfil</button><button>Eliminar</button></td>
        </tr></tbody></table>
      </div>
    </main>
  `);

  const label = page.locator('#customersView tbody td').first();
  const metrics = await label.evaluate(el => {
    const labelStyle = getComputedStyle(el, '::before');
    return {
      column: parseFloat(getComputedStyle(el).gridTemplateColumns.split(' ')[0]),
      wordBreak: labelStyle.wordBreak,
      overflowWrap: labelStyle.overflowWrap,
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth
    };
  });
  expect(metrics.column).toBeGreaterThanOrEqual(132);
  expect(metrics.wordBreak).toBe('normal');
  expect(metrics.overflowWrap).toBe('normal');
  const emailColumns = await page.locator('#customersView tbody td').nth(1).evaluate(el => getComputedStyle(el).gridTemplateColumns);
  expect(emailColumns.trim().split(/\s+/)).toHaveLength(1);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
});


test('Requests filters use full-width mobile rows and keep long localized labels readable', async ({ page }) => {
  expect(source).toContain('class="request-filters"');
  expect(style).toContain('.request-filters{');
  await page.setContent(`
    <style>${style}</style>
    <main id="requestsView" style="width:100%;padding:0 15px">
      <section class="card" style="margin:0;padding:17px">
        <div class="request-filters">
          <select id="requestStatusFilter"><option selected>Alle Status</option></select>
          <select id="requestPriorityFilter"><option selected>Alle Prioritäten</option></select>
          <select id="requestServiceFilter"><option selected>Alle Dienstleistungen</option></select>
        </div>
      </section>
    </main>
  `);

  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const metrics = await page.evaluate(() => {
      const container = document.querySelector('.request-filters');
      const selects = [...container.querySelectorAll('select')];
      const rects = selects.map(el => el.getBoundingClientRect());
      return {
        viewport: document.documentElement.clientWidth,
        page: document.documentElement.scrollWidth,
        containerWidth: container.getBoundingClientRect().width,
        columns: getComputedStyle(container).gridTemplateColumns.split(' ').length,
        widths: rects.map(rect => rect.width),
        tops: rects.map(rect => Math.round(rect.top))
      };
    });
    expect(metrics.page).toBeLessThanOrEqual(metrics.viewport);
    expect(metrics.columns).toBe(1);
    expect(metrics.widths.every(width => width >= metrics.containerWidth - 1)).toBe(true);
    expect(metrics.tops[1]).toBeGreaterThan(metrics.tops[0]);
    expect(metrics.tops[2]).toBeGreaterThan(metrics.tops[1]);
  }
});
