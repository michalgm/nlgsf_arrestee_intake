import { mkdtempSync, writeFileSync } from "node:fs";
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
  it("parses the FORMS list", async () => {
    const { parseFormList } = await importForms();
    expect(parseFormList(" forms/a.js, forms/b.js ,,")).toEqual(["forms/a.js", "forms/b.js"]);
    expect(parseFormList(undefined)).toEqual(["forms/default.js"]);
  });

  it("derives the id from the file name and rejects unsafe names", async () => {
    const { formIdFromPath } = await importForms();
    expect(formIdFromPath("forms/jail-support.js")).toBe("jail-support");
    expect(() => formIdFromPath("forms/Intake.js")).toThrow(/lowercase/);
    expect(() => formIdFromPath("forms/.hidden.js")).toThrow(/lowercase/);
  });
});

describe("loadForms", () => {
  it("loads registered forms by file name, with debugValues", async () => {
    const { loadForms } = await importForms();
    writeForm(
      dir,
      "a.js",
      `export default ${JSON.stringify(config({ x: {} }))}; export const debugValues = { x: "hi" };`,
    );
    writeForm(dir, "b.js", `export default ${JSON.stringify(config({ y: {} }))};`);
    const forms = await loadForms({ list: ["a.js", "b.js"], baseDir: dir });
    expect([...forms.keys()]).toEqual(["a", "b"]);
    expect(forms.get("a").debugValues).toEqual({ x: "hi" });
  });

  it("loads the real intake form", async () => {
    const { loadForms } = await importForms({ ENABLE_FILE: "true", DATA_PATH: dir }); // formSubmit needs an output
    const forms = await loadForms({ list: ["forms/intake.js"] });
    const intake = forms.get("intake");
    expect(intake.config.pages.length).toBeGreaterThan(0);
    expect(intake.compiled.warnings).toEqual([]);
    // What the browser would send for the debug values passes the server's checks.
    const { checkSubmission } = await import("./formSubmit.js");
    const sent = intake.compiled.visibleData({ ...intake.compiled.defaults, ...intake.debugValues });
    expect(checkSubmission(intake.compiled, sent)).toEqual(sent);
  });

  it("fails loudly on a missing file, a bad export or duplicate ids", async () => {
    const { loadForms } = await importForms();
    await expect(loadForms({ list: ["missing.js"], baseDir: dir })).rejects.toThrow(/Could not load form "missing"/);
    writeForm(dir, "bad.js", `export default { title: "no pages" };`);
    await expect(loadForms({ list: ["bad.js"], baseDir: dir })).rejects.toThrow(
      /needs "pages", "sections" or "fields"/,
    );
    writeForm(dir, "short.js", `export default { fields: { x: {} } };`); // shorthand: no pages or sections
    expect((await loadForms({ list: ["short.js"], baseDir: dir })).get("short").compiled.order).toEqual(["x"]);
    writeForm(dir, "a.js", `export default ${JSON.stringify(config({ x: {} }))};`);
    await expect(loadForms({ list: ["a.js", "sub/../a.js"], baseDir: dir })).rejects.toThrow(/Two forms are named "a"/);
    await expect(loadForms({ list: [], baseDir: dir })).rejects.toThrow(/No forms registered/);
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
