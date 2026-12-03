import _sodium from "libsodium-wrappers";

await _sodium.ready;
const sodium = _sodium;
const { publicKey, privateKey } = sodium.crypto_box_keypair();
console.log("Public Key:", sodium.to_base64(publicKey, sodium.base64_variants.ORIGINAL));
console.log("Private Key:", sodium.to_base64(privateKey, sodium.base64_variants.ORIGINAL));
