import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createStripeWebhookHandler } from "../_shared/stripe_webhook_handler.ts";

serve(createStripeWebhookHandler({
  env: (name) => Deno.env.get(name),
  createAdmin: (url, key, options) => createClient(url, key, options),
  fetchStripe: (input, init) => fetch(input, init),
}));
