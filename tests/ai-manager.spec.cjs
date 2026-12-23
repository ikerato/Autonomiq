const { test, expect } = require('@playwright/test');

test('AI Manager opens and renders mocked request insights', async ({ page }) => {
  // This end-to-end test covers navigation, CRUD actions, retries, and five-language UI checks.
  // Give the full browser flow enough time on slower GitHub-hosted runners.
  test.setTimeout(90_000);
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `
        const oldDate = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
        const recentDate = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
        const requests = [
          { id: 'r1', customer_id: 'c1', service_type: 'Plumbing', description: 'Water is leaking under the kitchen sink.', status: 'pending', ai_category: 'Plumbing', ai_priority: 'high', ai_summary: 'Urgent leak reported', ai_processed_at: recentDate, created_at: oldDate, follow_up_completed: false, reviewed_at: null, customers: { name: 'Test High Priority' } },
          { id: 'r2', service_type: 'Electrical', description: 'The outlet is not working.', status: 'pending', ai_category: null, ai_priority: null, ai_summary: null, ai_processed_at: null, created_at: recentDate, customers: { name: 'Test Review Request' } },
          { id: 'r3', service_type: 'Heating', description: 'The completed heating repair.', status: 'completed', ai_category: 'Heating', ai_priority: 'high', ai_summary: 'Completed job', ai_processed_at: recentDate, created_at: oldDate, follow_up_completed: false, customers: { name: 'Completed Request' } }
        ];
        globalThis.__autonomiqTestState = { requests, updates: [], preferences: null, preferenceWrites: [], invokeCalls: 0, failNextInvoke: false, nextInvokeMode: null, failDraftLookup: false, existingEmailDraft: null, emailSendCalls: [] };
        function createClient() {
          const auth = {
            getSession: async () => ({ data: { session: { access_token: 'test-token', user: { id: 'test-user' } } } }),
            getUser: async () => ({ data: { user: { id: 'test-user' } } }),
            onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
            signOut: async () => ({ error: null })
          };
          return {
            auth,
            functions: {
              invoke: async (functionName, options) => {
                const state = globalThis.__autonomiqTestState;
                if (functionName === 'autonomiq-email' && options?.body?.action === 'draft') {
                  state.emailDraftCalls = (state.emailDraftCalls || []).concat([options.body]);
                  const created = !state.existingEmailDraft;
                  if (created || options.body.replace_existing === true) {
                    state.existingEmailDraft = { id: 'draft-1', status: 'draft', subject: options.body.subject, text_body: options.body.text };
                  }
                  return { data: { success: true, draft: { id: 'draft-1', status: 'draft', created } }, error: null };
                }
                if (functionName === 'autonomiq-email' && options?.body?.action === 'approve_and_send') {
                  state.emailSendCalls.push(options.body);
                  state.existingEmailDraft.status = 'sent';
                  return { data: { success: true, email_id: options.body.email_id, status: 'sent' }, error: null };
                }
                state.invokeCalls += 1;
                const mode = state.nextInvokeMode;
                state.nextInvokeMode = null;
                if (state.failNextInvoke || mode === 'returned-error') {
                  state.failNextInvoke = false;
                  return { data: null, error: { message: 'Simulated temporary network failure' } };
                }
                if (mode === 'unsuccessful-result') {
                  return {
                    data: { success: false, error: 'Gemini quota temporarily unavailable' },
                    error: null
                  };
                }
                if (mode === 'rate-limit') {
                  return {
                    data: null,
                    error: { message: 'Rate limit exceeded (429). Retry later.' }
                  };
                }
                if (mode === 'unexpected-response') {
                  return { data: { unexpected: true }, error: null };
                }
                if (mode === 'thrown-exception') {
                  throw new Error('Simulated connection interruption');
                }
                return {
                  data: { success: true, analysis: { ai_priority: 'medium' } },
                  error: null
                };
              }
            },
            from(table) {
              const query = {
                filters: {},
                select() { return this; },
                eq(column, value) { this.filters[column] = value; return this; },
                gte(column, value) { this.filters[column] = value; return this; },
                lt(column, value) { this.filters[column] = value; return this; },
                order() { return this; },
                limit() { return this; },
                insert() { return this; },
                upsert(values) { this.upsertValues = values; return this; },
                update(values) { this.updateValues = values; return this; },
                delete() { return this; },
                maybeSingle: async function () {
                  if (table === 'companies') return { data: { id: 'test-company', name: 'AUTONOMIQ Test Co' }, error: null };
                  if (table === 'user_preferences') return { data: globalThis.__autonomiqTestState.preferences, error: null };
                  if (table === 'service_requests' && this.filters.id) {
                    return { data: requests.find(item => item.id === this.filters.id) || null, error: null };
                  }
                  if (table === 'email_outbox') return globalThis.__autonomiqTestState.failDraftLookup
                     ? { data: null, error: { message: 'Simulated draft lookup failure' } }
                     : { data: globalThis.__autonomiqTestState.existingEmailDraft, error: null };
                  if (table === 'customers' && this.filters.id) {
                    return { data: { name: 'Test High Priority', email: 'customer@example.test', phone: '+34000000000' }, error: null };
                  }
                  return { data: null, error: null };
                },
                single: async () => ({ data: { id: 'test-row' }, error: null }),
                then(resolve, reject) {
                  if (table === 'user_preferences' && this.upsertValues) {
                    globalThis.__autonomiqTestState.preferences = { ...this.upsertValues };
                    globalThis.__autonomiqTestState.preferenceWrites.push({ ...this.upsertValues });
                  }
                  if (table === 'service_requests' && this.updateValues) {
                    globalThis.__autonomiqTestState.updates.push({
                      values: { ...this.updateValues },
                      filters: { ...this.filters }
                    });
                    const target = requests.find(item => item.id === this.filters.id);
                    if (target) Object.assign(target, this.updateValues);
                  }
                  const data = table === 'service_requests' ? requests : [];
                  return Promise.resolve({ data, error: null }).then(resolve, reject);
                }
              };
              return query;
            }
          };
        }
        export { createClient };
      `
    })
  );

  await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' });
  await expect(page.locator('#dashboard')).not.toHaveClass(/hidden/);
  await page.getByRole('button', { name: 'AI Manager' }).click();

  await expect(page.locator('#aiManagerView')).not.toHaveClass(/hidden/);
  await expect(page.locator('#aiHighPriorityCount')).toHaveText('1');
  await expect(page.locator('#aiOverdueCount')).toHaveText('1');
  await expect(page.locator('#aiUnanalyzedCount')).toHaveText('1');
  await expect(page.locator('#aiOpenCount')).toHaveText('2');
  await expect(page.locator('#aiPriorityList')).toContainText('Test High Priority');
  await expect(page.locator('#aiFollowUpList')).toContainText('Test High Priority');
  await expect(page.locator('#aiOpportunityList')).toContainText('Test Review Request');
  await page.getByRole('button', { name: 'Mark as reviewed' }).click();
  await expect(page.locator('#aiOpportunityList')).not.toContainText('Test Review Request');
  const reviewResult = await page.evaluate(() => {
    const request = globalThis.__autonomiqTestState.requests.find(item => item.id === 'r2');
    const update = globalThis.__autonomiqTestState.updates.find(item => item.filters.id === 'r2');
    return { request, update };
  });
  expect(reviewResult.request.status).toBe('pending');
  expect(reviewResult.request.reviewed_at).toBeTruthy();
  expect(reviewResult.request.reviewed_by).toBe('test-user');
  expect(reviewResult.update.filters.company_id).toBe('test-company');
  expect(reviewResult.update.values.reviewed_by).toBe('test-user');

  await page.getByRole('button', { name: 'Mark follow-up as completed' }).click();
  await expect(page.locator('#aiOverdueCount')).toHaveText('0');
  const followUpResult = await page.evaluate(() => {
    const request = globalThis.__autonomiqTestState.requests.find(item => item.id === 'r1');
    const update = globalThis.__autonomiqTestState.updates.find(item => item.filters.id === 'r1');
    return { request, update };
  });
  expect(followUpResult.request.status).toBe('pending');
  expect(followUpResult.request.follow_up_completed).toBe(true);
  expect(followUpResult.request.follow_up_completed_at).toBeTruthy();
  expect(followUpResult.update.filters.company_id).toBe('test-company');
  await expect(page.locator('#aiPriorityList')).toContainText('Original request: Water is leaking under the kitchen sink.');
  await page.getByRole('button', { name: 'Open in Requests' }).first().click();
  await expect(page.locator('#requestsView')).not.toHaveClass(/hidden/);
  await expect(page.locator('tr[data-request-id="r1"]')).toBeVisible();

  // Requests search and filters must narrow the list without writing data or invoking AI.
  await page.locator('#requestSearch').fill('Test Review Request');
  await expect(page.locator('tr[data-request-id="r2"]')).toBeVisible();
  await expect(page.locator('tr[data-request-id="r1"]')).toHaveCount(0);
  await page.locator('#requestSearch').fill('');

  await page.locator('#requestStatusFilter').selectOption('completed');
  await expect(page.locator('tr[data-request-id="r3"]')).toBeVisible();
  await expect(page.locator('tr[data-request-id="r1"]')).toHaveCount(0);
  await page.locator('#requestStatusFilter').selectOption('');

  await page.locator('#requestPriorityFilter').selectOption('high');
  await expect(page.locator('tr[data-request-id="r1"]')).toBeVisible();
  await expect(page.locator('tr[data-request-id="r3"]')).toBeVisible();
  await expect(page.locator('tr[data-request-id="r2"]')).toHaveCount(0);
  await page.locator('#requestPriorityFilter').selectOption('');

  await page.locator('#requestServiceFilter').selectOption('Plumbing');
  await expect(page.locator('tr[data-request-id="r1"]')).toBeVisible();
  await expect(page.locator('tr[data-request-id="r2"]')).toHaveCount(0);
  await page.locator('#requestServiceFilter').selectOption('');

  const filterSafety = await page.evaluate(() => ({
    invokes: globalThis.__autonomiqTestState.invokeCalls,
    updates: globalThis.__autonomiqTestState.updates.length
  }));
  expect(filterSafety).toEqual({ invokes: 0, updates: 2 });

  await page.evaluate(() => {
    globalThis.__autonomiqTestState.requests.find(item => item.id === 'r1').description = '<img src=x onerror=alert(1)> Original details';
  });
  const detailButton = page.getByRole('button', { name: 'View details' }).first();
  await detailButton.click();
  await expect(page.locator('#requestDetailPanel')).toBeVisible();
  await expect(page.locator('#detailDescription')).toHaveText('<img src=x onerror=alert(1)> Original details');
  await expect(page.locator('#detailDescription img')).toHaveCount(0);
  await expect(page.locator('#detailCustomer')).toHaveText('Test High Priority');
  await expect(page.locator('#detailEmail')).toHaveText('customer@example.test');
  const detailSafety = await page.evaluate(() => ({
    invokes: globalThis.__autonomiqTestState.invokeCalls,
    updates: globalThis.__autonomiqTestState.updates.length
  }));
  expect(detailSafety).toEqual({ invokes: 0, updates: 2 });
  await page.locator('#emailDraftSubject').fill('Your plumbing request');
  await page.locator('#emailDraftText').fill('Thank you for contacting us. We will follow up shortly.');
  await page.locator('#saveEmailDraft').click();
  await expect(page.locator('#emailDraftMessage')).toContainText('Draft saved for review.');
  const savedDraftCall = await page.evaluate(() => globalThis.__autonomiqTestState.emailDraftCalls?.[0]);
  expect(savedDraftCall).toMatchObject({
    action: 'draft',
    request_id: 'r1',
    subject: 'Your plumbing request',
    text: 'Thank you for contacting us. We will follow up shortly.'
  });
  await expect(page.locator('#saveEmailDraft')).toBeDisabled();
  await expect(page.locator('#emailDraftMessage')).toContainText('Draft saved for review.');
  await page.locator('#closeRequestDetail').click();
  await expect(page.locator('#requestDetailPanel')).toBeHidden();

  // Reopening the request must load the saved draft and prevent another draft.
  await detailButton.click();
  await expect(page.locator('#emailDraftSubject')).toHaveValue('Your plumbing request');
  await expect(page.locator('#emailDraftText')).toHaveValue('Thank you for contacting us. We will follow up shortly.');
  await expect(page.locator('#saveEmailDraft')).toBeDisabled();
  await expect(page.locator('#emailDraftMessage')).toContainText('An existing draft is loaded in the fields above.');
  await expect(page.locator('#replaceEmailDraft')).toBeVisible();
  await page.locator('#emailDraftSubject').fill('Updated plumbing appointment');
  await page.locator('#emailDraftText').fill('We have updated your request and will contact you shortly.');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#replaceEmailDraft').click();
  await expect(page.locator('#emailDraftMessage')).toContainText('Draft replaced and saved for review.');
  const replacedDraft = await page.evaluate(() => ({
    draft: globalThis.__autonomiqTestState.existingEmailDraft,
    call: globalThis.__autonomiqTestState.emailDraftCalls?.[1]
  }));
  expect(replacedDraft.draft).toMatchObject({
    id: 'draft-1',
    subject: 'Updated plumbing appointment',
    text_body: 'We have updated your request and will contact you shortly.'
  });
  expect(replacedDraft.call).toMatchObject({
    action: 'draft',
    replace_existing: true,
    subject: 'Updated plumbing appointment',
    text: 'We have updated your request and will contact you shortly.'
  });
  await page.locator('#closeRequestDetail').click();
  await expect(page.locator('#requestDetailPanel')).toBeHidden();
  await detailButton.click();
  await expect(page.locator('#emailDraftSubject')).toHaveValue('Updated plumbing appointment');
  await expect(page.locator('#emailDraftText')).toHaveValue('We have updated your request and will contact you shortly.');
  await expect(page.locator('#replaceEmailDraft')).toBeVisible();
  await page.locator('#closeRequestDetail').click();
  await expect(page.locator('#requestDetailPanel')).toBeHidden();

  // If the existing-draft lookup fails, creation must remain blocked to avoid duplicates.
  await page.evaluate(() => { globalThis.__autonomiqTestState.failDraftLookup = true; });
  await detailButton.click();
  await expect(page.locator('#saveEmailDraft')).toBeDisabled();
  await expect(page.locator('#emailDraftMessage')).toContainText('Could not verify the draft state');
  await page.locator('#closeRequestDetail').click();
  await expect(page.locator('#requestDetailPanel')).toBeHidden();
  await page.evaluate(() => { globalThis.__autonomiqTestState.failDraftLookup = false; });

  // Approval and sending are tested only against the in-memory function mock.
  await detailButton.click();
  await expect(page.locator('#approveAndSendEmail')).toBeVisible();

  // Approval must be blocked if editable fields no longer match the persisted draft.
  await page.locator('#emailDraftSubject').fill('Unsaved subject change');
  await page.locator('#emailDraftText').fill('Unsaved body change');
  await page.locator('#approveAndSendEmail').click();
  await expect(page.locator('#emailSendConfirmation')).toBeHidden();
  await expect(page.locator('#emailDraftMessage')).toContainText('fields differ from the saved draft');
  const blockedApprovalCalls = await page.evaluate(() => globalThis.__autonomiqTestState.emailSendCalls.length);
  expect(blockedApprovalCalls).toBe(0);

  // Restoring the exact saved values allows confirmation to show the persisted payload.
  await page.locator('#emailDraftSubject').fill('Updated plumbing appointment');
  await page.locator('#emailDraftText').fill('We have updated your request and will contact you shortly.');
  await page.locator('#approveAndSendEmail').click();
  await expect(page.locator('#emailSendConfirmation')).toBeVisible();
  await expect(page.locator('#emailConfirmationRecipient')).toHaveText('customer@example.test');
  await expect(page.locator('#emailConfirmationSubject')).toHaveText('Updated plumbing appointment');
  await expect(page.locator('#emailConfirmationBody')).toHaveText('We have updated your request and will contact you shortly.');
  await page.locator('#confirmEmailSend').click();
  await expect(page.locator('#emailDraftMessage')).toContainText('Email sent successfully.');
  await expect(page.locator('#approveAndSendEmail')).toBeHidden();
  const sendCall = await page.evaluate(() => ({
    calls: globalThis.__autonomiqTestState.emailSendCalls,
    draft: globalThis.__autonomiqTestState.existingEmailDraft
  }));
  expect(sendCall.calls).toEqual([{ action: 'approve_and_send', email_id: 'draft-1' }]);
  expect(sendCall.draft.status).toBe('sent');

  // Requests actions that write data are exercised only against the in-memory Supabase mock.
  // Change status and verify the update is scoped to the current company.
  await page.locator('tr[data-request-id="r2"] select').selectOption('in_progress');
  await expect(page.locator('#leadMessage')).toContainText('Request status updated successfully.');
  let requestActions = await page.evaluate(() => ({
    requests: globalThis.__autonomiqTestState.requests,
    updates: globalThis.__autonomiqTestState.updates
  }));
  let statusUpdate = requestActions.updates.find(item =>
    item.filters.id === 'r2' && Object.hasOwn(item.values, 'status')
  );
  expect(statusUpdate.values.status).toBe('in_progress');
  expect(statusUpdate.filters.company_id).toBe('test-company');
  expect(requestActions.requests.find(item => item.id === 'r2').status).toBe('in_progress');

  // Edit reply through the native prompt; no message is sent.
  page.once('dialog', dialog => dialog.accept('Revised reply for QA'));
  await page.getByRole('button', { name: 'Edit reply' }).first().click();
  await expect(page.locator('#leadMessage')).toContainText('Reply updated successfully.');
  requestActions = await page.evaluate(() => ({
    requests: globalThis.__autonomiqTestState.requests,
    updates: globalThis.__autonomiqTestState.updates
  }));
  const replyUpdate = requestActions.updates.find(item =>
    item.filters.id === 'r1' && Object.hasOwn(item.values, 'ai_reply')
  );
  expect(replyUpdate.values.ai_reply).toBe('Revised reply for QA');
  expect(replyUpdate.filters.company_id).toBe('test-company');
  expect(requestActions.requests.find(item => item.id === 'r1').ai_reply).toBe('Revised reply for QA');

  // Toggle the customer-response reminder and verify tenant scoping.
  await page.getByRole('button', { name: 'Waiting for customer' }).first().click();
  await expect(page.locator('#leadMessage')).toContainText('Request marked as waiting for customer.');
  requestActions = await page.evaluate(() => ({
    requests: globalThis.__autonomiqTestState.requests,
    updates: globalThis.__autonomiqTestState.updates,
    invokeCalls: globalThis.__autonomiqTestState.invokeCalls
  }));
  const waitingUpdate = requestActions.updates.find(item =>
    item.filters.id === 'r1' && Object.hasOwn(item.values, 'waiting_for_customer')
  );
  expect(waitingUpdate.values.waiting_for_customer).toBe(true);
  expect(waitingUpdate.filters.company_id).toBe('test-company');
  expect(requestActions.requests.find(item => item.id === 'r1').waiting_for_customer).toBe(true);
  expect(requestActions.invokeCalls).toBe(0);
  expect(requestActions.updates).toHaveLength(5);

  await page.getByRole('button', { name: 'AI Manager' }).click();
  await expect(page.locator('#aiManagerView')).toBeVisible();
  await page.screenshot({ path: 'artifacts/ai-manager-desktop.png', fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#aiManagerView')).toBeVisible();
  const mobileWidths = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
    navButtons: Array.from(document.querySelectorAll('.sidebar .nav-button')).map(button => {
      const rect = button.getBoundingClientRect();
      return { top: rect.top, height: rect.height };
    }),
    sidebar: (() => {
      const element = document.querySelector('.sidebar');
      return { clientWidth: element.clientWidth, scrollWidth: element.scrollWidth, overflowX: getComputedStyle(element).overflowX };
    })()
  }));
  expect(mobileWidths.page).toBeLessThanOrEqual(mobileWidths.viewport);
  expect(mobileWidths.sidebar.overflowX).toBe('auto');
  expect(mobileWidths.sidebar.scrollWidth).toBeGreaterThan(mobileWidths.sidebar.clientWidth);
  expect(Math.max(...mobileWidths.navButtons.map(item => item.top)) - Math.min(...mobileWidths.navButtons.map(item => item.top))).toBeLessThanOrEqual(2);
  await page.screenshot({ path: 'artifacts/ai-manager-mobile.png', fullPage: true });

  await page.getByRole('button', { name: 'Refresh insights' }).click();
  await expect(page.locator('#aiHighPriorityCount')).toHaveText('1');

  await page.evaluate(() => {
    globalThis.__autonomiqTestState.failNextInvoke = true;
  });
  await page.locator('.nav-button[data-view="requestsView"]').click();
  const retryButton = page.getByRole('button', { name: 'Analyze with AI' }).first();
  await retryButton.click();
  const retry = page.getByRole('button', { name: 'Retry analysis' }).first();
  await expect(retry).toBeEnabled();
  await expect(page.locator('#leadMessage')).toContainText('Simulated temporary network failure');

  await retry.click();
  await expect(page.locator('#leadMessage')).toContainText('Request analyzed successfully.');
  const invocationCount = await page.evaluate(() => globalThis.__autonomiqTestState.invokeCalls);
  expect(invocationCount).toBe(2);

  await page.evaluate(() => {
    globalThis.__autonomiqTestState.nextInvokeMode = 'unsuccessful-result';
  });
  await page.getByRole('button', { name: 'Analyze with AI' }).first().click();
  const quotaRetry = page.getByRole('button', { name: 'Retry analysis' }).first();
  await expect(quotaRetry).toBeEnabled();
  await expect(page.locator('#leadMessage')).toContainText('Gemini quota temporarily unavailable');
  await quotaRetry.click();
  await expect(page.locator('#leadMessage')).toContainText('Request analyzed successfully.');

  await page.evaluate(() => {
    globalThis.__autonomiqTestState.nextInvokeMode = 'thrown-exception';
  });
  await page.getByRole('button', { name: 'Analyze with AI' }).first().click();
  const connectionRetry = page.getByRole('button', { name: 'Retry analysis' }).first();
  await expect(connectionRetry).toBeEnabled();
  await expect(page.locator('#leadMessage')).toContainText('Check your connection and retry.');
  await connectionRetry.click();
  await expect(page.locator('#leadMessage')).toContainText('Request analyzed successfully.');

  const finalInvocationCount = await page.evaluate(() => globalThis.__autonomiqTestState.invokeCalls);
  expect(finalInvocationCount).toBe(6);

  // Interface language is stored against the signed-in account, not only this browser.
  await page.locator('.nav-button[data-view="settingsView"]').click();
  await page.locator('#interfaceLanguage').selectOption('es');
  await expect(page.locator('.nav-button[data-view="dashboardView"]')).toHaveText('Panel');
  const savedPreference = await page.evaluate(() => globalThis.__autonomiqTestState.preferences);
  expect(savedPreference).toEqual({ user_id: 'test-user', interface_language: 'es' });

  // Verify the primary navigation is translated in all supported interface languages.
  const languageChecks = [
    ['en', 'Dashboard'],
    ['es', 'Panel'],
    ['fr', 'Tableau de bord'],
    ['it', 'Dashboard'],
    ['de', 'Übersicht']
  ];
  for (const [language, expectedLabel] of languageChecks) {
    await page.locator('#interfaceLanguage').selectOption(language);
    await expect(page.locator('.nav-button[data-view="dashboardView"]')).toHaveText(expectedLabel);
  }

  // Return to English before exercising the English-labelled request form.
  await page.locator('#interfaceLanguage').selectOption('en');
  // Return to the Dashboard so the new-request form is visible and interactable.
  await page.locator('.nav-button[data-view="dashboardView"]').click();
  await expect(page.locator('#dashboardView')).toBeVisible();

  // A request must remain saved even when automatic AI analysis returns a failure.
  await page.evaluate(() => {
    globalThis.__autonomiqTestState.nextInvokeMode = 'unsuccessful-result';
  });
  await page.locator('#customerName').fill('Automatic analysis quota test');
  await page.locator('#service').selectOption({ label: 'Plumbing' });
  await page.locator('#details').fill('The kitchen tap is leaking slowly.');
  await page.locator('#leadForm').evaluate(form => form.requestSubmit());
  await expect(page.locator('#leadMessage')).toContainText(
    'Request saved, but automatic analysis failed.'
  );

  // A thrown connection error must produce the same safe fallback.
  await page.evaluate(() => {
    globalThis.__autonomiqTestState.nextInvokeMode = 'thrown-exception';
  });
  await page.locator('#customerName').fill('Automatic analysis connection test');
  await page.locator('#service').selectOption({ label: 'Plumbing' });
  await page.locator('#details').fill('The bathroom tap is dripping slowly.');
  await page.locator('#leadForm').evaluate(form => form.requestSubmit());
  await expect(page.locator('#leadMessage')).toContainText(
    'Request saved, but automatic analysis failed.'
  );

  const automaticInvocationCount = await page.evaluate(() => globalThis.__autonomiqTestState.invokeCalls);
  expect(automaticInvocationCount).toBe(8);

  // A rate-limit response should remain recoverable and allow a later retry.
  await page.evaluate(() => {
    globalThis.__autonomiqTestState.nextInvokeMode = 'rate-limit';
  });
  await page.locator('.nav-button[data-view="requestsView"]').click();
  await page.getByRole('button', { name: 'Analyze with AI' }).first().click();
  const rateLimitRetry = page.getByRole('button', { name: 'Retry analysis' }).first();
  await expect(rateLimitRetry).toBeEnabled();
  await expect(page.locator('#leadMessage')).toContainText('429');
  await rateLimitRetry.click();
  await expect(page.locator('#leadMessage')).toContainText('Request analyzed successfully.');

  // An unexpected but valid JSON shape must not be treated as a successful analysis.
  await page.evaluate(() => {
    globalThis.__autonomiqTestState.nextInvokeMode = 'unexpected-response';
  });
  await page.getByRole('button', { name: 'Analyze with AI' }).first().click();
  const unexpectedRetry = page.getByRole('button', { name: 'Retry analysis' }).first();
  await expect(unexpectedRetry).toBeEnabled();
  await expect(page.locator('#leadMessage')).toContainText('Analysis failed. You can retry.');
  await unexpectedRetry.click();
  await expect(page.locator('#leadMessage')).toContainText('Request analyzed successfully.');

  const hardenedInvocationCount = await page.evaluate(() => globalThis.__autonomiqTestState.invokeCalls);
  expect(hardenedInvocationCount).toBe(12);

  // Verify interface and dynamically rendered AI Manager text in all supported languages.
  const languageCases = [
    { code: 'en', nav: 'AI Manager', title: 'AI Manager', refresh: 'Refresh insights', open: 'Open in Requests' },
    { code: 'es', nav: 'Gestor IA', title: 'Gestor de IA', refresh: 'Actualizar análisis', open: 'Abrir en Solicitudes' },
    { code: 'fr', nav: 'Gestionnaire IA', title: 'Gestionnaire IA', refresh: 'Actualiser les analyses', open: 'Ouvrir les demandes' },
    { code: 'it', nav: 'Gestore IA', title: 'Gestore IA', refresh: 'Aggiorna analisi', open: 'Apri richieste' },
    { code: 'de', nav: 'KI-Manager', title: 'KI-Manager', refresh: 'Einblicke aktualisieren', open: 'Anfragen öffnen' }
  ];

  for (const language of languageCases) {
    await page.locator('.nav-button[data-view="settingsView"]').click();
    await page.locator('#interfaceLanguage').selectOption(language.code);
    await expect(page.locator('html')).toHaveAttribute('lang', language.code);
    await expect(page.locator('.nav-button[data-view="aiManagerView"]')).toContainText(language.nav);
    await page.locator('.nav-button[data-view="aiManagerView"]').click();
    await expect(page.locator('#aiManagerView h2')).toHaveText(language.title);
    await expect(page.locator('#refreshAiManager')).toHaveText(language.refresh);
    await expect(page.locator('#aiPriorityList')).toContainText(language.open);
  }

  // Capture every primary module at desktop and mobile widths, and guard against page-level overflow.
  await page.locator('.nav-button[data-view="settingsView"]').click();
  await page.locator('#interfaceLanguage').selectOption('en');
  await page.setViewportSize({ width: 1440, height: 1000 });
  const modules = [
    ['dashboardView', 'dashboard'],
    ['customersView', 'customers'],
    ['requestsView', 'requests'],
    ['aiManagerView', 'ai-manager'],
    ['automationsView', 'automations'],
    ['calendarView', 'calendar'],
    ['analyticsView', 'analytics'],
    ['settingsView', 'settings']
  ];

  for (const [view, name] of modules) {
    await page.locator(`.nav-button[data-view="${view}"]`).click();
    await expect(page.locator(`#${view}`)).toBeVisible();
    await page.screenshot({ path: `artifacts/interface-${name}-desktop.png`, fullPage: true });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  for (const [view, name] of modules) {
    await page.locator(`.nav-button[data-view="${view}"]`).click();
    await expect(page.locator(`#${view}`)).toBeVisible();
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(pageWidth, `Unexpected page-level horizontal overflow in ${view}`).toBeLessThanOrEqual(391);
    await page.screenshot({ path: `artifacts/interface-${name}-mobile.png`, fullPage: true });
  }

  // Visit all eight modules in every supported locale, not only the AI Manager.
  const allLocales = ['en', 'es', 'fr', 'it', 'de'];
  for (const locale of allLocales) {
    await page.locator('.nav-button[data-view="settingsView"]').click();
    await page.locator('#interfaceLanguage').selectOption(locale);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);

    for (const [view, name] of modules) {
      const nav = page.locator(`.nav-button[data-view="${view}"]`);
      await expect(nav).toBeVisible();
      await nav.click();
      const section = page.locator(`#${view}`);
      await expect(section).toBeVisible();
      const heading = section.locator('h2').first();
      await expect(heading).toBeVisible();
      await expect(heading).not.toBeEmpty();
      const translationAudit = await section.evaluate(element => ({
        emptyTranslatedNodes: [...element.querySelectorAll('[data-i18n]')]
          .filter(node => !node.textContent.trim()).length,
        untranslatedKeyLeaks: [...element.querySelectorAll('[data-i18n]')]
          .filter(node => node.textContent.trim() === node.getAttribute('data-i18n')).length,
        language: document.documentElement.lang
      }));
      expect(translationAudit.language, `${name} language attribute`).toBe(locale);
      expect(translationAudit.emptyTranslatedNodes, `${name} has empty translated text in ${locale}`).toBe(0);
      expect(translationAudit.untranslatedKeyLeaks, `${name} exposes translation keys in ${locale}`).toBe(0);
    }
  }
});
