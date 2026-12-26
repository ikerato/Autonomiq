import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createWhatsAppWebhookHandler, type StoredWhatsAppEvent } from "../_shared/whatsapp_webhook.ts";

serve(createWhatsAppWebhookHandler({
  appSecret: Deno.env.get("WHATSAPP_APP_SECRET"),
  verifyToken: Deno.env.get("WHATSAPP_VERIFY_TOKEN"),
  encryptionKey: Deno.env.get("WHATSAPP_EVENT_ENCRYPTION_KEY"),
  encryptionKeyVersion: Deno.env.get("WHATSAPP_EVENT_ENCRYPTION_KEY_VERSION"),
  storeEvent: async (event: StoredWhatsAppEvent) => {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) throw new Error("whatsapp_storage_not_configured");

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await admin.rpc("record_whatsapp_webhook_event", {
      p_waba_id: event.wabaId,
      p_phone_number_id: event.phoneNumberId,
      p_event_key: event.eventKey,
      p_event_type: event.eventType,
      p_provider_message_id: event.providerMessageId,
      p_event_timestamp: event.eventTimestamp,
      p_payload_sha256: event.payloadSha256,
      p_key_version: event.encryptedPayload.keyVersion,
      p_nonce_base64: event.encryptedPayload.nonceBase64,
      p_ciphertext_base64: event.encryptedPayload.ciphertextBase64,
    });
    if (error) {
      if (error.code === "23505") throw new Error("whatsapp_event_identity_conflict");
      throw new Error("whatsapp_event_persistence_failed");
    }
    if (data !== "inserted" && data !== "duplicate" && data !== "unlinked") {
      throw new Error("whatsapp_event_persistence_failed");
    }
    return data;
  },
}));
