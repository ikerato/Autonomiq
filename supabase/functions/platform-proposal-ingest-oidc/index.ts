import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createOidcProposalIngestHandler } from "../_shared/proposal_ingest_handler.ts";
const createSupabaseClient: any = createClient;
serve(createOidcProposalIngestHandler({
  env: (name) => Deno.env.get(name),
  createAdmin: (url, key) => createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }),
}));
