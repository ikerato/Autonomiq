import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createAutomationWorkerHandler } from "../_shared/automation_worker.ts";
serve(createAutomationWorkerHandler({
  env: (name) => Deno.env.get(name),
  createAdmin: (url,key,options) => createClient(url,key,options),
}));
