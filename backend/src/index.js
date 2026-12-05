import "dotenv/config";
import express from "express";
import { createFormSubmit } from "./formSubmit.js";
import helmet from "helmet";
import { keyId } from "./encryption.js";
import { formResponse, loadForm } from "./forms.js";
import {
  CAPTCHA_ASSETS,
  CAPTCHA_ENDPOINT,
  ENABLE_CAPTCHA,
  ENABLE_DEBUG_VALUES,
  ENABLE_ENCRYPTION,
} from "./settings.js";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

// The built frontend (`npm run build` at the root). PUBLIC_DIR overrides it, relative to the backend directory.
const PUBLIC_DIR = resolve(import.meta.dirname, "..", process.env.PUBLIC_DIR ?? "../frontend/dist");

const form = await loadForm();
// The response never changes while the server runs (the form and settings are read at startup), so build it once.
const formJson = formResponse(form, { includeDebug: ENABLE_DEBUG_VALUES });

const app = express();
const port = process.env.PORT || 3000;

// Content Security Policy. The Cap widget needs (https://trycap.dev/guide/widget.html#content-security-policy):
// 'wasm-unsafe-eval' for its solver, blob: workers, connect-src to the Cap server and to wherever it downloads its
// WASM (CAPTCHA_ASSETS_URL if set, else cdn.jsdelivr.net), and a per-response script nonce exposed as window.CAP_SCRIPT_NONCE, because its
// instrumentation runs in a srcdoc iframe that inherits this policy. No style nonce: a nonce would make browsers
// ignore 'unsafe-inline', which MUI's injected styles rely on (helmet's default style-src allows it).
app.use((req, res, next) => {
  res.locals.cspNonce = randomBytes(16).toString("base64");
  next();
});
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "script-src": ["'self'", "'wasm-unsafe-eval'", (req, res) => `'nonce-${res.locals.cspNonce}'`],
        "worker-src": ["'self'", "blob:"],
        "connect-src": [
          ...new Set([
            "'self'",
            ...(ENABLE_CAPTCHA
              ? [new URL(CAPTCHA_ENDPOINT).origin, CAPTCHA_ASSETS?.origin ?? "https://cdn.jsdelivr.net"]
              : []),
          ]),
        ],
      },
    },
  }),
);

// index.html is served here (not by express.static) so the nonce can be added to it.
const sendIndex = async (req, res, next) => {
  try {
    const html = await readFile(join(PUBLIC_DIR, "index.html"), "utf-8");
    const nonce = res.locals.cspNonce;
    const script = `<script nonce="${nonce}">window.CAP_SCRIPT_NONCE = ${JSON.stringify(nonce)};</script>`;
    res.set({ "Cache-Control": "no-cache" });
    res.type("html").send(html.replace(/<head[^>]*>/i, (head) => head + script));
  } catch (error) {
    next(error);
  }
};
app.get(["/", "/index.html"], sendIndex);
app.use(express.static(PUBLIC_DIR, { index: false }));
app.use(express.json({ limit: "32kb" }));
// The form's config plus the settings the browser needs (encryption key, captcha endpoint), in one response.
// Express adds an ETag; no-cache makes browsers revalidate so changes show up.
app.get("/forms", (req, res) => {
  res.set({ "Cache-Control": "no-cache" });
  res.json(formJson);
});
app.post("/submit", createFormSubmit(form));
app.use((err, req, res, _next) => {
  console.error(err.message);
  console.error(err.stack);
  const status = err.status || 500;
  res.status(status).json({
    error:
      process.env.NODE_ENV !== "development" && status === 500
        ? "Something went wrong - please try submitting again. If this message persists, try reloading the page and starting over."
        : err.message || err,
  });
});
app.listen(port, () =>
  console.log(
    `Listening on port ${port}. Form: ${form.id}.` +
      ` Encryption: ${ENABLE_ENCRYPTION ? `on (keyId ${keyId})` : "off"}. Captcha: ${ENABLE_CAPTCHA ? "on" : "off"}.`,
  ),
);
