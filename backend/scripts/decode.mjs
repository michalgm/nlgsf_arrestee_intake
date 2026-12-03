import _sodium from "libsodium-wrappers";
import "dotenv/config";
import { readFile } from "fs/promises";
import { createHash } from "node:crypto";

const { PRIVATE_KEY } = process.env;

await _sodium.ready;
const sodium = _sodium;
const file = process.argv[2];

if (!file) {
  throw new Error("No file specified");
}
if (!PRIVATE_KEY) {
  throw new Error("No private key specified");
}
const privateKey = sodium.from_base64(PRIVATE_KEY, sodium.base64_variants.ORIGINAL);
if (privateKey.length !== 32) {
  throw new Error("Invalid private key length");
}

const publicKey = sodium.crypto_scalarmult_base(privateKey);

const { keyId: fileKeyId, cipherText } = JSON.parse(await readFile(file, "utf-8"));

const keyId = createHash("sha256").update(publicKey).digest("hex").slice(0, 16);
if (fileKeyId !== keyId) {
  console.error("Key ID mismatch");
  process.exit(1);
}

try {
  const decrypted = sodium.crypto_box_seal_open(
    sodium.from_base64(cipherText, sodium.base64_variants.ORIGINAL),
    publicKey,
    privateKey,
  );
  console.log(JSON.parse(Buffer.from(decrypted).toString("utf-8")));
} catch (error) {
  console.error("Failed to decrypt:", error.message);
  process.exit(1);
}
