// Deployment settings from the environment. Security-related switches (encryption, captcha) live here, not in
// form configs: the server has to enforce them, and their secrets are here anyway. The frontend only reads the
// effective values, served with each form (see forms.js).

export const parseBoolean = (value, defaultValue = false) => {
  if (value === undefined || value === null || value === "") return defaultValue;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "yes", "1", "y", "on"].includes(normalized)) return true;
  if (["false", "no", "0", "n", "off"].includes(normalized)) return false;
  return defaultValue;
};

export const ENABLE_ENCRYPTION = parseBoolean(process.env.ENABLE_ENCRYPTION);

// Serve each form's debugValues (prefill for ?debug=1). Defaults to on in development only; turn it on elsewhere to
// test a deployed form. The values are sent with every form response, so they must be made-up test data.
export const ENABLE_DEBUG_VALUES = parseBoolean(
  process.env.ENABLE_DEBUG_VALUES,
  process.env.NODE_ENV === "development",
);
export const ENABLE_CAPTCHA = parseBoolean(process.env.ENABLE_CAPTCHA);

// CAPTCHA_ENDPOINT is the Cap site's base URL, https://<host>/<site key>/ (a URL ending in "siteverify" works too).
// The widget talks to the base URL; the server verifies tokens at <base>siteverify with CAPTCHA_SECRET_KEY.
export const CAPTCHA_ENDPOINT =
  process.env.CAPTCHA_ENDPOINT?.trim()
    .replace(/siteverify\/?$/, "")
    .replace(/\/?$/, "/") || undefined;
export const CAPTCHA_VERIFY_URL = CAPTCHA_ENDPOINT && `${CAPTCHA_ENDPOINT}siteverify`;

// Where the widget downloads its solver's WASM. Unset: Cap's default (cdn.jsdelivr.net, which sees visitors' IPs).
// Set to a base URL serving cap_wasm_bg.wasm and hashwx.wasm, e.g. the Cap server's /assets/ (turn on
// Settings > Widget files in the Cap dashboard).
const assetsBase = process.env.CAPTCHA_ASSETS_URL?.replace(/\/?$/, "/");
export const CAPTCHA_ASSETS = assetsBase
  ? {
      wasmUrl: `${assetsBase}cap_wasm_bg.wasm`,
      hashwxUrl: `${assetsBase}hashwx.wasm`,
      origin: new URL(assetsBase).origin,
    }
  : null;

if (ENABLE_CAPTCHA && !CAPTCHA_ENDPOINT) {
  throw new Error("ENABLE_CAPTCHA is on but CAPTCHA_ENDPOINT is not set");
}
if (ENABLE_CAPTCHA && !process.env.CAPTCHA_SECRET_KEY) {
  throw new Error("ENABLE_CAPTCHA is on but CAPTCHA_SECRET_KEY is not set");
}
