import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createStripeBillingHandler } from "../_shared/stripe_billing_api.ts";

serve(createStripeBillingHandler({
  env: (name) => Deno.env.get(name),
  createUserClient: (url, key, authorization) => createClient(url, key, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  }),
  createAdmin: (url, key) => createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }),
  fetchStripe: (input, init) => fetch(input, init),
}));
