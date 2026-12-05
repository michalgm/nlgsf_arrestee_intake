// Form registry: which form configs this server serves, chosen by environment variables so running a
// different form needs no code changes.
//
//   FORMS=forms/intake.js,forms/outtake.js   form modules to load (default: forms/default.js). Paths are relative
//                                            to the backend directory; each file's name is the form's id.
//   DEFAULT_FORM=intake                      served for /forms with no id (default: the first in FORMS)
//
// A form module default-exports its config (plain data, see packages/formality/src/core/compile.js) and may export
// `debugValues` (prefill for ?debug=1, served only when ENABLE_DEBUG_VALUES is on; see settings.js).
//
// Request ids are only ever looked up in the registry built here at startup, never used to build file paths.
import path, { basename, extname, isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";
// The same rules the browser enforces, reused to check unencrypted submissions (formality/core has no React or UI).
import { compileForm } from "@memoryhole/formality/core";
import { keyId, publicKey } from "./encryption.js";
import { CAPTCHA_ASSETS, CAPTCHA_ENDPOINT, ENABLE_CAPTCHA, ENABLE_ENCRYPTION } from "./settings.js";

const ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

export const parseFormList = (value = "forms/default.js") =>
  value
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

export const formIdFromPath = (path) => {
  const id = basename(path, extname(path));
  if (!ID_PATTERN.test(id)) {
    throw new Error(`Form file name "${basename(path)}" must be lowercase letters, digits, - or _ (it becomes the id)`);
  }
  return id;
};

// Shallow structural check; full config validation (checkConfig, compileForm strict) runs in the tests.
const checkConfig = (id, config) => {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error(`Form "${id}": the default export must be a form config object`);
  }
};

export async function loadForms({
  list = parseFormList(process.env.FORMS),
  baseDir = path.join(import.meta.dirname, ".."),
} = {}) {
  const forms = new Map();
  for (const path of list) {
    const id = formIdFromPath(path);
    if (forms.has(id)) throw new Error(`Two forms are named "${id}"`);
    const file = isAbsolute(path) ? path : join(baseDir, path);
    let mod;
    try {
      mod = await import(pathToFileURL(file).href);
    } catch (error) {
      throw new Error(`Could not load form "${id}" from ${file}: ${error.message}`, { cause: error });
    }
    checkConfig(id, mod.default);
    // A day of slack on "now" bounds: the server's date may differ from the date where the person is.
    const compiled = compileForm(mod.default, { dateSlackDays: 1 });
    if (!compiled.pages.length) {
      throw new Error(`Form "${id}": the config needs "pages", "sections" or "fields" (with at least one field)`);
    }
    forms.set(id, { id, config: mod.default, compiled, debugValues: mod.debugValues });
  }
  if (!forms.size) throw new Error("No forms registered (FORMS is empty)");
  return forms;
}

export const settings = () => ({
  encryption: ENABLE_ENCRYPTION ? { keyId, publicKey } : null,
  captcha: ENABLE_CAPTCHA
    ? {
        endpoint: CAPTCHA_ENDPOINT,
        ...(CAPTCHA_ASSETS && { wasmUrl: CAPTCHA_ASSETS.wasmUrl, hashwxUrl: CAPTCHA_ASSETS.hashwxUrl }),
      }
    : null,
});

// What GET /forms/:id returns. `success` stays on the server: /submit returns it once a submission is accepted.
export const formResponse = (form, { includeDebug = false } = {}) => {
  const publicConfig = { ...form.config };
  delete publicConfig.success;
  return {
    id: form.id,
    version: form.config.version ?? null,
    config: publicConfig,
    settings: settings(),
    ...(includeDebug && form.debugValues && { debugValues: form.debugValues }),
  };
};
