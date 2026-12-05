import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// settings.js / encryption.js read the environment when imported: set it, then import fresh modules.
const TEST_KEY = Buffer.alloc(32, 7).toString("base64");
const importForms = async (env = {}) => {
  vi.resetModules();
  for (const k of [
    "ENABLE_ENCRYPTION",
    "ENABLE_CAPTCHA",
    "PUBLIC_ENCRYPTION_KEY",
    "CAPTCHA_ENDPOINT",
    "CAPTCHA_SECRET_KEY",
    "CAPTCHA_ASSETS_URL",
    "ENABLE_DEBUG_VALUES",
  ]) {
    delete process.env[k];
  }
  Object.assign(process.env, env);
  return import("./forms.js");
};

const config = (fields) => ({ version: 2, pages: [{ sections: [{ fields }] }] });
const writeForm = (dir, name, body) => {
  const file = join(dir, name);
  writeFileSync(file, body);
  return file;
};

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "forms-test-"));
});
afterEach(() => vi.unstubAllEnvs());

describe("form ids", () => {
  it("derives the id from the file name and rejects unsafe names", async () => {
    const { formIdFromPath } = await importForms();
    expect(formIdFromPath("forms/jail-support.js")).toBe("jail-support");
    expect(() => formIdFromPath("forms/Intake.js")).toThrow(/lowercase/);
    expect(() => formIdFromPath("forms/.hidden.js")).toThrow(/lowercase/);
  });
});

describe("loadForm", () => {
  it("loads FORM_CONFIG_FILE from the forms directory, with debugValues; the id is the file name", async () => {
    const { loadForm } = await importForms();
    writeForm(
      dir,
      "a.js",
      `export default ${JSON.stringify(config({ x: {} }))}; export const debugValues = { x: "hi" };`,
    );
    const form = await loadForm({ file: "a.js", dir, env: {} });
    expect(form).toMatchObject({ id: "a", debugValues: { x: "hi" } });
    expect(form.compiled.order).toEqual(["x"]);
  });

  it("defaults to default.js", async () => {
    const { loadForm } = await importForms();
    writeForm(dir, "default.js", `export default ${JSON.stringify(config({ y: {} }))};`);
    const original = process.env.FORM_CONFIG_FILE;
    delete process.env.FORM_CONFIG_FILE;
    try {
      expect((await loadForm({ dir, env: {} })).compiled.order).toEqual(["y"]);
    } finally {
      if (original !== undefined) process.env.FORM_CONFIG_FILE = original;
    }
  });

  it("follows a symlink: the id is the real file's name, so re-pointing default.js is recorded", async () => {
    const { loadForm } = await importForms();
    writeForm(dir, "bayrequest.js", `export default ${JSON.stringify(config({ z: {} }))};`);
    symlinkSync("./bayrequest.js", join(dir, "default.js"));
    const form = await loadForm({ file: "default.js", dir, env: {} });
    expect(form.id).toBe("bayrequest");
    expect(form.compiled.order).toEqual(["z"]);
  });

  it("accepts an absolute path, and a path below the forms directory", async () => {
    const { loadForm } = await importForms();
    mkdirSync(join(dir, "sub"));
    const abs = writeForm(dir, "abs.js", `export default ${JSON.stringify(config({ x: {} }))};`);
    writeForm(join(dir, "sub"), "inner.js", `export default ${JSON.stringify(config({ x: {} }))};`);
    expect((await loadForm({ file: abs, dir: "/nowhere", env: {} })).id).toBe("abs");
    expect((await loadForm({ file: "sub/inner.js", dir, env: {} })).id).toBe("inner");
  });

  it("loads the real intake form", async () => {
    const { loadForm } = await importForms({ ENABLE_FILE: "true", DATA_PATH: dir }); // formSubmit needs an output
    const intake = await loadForm({ file: "intake.js", env: {} });
    expect(intake.id).toBe("intake");
    expect(intake.config.pages.length).toBeGreaterThan(0);
    expect(intake.compiled.warnings).toEqual([]);
    // What the browser would send for the debug values passes the server's checks.
    const { checkSubmission } = await import("./formSubmit.js");
    const sent = intake.compiled.visibleData({ ...intake.compiled.defaults, ...intake.debugValues });
    expect(checkSubmission(intake.compiled, sent)).toEqual(sent);
  });

  it("fails loudly on a missing file, a bad export or an unusable name", async () => {
    const { loadForm } = await importForms();
    await expect(loadForm({ file: "missing.js", dir, env: {} })).rejects.toThrow(
      /Could not load the form from .*missing\.js/,
    );
    writeForm(dir, "bad.js", `export default { title: "no pages" };`);
    await expect(loadForm({ file: "bad.js", dir, env: {} })).rejects.toThrow(/needs "pages", "sections" or "fields"/);
    writeForm(dir, "list.js", `export default [];`);
    await expect(loadForm({ file: "list.js", dir, env: {} })).rejects.toThrow(/must be a form config object/);
    writeForm(dir, "Bad Name.js", `export default ${JSON.stringify(config({ x: {} }))};`);
    await expect(loadForm({ file: "Bad Name.js", dir, env: {} })).rejects.toThrow(/lowercase/);
    writeForm(dir, "short.js", `export default { fields: { x: {} } };`); // shorthand: no pages or sections
    expect((await loadForm({ file: "short.js", dir, env: {} })).compiled.order).toEqual(["x"]);
  });

  it("refuses to start with the old FORMS or DEFAULT_FORM set, rather than quietly serving another form", async () => {
    const { loadForm } = await importForms();
    writeForm(dir, "a.js", `export default ${JSON.stringify(config({ x: {} }))};`);
    await expect(loadForm({ file: "a.js", dir, env: { FORMS: "forms/intake.js" } })).rejects.toThrow(
      /FORMS no longer exist.*FORM_CONFIG_FILE/,
    );
    await expect(loadForm({ file: "a.js", dir, env: { FORMS: "x", DEFAULT_FORM: "y" } })).rejects.toThrow(
      /FORMS and DEFAULT_FORM/,
    );
  });
});

describe("formResponse", () => {
  const form = { id: "intake", config: config({ name: {} }), debugValues: { name: "x" } };

  it("serves the config with encryption and captcha settings when both are on", async () => {
    const { formResponse } = await importForms({
      ENABLE_ENCRYPTION: "true",
      PUBLIC_ENCRYPTION_KEY: TEST_KEY,
      ENABLE_CAPTCHA: "true",
      CAPTCHA_ENDPOINT: "https://cap.example/abc123/siteverify",
      CAPTCHA_SECRET_KEY: "secret",
    });
    const res = formResponse(form);
    expect(res).toMatchObject({ id: "intake", version: 2 });
    expect(res.settings.encryption).toEqual({ keyId: expect.stringMatching(/^[0-9a-f]{16}$/), publicKey: TEST_KEY });
    expect(res.settings.captcha).toEqual({ endpoint: "https://cap.example/abc123/" }); // derived from the verify URL
    expect(res).not.toHaveProperty("debugValues");
  });

  it("serves no captcha settings or key when both are off, and debug values on request", async () => {
    const { formResponse } = await importForms({ ENABLE_ENCRYPTION: "false", ENABLE_CAPTCHA: "false" });
    const res = formResponse(form, { includeDebug: true });
    expect(res.settings).toEqual({ encryption: null, captcha: null });
    expect(res.debugValues).toEqual({ name: "x" });
  });

  it("keeps the success text on the server", async () => {
    const { formResponse } = await importForms();
    const withSuccess = { ...form, config: { ...form.config, title: "T", success: { title: "Thanks" } } };
    const res = formResponse(withSuccess);
    expect(res.config).not.toHaveProperty("success");
    expect(res.config.title).toBe("T");
  });

  it("serves self-hosted WASM URLs when CAPTCHA_ASSETS_URL is set", async () => {
    const env = {
      ENABLE_CAPTCHA: "true",
      CAPTCHA_ENDPOINT: "https://cap.example/abc123/siteverify",
      CAPTCHA_SECRET_KEY: "secret",
    };
    const { formResponse } = await importForms({ ...env, CAPTCHA_ASSETS_URL: "https://cap.example/assets" });
    expect(formResponse(form).settings.captcha).toEqual({
      endpoint: "https://cap.example/abc123/",
      wasmUrl: "https://cap.example/assets/cap_wasm_bg.wasm",
      hashwxUrl: "https://cap.example/assets/hashwx.wasm",
    });
    const { formResponse: withoutAssets } = await importForms(env);
    expect(withoutAssets(form).settings.captcha).toEqual({ endpoint: "https://cap.example/abc123/" });
  });
});

describe("debug values", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("are served by default in development only, and ENABLE_DEBUG_VALUES overrides that", async () => {
    const debugOn = async (env, nodeEnv) => {
      vi.stubEnv("NODE_ENV", nodeEnv);
      await importForms(env);
      return (await import("./settings.js")).ENABLE_DEBUG_VALUES;
    };
    expect(await debugOn({}, "development")).toBe(true);
    expect(await debugOn({}, "production")).toBe(false);
    expect(await debugOn({ ENABLE_DEBUG_VALUES: "true" }, "production")).toBe(true);
    expect(await debugOn({ ENABLE_DEBUG_VALUES: "false" }, "development")).toBe(false);
  });
});

describe("startup checks", () => {
  it("requires a key only when encryption is on", async () => {
    await expect(importForms({ ENABLE_ENCRYPTION: "false" })).resolves.toBeDefined();
    await expect(importForms({ ENABLE_ENCRYPTION: "true" })).rejects.toThrow(/PUBLIC_ENCRYPTION_KEY is not set/);
  });

  it("requires a captcha endpoint and secret only when the captcha is on", async () => {
    await expect(importForms({ ENABLE_CAPTCHA: "false" })).resolves.toBeDefined();
    await expect(importForms({ ENABLE_CAPTCHA: "true", CAPTCHA_SECRET_KEY: "s" })).rejects.toThrow(/CAPTCHA_ENDPOINT/);
    await expect(importForms({ ENABLE_CAPTCHA: "true", CAPTCHA_ENDPOINT: "https://cap.example/k/" })).rejects.toThrow(
      /CAPTCHA_SECRET_KEY/,
    );
  });

  it("accepts the captcha endpoint as the site URL or its siteverify URL", async () => {
    for (const CAPTCHA_ENDPOINT of [
      "https://cap.example/abc123",
      "https://cap.example/abc123/",
      "https://cap.example/abc123/siteverify",
    ]) {
      await importForms({ ENABLE_CAPTCHA: "true", CAPTCHA_ENDPOINT, CAPTCHA_SECRET_KEY: "s" });
      const settings = await import("./settings.js");
      expect(settings.CAPTCHA_ENDPOINT).toBe("https://cap.example/abc123/");
      expect(settings.CAPTCHA_VERIFY_URL).toBe("https://cap.example/abc123/siteverify");
    }
  });
});
