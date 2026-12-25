import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createStripeWebhookRecoveryHandler } from "../_shared/stripe_webhook_recovery_handler.ts";

serve(createStripeWebhookRecoveryHandler({
  env: (name) => Deno.env.get(name),
  createAdmin: (url, key, options) => createClient(url, key, options),
  fetchWebhook: (input, init) => fetch(input, init),
}));
