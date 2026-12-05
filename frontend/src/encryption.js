import _sodium from "libsodium-wrappers";

// Builds a sealer from the encryption settings served with the form ({ keyId, publicKey }). The payload is
// sealed with the server's public key; only the holder of the private key (offline) can read it.
export async function createSealer({ keyId, publicKey: encodedPublicKey }) {
  await _sodium.ready;
  const sodium = _sodium;
  const publicKey = sodium.from_base64(encodedPublicKey, sodium.base64_variants.ORIGINAL);
  if (publicKey.length !== sodium.crypto_box_PUBLICKEYBYTES) {
    throw new Error("Invalid public key length");
  }
  return {
    seal(payload) {
      const cipherText = sodium.to_base64(
        sodium.crypto_box_seal(JSON.stringify(payload), publicKey),
        sodium.base64_variants.ORIGINAL,
      );
      return { version: 1, keyId, cipherText };
    },
  };
}
