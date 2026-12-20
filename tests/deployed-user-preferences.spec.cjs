const { test, expect } = require("@playwright/test");
const { createClient } = require("@supabase/supabase-js");

const supabaseUrl = process.env.AUTONOMIQ_TEST_SUPABASE_URL || "https://agizfwkfguahrkjxedrc.supabase.co";
const publishableKey = process.env.AUTONOMIQ_TEST_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_QwDF1GpcRF0B5Ou1voeqPA_OQxuolOY";
const testEmail = process.env.AUTONOMIQ_TEST_EMAIL;
const testPassword = process.env.AUTONOMIQ_TEST_PASSWORD;

test("AUTONOMIQ-TEST persists a user's interface language across a fresh login", async () => {
  test.skip(
    !supabaseUrl || !publishableKey || !testEmail || !testPassword,
    "AUTONOMIQ-TEST credentials are not configured; live preference persistence was not run."
  );

  const supabase = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  let userId;
  let previousPreference;
  let preferenceRead = false;

  try {
    const { data: signedIn, error: signInError } = await supabase.auth.signInWithPassword({
      email: testEmail,
      password: testPassword
    });
    expect(signInError, "AUTONOMIQ-TEST account sign-in must succeed").toBeNull();
    userId = signedIn.user.id;

    const { data: before, error: readBeforeError } = await supabase
      .from("user_preferences")
      .select("user_id, interface_language")
      .eq("user_id", userId)
      .maybeSingle();
    expect(readBeforeError, "user_preferences must exist and be readable under RLS").toBeNull();
    preferenceRead = true;
    previousPreference = before;

    const { error: saveError } = await supabase
      .from("user_preferences")
      .upsert({ user_id: userId, interface_language: "es" }, { onConflict: "user_id" });
    expect(saveError, "The authenticated user must be able to save their own preference").toBeNull();

    const { data: saved, error: readSavedError } = await supabase
      .from("user_preferences")
      .select("user_id, interface_language")
      .eq("user_id", userId)
      .single();
    expect(readSavedError).toBeNull();
    expect(saved.interface_language).toBe("es");

    await supabase.auth.signOut();
    const { data: relogged, error: reloginError } = await supabase.auth.signInWithPassword({
      email: testEmail,
      password: testPassword
    });
    expect(reloginError, "The test account must be able to sign in again").toBeNull();
    expect(relogged.user.id).toBe(userId);

    const { data: recovered, error: recoveryError } = await supabase
      .from("user_preferences")
      .select("user_id, interface_language")
      .eq("user_id", userId)
      .single();
    expect(recoveryError).toBeNull();
    expect(recovered.interface_language).toBe("es");
  } finally {
    if (userId && preferenceRead) {
      if (previousPreference) {
        await supabase.from("user_preferences").upsert(previousPreference, { onConflict: "user_id" });
      } else {
        await supabase.from("user_preferences").delete().eq("user_id", userId);
      }
    }
    await supabase.auth.signOut();
  }
});
