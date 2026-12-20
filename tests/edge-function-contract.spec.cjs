const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

test('Gemini Edge Function keeps its server-side safety and error contract', async () => {
  const source = fs.readFileSync(
    path.join(process.cwd(), 'supabase/functions/autonomiq-ai/index.ts'),
    'utf8'
  );
  const security = fs.readFileSync(
    path.join(process.cwd(), 'supabase/functions/_shared/security.ts'),
    'utf8'
  );

  // CORS must allow only explicitly configured frontend origins.
  expect(source).toContain('parseAllowedOrigins(Deno.env.get("APP_ALLOWED_ORIGINS"))');
  expect(security).toContain('"http://localhost:8005"');
  expect(security).toContain('allowedOrigins.includes(origin)');
  expect(security).toContain('headers["Access-Control-Allow-Origin"] = origin');
  expect(source).not.toContain('"Access-Control-Allow-Origin": "*"');

  // Only authenticated POST requests should reach the analysis workflow.
  expect(source).toContain('if (req.method === "OPTIONS")');
  expect(source).toContain('if (req.method !== "POST")');
  expect(source).toContain('Authentication required');
  expect(source).toContain('await supabase.auth.getUser()');
  expect(source).toContain('Invalid session');

  // Required server configuration and input bounds must be checked.
  expect(source).toContain('Deno.env.get("GEMINI_API_KEY")');
  expect(source).toContain('const MAX_TEXT_LENGTH = 6000');
  expect(security).toContain('typeof requestId !== "string"');
  expect(security).toContain('Request body must contain valid JSON');
  expect(security).toContain('Request body must be a JSON object');
  expect(security).toContain('requestId.length > 100');
  expect(source).toContain('.slice(0, MAX_TEXT_LENGTH)');
  expect(source).toContain('Request not found or access denied');

  // Provider failures, malformed output, and incomplete output must fail safely.
  expect(source).toContain('geminiResponse.status === 429');
  expect(source).toContain('Gemini returned an empty response');
  expect(source).toContain('JSON.parse(rawText)');
  expect(source).toContain('Gemini returned an unreadable analysis');
  expect(source).toContain('Gemini returned incomplete analysis');

  // Persisted model output is constrained to known values and bounded lengths.
  expect(source).toContain('allowedLanguages.includes(analysis.language)');
  expect(source).toContain('allowedPriorities.includes(analysis.priority)');
  expect(source).toContain('.slice(0, 100)');
  expect(source).toContain('.slice(0, 200)');
  expect(source).toContain('.slice(0, 1500)');
  expect(source).toContain('if (updateError || !updatedRequest)');

  // The API key must be used only in the outbound provider request, not returned.
  expect(source).toContain('"x-goog-api-key": geminiApiKey');
  const successPayload = source.slice(source.indexOf('return json({\n      success: true'));
  expect(successPayload).not.toContain('geminiApiKey');
});
