const { test, expect } = require('@playwright/test');

test('new request requires a meaningful description before submission', async ({ page }) => {
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `
        function createClient() {
          return {
            auth: {
              getSession: async () => ({ data: { session: null } }),
              onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })
            },
            from() { throw new Error('Database should not be called in this validation test'); },
            functions: { invoke: async () => { throw new Error('AI should not be called in this validation test'); } }
          };
        }
        export { createClient };
      `
    })
  );

  await page.goto('http://127.0.0.1:4173', { waitUntil: 'domcontentloaded' });
  await page.locator('#leadForm').evaluate(form => {
    let node = form;
    while (node) { node.classList?.remove('hidden'); node = node.parentElement; }
  });

  const customerName = page.locator('#customerName');
  const service = page.locator('#service');
  const description = page.locator('#details');

  await customerName.fill('Validation test');
  await service.selectOption({ label: 'Plumbing' });

  await expect(description).toHaveAttribute('required', '');
  await expect(description).toHaveAttribute('minlength', '10');
  await expect(description).toHaveAttribute('maxlength', '6000');

  expect(await description.evaluate(element => element.checkValidity())).toBe(false);

  await description.fill('Leaking tap');
  expect(await description.evaluate(element => element.checkValidity())).toBe(true);

  await description.fill('Too short');
  expect(await description.evaluate(element => element.checkValidity())).toBe(false);
});
