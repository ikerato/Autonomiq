import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createGoogleCalendarDisconnectHandler } from "../_shared/google_calendar_disconnect_handler.ts";

const createSupabaseClient: any = createClient;
serve(createGoogleCalendarDisconnectHandler({
  env: (name) => Deno.env.get(name),
  createUserClient: (url, key, authorization) => createSupabaseClient(url, key, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  }),
  createAdmin: (url, key) => createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }),
}));
