import { verify } from "npm:sigstore@5.0.3";

Deno.test("pinned Sigstore verifier imports in Deno npm compatibility runtime", () => {
  if (typeof verify !== "function") throw new Error("sigstore_verify_export_missing");
});

Deno.test("Sigstore verifier rejects malformed bundles instead of accepting them", async () => {
  let rejected = false;
  try {
    await verify({} as never);
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("malformed_sigstore_bundle_was_not_rejected");
});
