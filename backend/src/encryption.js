import { createHash } from "node:crypto";
import { ENABLE_ENCRYPTION } from "./settings.js";

export const deriveKeyId = (key) => createHash("sha256").update(key).digest("hex").slice(0, 16);

// Only required when encryption is on.
export const publicKey = ENABLE_ENCRYPTION ? process.env.PUBLIC_ENCRYPTION_KEY : null;
if (ENABLE_ENCRYPTION) {
  if (!publicKey) {
    throw new Error("ENABLE_ENCRYPTION is on but PUBLIC_ENCRYPTION_KEY is not set");
  }
  if (Buffer.from(publicKey, "base64").length !== 32) {
    throw new Error("Invalid PUBLIC_ENCRYPTION_KEY environment variable");
  }
}

export const keyId = publicKey ? deriveKeyId(Buffer.from(publicKey, "base64")) : null;
