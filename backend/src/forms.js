// The form this server serves, chosen by an environment variable so serving a different form needs no code changes.
//
//   FORM_CONFIG_FILE=intake.js   the form module, relative to backend/forms/ (or an absolute path). Default: default.js.
//                                It can be a symlink: re-point default.js to switch forms.
//
// A form module default-exports its config (plain data, see packages/formality/src/core/compile.js) and may export
// `debugValues` (prefill for ?debug=1, served only when ENABLE_DEBUG_VALUES is on; see settings.js).
//
// The form's id is the name of the real file behind FORM_CONFIG_FILE (symlinks followed), so a default.js that
// points at bayrequest.js records "bayrequest" in submissions. Nothing in a request ever picks a file.
import { realpath } from "node:fs/promises";
import path, { basename, extname, isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";
// The same rules the browser enforces, reused to check unencrypted submissions (formality/core has no React or UI).
import { compileForm } from "@memoryhole/formality/core";
import { keyId, publicKey } from "./encryption.js";
import { CAPTCHA_ASSETS, CAPTCHA_ENDPOINT, ENABLE_CAPTCHA, ENABLE_ENCRYPTION } from "./settings.js";

const ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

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

// FORMS and DEFAULT_FORM chose among several forms; a deployment still setting them would silently start serving
// the default form instead of the one it meant, so refuse to start.
const checkOldSettings = (env) => {
  const old = ["FORMS", "DEFAULT_FORM"].filter((k) => env[k]);
  if (old.length) {
    throw new Error(`${old.join(" and ")} no longer exist: set FORM_CONFIG_FILE to the form's file in backend/forms/`);
  }
};

export async function loadForm({
  file = process.env.FORM_CONFIG_FILE || "default.js",
  dir = path.join(import.meta.dirname, "..", "forms"),
  env = process.env,
} = {}) {
  checkOldSettings(env);
  const wanted = isAbsolute(file) ? file : join(dir, file);
  let real;
  let mod;
  try {
    real = await realpath(wanted);
    mod = await import(pathToFileURL(real).href);
  } catch (error) {
    throw new Error(`Could not load the form from ${wanted}: ${error.message}`, { cause: error });
  }
  const id = formIdFromPath(real);
  checkConfig(id, mod.default);
  // A day of slack on "now" bounds: the server's date may differ from the date where the person is.
  const compiled = compileForm(mod.default, { dateSlackDays: 1 });
  if (!compiled.pages.length) {
    throw new Error(`Form "${id}": the config needs "pages", "sections" or "fields" (with at least one field)`);
  }
  return { id, config: mod.default, compiled, debugValues: mod.debugValues };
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

// What GET /forms returns. `success` stays on the server: /submit returns it once a submission is accepted.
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
