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
  let primaryError;
  const cleanupErrors = [];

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

    const { data: upserted, error: saveError } = await supabase
      .from("user_preferences")
      .upsert({ user_id: userId, interface_language: "es" }, { onConflict: "user_id" })
      .select("user_id, interface_language, updated_at")
      .single();
    expect(
      saveError,
      "The authenticated upsert must succeed and return the persisted preference row"
    ).toBeNull();
    expect(upserted, "PostgREST must return the upserted preference row").toMatchObject({
      user_id: userId,
      interface_language: "es"
    });

    const { data: saved, error: readSavedError } = await supabase
      .from("user_preferences")
      .select("user_id, interface_language")
      .eq("user_id", userId)
      .single();
    expect(readSavedError, "The saved preference must be readable immediately after upsert").toBeNull();
    expect(saved, "The immediate read must return the same user's preference").toMatchObject({
      user_id: userId,
      interface_language: "es"
    });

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
  } catch (error) {
    primaryError = error;
  } finally {
    if (userId && preferenceRead) {
      try {
        if (previousPreference) {
          const { error: restoreError } = await supabase
            .from("user_preferences")
            .upsert(previousPreference, { onConflict: "user_id" });
          expect(restoreError, "The original interface preference must be restored").toBeNull();

          const { data: restored, error: verifyRestoreError } = await supabase
            .from("user_preferences")
            .select("user_id, interface_language")
            .eq("user_id", userId)
            .single();
          expect(verifyRestoreError, "The restored preference must be readable").toBeNull();
          expect(restored).toMatchObject({
            user_id: userId,
            interface_language: previousPreference.interface_language
          });
        } else {
          const { error: deleteError } = await supabase
            .from("user_preferences")
            .delete()
            .eq("user_id", userId);
          expect(deleteError, "The temporary preference row must be removed").toBeNull();

          const { data: deleted, error: verifyDeleteError } = await supabase
            .from("user_preferences")
            .select("user_id")
            .eq("user_id", userId)
            .maybeSingle();
          expect(verifyDeleteError, "The cleanup read must succeed").toBeNull();
          expect(deleted, "The temporary preference row must no longer exist").toBeNull();
        }
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError);
      }
    }

    try {
      const { error: signOutError } = await supabase.auth.signOut();
      expect(signOutError, "The AUTONOMIQ-TEST session must be closed").toBeNull();
    } catch (cleanupError) {
      cleanupErrors.push(cleanupError);
    }
  }

  if (primaryError && cleanupErrors.length) {
    throw new AggregateError([primaryError, ...cleanupErrors], "Preference test failed and cleanup also reported an error.");
  }
  if (primaryError) throw primaryError;
  if (cleanupErrors.length) {
    throw new AggregateError(cleanupErrors, "Preference test cleanup failed.");
  }
});
