import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createWhatsAppWebhookHandler, type StoredWhatsAppEvent } from "../_shared/whatsapp_webhook.ts";

serve(createWhatsAppWebhookHandler({
  appSecret: Deno.env.get("WHATSAPP_APP_SECRET"),
  verifyToken: Deno.env.get("WHATSAPP_VERIFY_TOKEN"),
  encryptionKey: Deno.env.get("WHATSAPP_EVENT_ENCRYPTION_KEY"),
  encryptionKeyVersion: Deno.env.get("WHATSAPP_EVENT_ENCRYPTION_KEY_VERSION"),
  storeEvents: async (events: StoredWhatsAppEvent[]) => {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) throw new Error("whatsapp_storage_not_configured");

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await admin.rpc("record_whatsapp_webhook_event_batch", {
      p_events: events.map((event) => ({
        waba_id: event.wabaId,
        phone_number_id: event.phoneNumberId,
        event_key: event.eventKey,
        event_type: event.eventType,
        provider_message_id: event.providerMessageId,
        event_timestamp: event.eventTimestamp,
        payload_sha256: event.payloadSha256,
        key_version: event.encryptedPayload.keyVersion,
        nonce_base64: event.encryptedPayload.nonceBase64,
        ciphertext_base64: event.encryptedPayload.ciphertextBase64,
      })),
    });
    if (error) {
      if (error.code === "23505") throw new Error("whatsapp_event_identity_conflict");
      if (error.code === "P0001" && error.message === "whatsapp_event_account_unlinked") {
        throw new Error("whatsapp_event_account_unlinked");
      }
      throw new Error("whatsapp_event_persistence_failed");
    }
    if (!data || typeof data.stored !== "number" || typeof data.duplicates !== "number") {
      throw new Error("whatsapp_event_persistence_failed");
    }
    return { stored: data.stored, duplicates: data.duplicates };
  },
}));
