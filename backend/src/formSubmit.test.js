import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compileForm } from "@memoryhole/formality/core";

const TEST_KEY = Buffer.alloc(32, 7).toString("base64");

// name is required; lawyer only shows (and is only allowed) when has_lawyer is checked.
const config = {
  version: 1,
  pages: [
    {
      sections: [
        {
          fields: {
            notice: { display: "alert", text: "Display elements have no value." },
            name: { required: true, maxLength: 20 },
            birth_date: { type: "date", max: "now" },
            has_lawyer: { type: "boolean" },
            lawyer: { showIf: "has_lawyer" },
          },
        },
      ],
    },
  ],
};
const compiled = compileForm(config, { dateSlackDays: 1 });

// formSubmit reads the environment at import: set it, then import a fresh copy. Files go to a temp dir;
// email and captcha are off.
const setup = async (env, formConfig = {}) => {
  vi.resetModules();
  const dataPath = mkdtempSync(join(tmpdir(), "submit-test-"));
  for (const k of [
    "ENABLE_ENCRYPTION",
    "ENABLE_CAPTCHA",
    "CAPTCHA_ENDPOINT",
    "CAPTCHA_SECRET_KEY",
    "PUBLIC_ENCRYPTION_KEY",
    "ENABLE_EMAIL",
  ])
    delete process.env[k];
  Object.assign(process.env, { ENABLE_FILE: "true", DATA_PATH: dataPath, ...env });
  const { createFormSubmit } = await import("./formSubmit.js");
  const handler = createFormSubmit({ id: "intake", config: { ...config, ...formConfig }, compiled });
  const submit = async (body) => {
    const res = { send: vi.fn() };
    const next = vi.fn();
    await handler({ body }, res, next);
    return { res, error: next.mock.calls[0]?.[0] };
  };
  const saved = () => readdirSync(dataPath).map((f) => JSON.parse(readFileSync(join(dataPath, f), "utf-8")));
  return { submit, saved };
};

describe("formSubmit, encryption off", () => {
  it("saves plain data with the form id and version", async () => {
    const { submit, saved } = await setup({ ENABLE_ENCRYPTION: "false" });
    const { res, error } = await submit({ formId: "intake", formVersion: 1, data: { name: "Ann" } });
    expect(error).toBeUndefined();
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ title: expect.any(String) }));
    expect(saved()).toEqual([
      { formId: "intake", formVersion: 1, submittedAt: expect.any(String), data: { name: "Ann" } },
    ]);
  });

  it("returns the form's own success text, else the default", async () => {
    const custom = await (
      await setup({ ENABLE_ENCRYPTION: "false" }, { success: { title: "Got it", message: "Custom message" } })
    ).submit({ formId: "intake", data: { name: "Ann" } });
    expect(custom.res.send).toHaveBeenCalledWith({ title: "Got it", message: "Custom message" });
    const plain = await (
      await setup({ ENABLE_ENCRYPTION: "false" })
    ).submit({ formId: "intake", data: { name: "Ann" } });
    expect(plain.res.send.mock.calls[0][0].title).toEqual(expect.any(String));
  });

  it("rejects a form id that isn't the served form's, and missing data", async () => {
    const { submit, saved } = await setup({ ENABLE_ENCRYPTION: "false" });
    const changed = "This form has changed. Please reload the page and try again.";
    expect((await submit({ formId: "nope", data: { name: "Ann" } })).error).toMatchObject({
      status: 400,
      message: changed,
    });
    expect((await submit({ data: { name: "Ann" } })).error).toMatchObject({ status: 400, message: changed });
    expect((await submit({ formId: "intake" })).error).toMatchObject({ status: 400, message: "Invalid data" });
    expect(saved()).toEqual([]);
  });

  it("checks the data against the form, naming fields but never echoing values", async () => {
    const { submit, saved } = await setup({ ENABLE_ENCRYPTION: "false" });
    const rejects = async (data, message) => {
      const { error } = await submit({ formId: "intake", formVersion: 1, data });
      expect(error).toMatchObject({ status: 400, message });
    };
    await rejects({}, "Invalid fields: name (This field is required)");
    await rejects({ name: "Ann", evil: "x" }, "Unknown fields: evil");
    await rejects({ name: "Ann", notice: "x" }, "Unknown fields: notice"); // a display element, not a field
    await rejects(JSON.parse('{"name":"Ann","__proto__":{"x":1}}'), "Unknown fields: __proto__");
    await rejects({ name: "Ann", lawyer: "Bob" }, "Unexpected fields (hidden or empty): lawyer"); // has_lawyer unchecked
    await rejects({ name: "Ann", birth_date: "" }, "Unexpected fields (hidden or empty): birth_date");
    await rejects({ name: "x".repeat(21) }, "Invalid fields: name (Must be at most 20 characters)");
    await rejects({ name: { $gt: "" } }, "Invalid fields: name (Invalid value)");
    await rejects({ name: "Ann", birth_date: "2999-01-01" }, "Invalid fields: birth_date (Cannot be in the future)");
    const { error } = await submit({ formId: "intake", data: { name: "<script>secret</script>", evil: 1 } });
    expect(error.message).not.toContain("secret");
    expect(saved()).toEqual([]);

    const ok = { name: "Ann", birth_date: "1990-05-01", has_lawyer: true, lawyer: "Bob" };
    expect((await submit({ formId: "intake", formVersion: 1, data: ok })).error).toBeUndefined();
    expect(saved()[0].data).toEqual(ok);
  });

  it("accepts tomorrow for a 'now' bound (the person may be a timezone ahead), not later", async () => {
    const { submit } = await setup({ ENABLE_ENCRYPTION: "false" });
    const inDays = (n) => {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    expect((await submit({ formId: "intake", data: { name: "A", birth_date: inDays(1) } })).error).toBeUndefined();
    expect((await submit({ formId: "intake", data: { name: "A", birth_date: inDays(2) } })).error).toBeDefined();
  });

  it("requires the form version to be an integer or absent", async () => {
    const { submit } = await setup({ ENABLE_ENCRYPTION: "false" });
    for (const formVersion of [{ x: 1 }, "1", 1.5]) {
      const { error } = await submit({ formId: "intake", formVersion, data: { name: "Ann" } });
      expect(error).toMatchObject({ status: 400, message: "Invalid form version" });
    }
    expect((await submit({ formId: "intake", data: { name: "Ann" } })).error).toBeUndefined();
  });
});

describe("formSubmit, encryption on", () => {
  it("saves the envelope plus the form id and version", async () => {
    const { submit, saved } = await setup({ ENABLE_ENCRYPTION: "true", PUBLIC_ENCRYPTION_KEY: TEST_KEY });
    const { keyId } = await import("./encryption.js");
    const cipherText = Buffer.alloc(64, 1).toString("base64");
    const { error } = await submit({ formId: "intake", formVersion: 1, envelope: { version: 1, keyId, cipherText } });
    expect(error).toBeUndefined();
    expect(saved()).toEqual([{ formId: "intake", formVersion: 1, version: 1, keyId, cipherText }]);
  });

  it("rejects plain data when encryption is required", async () => {
    const { submit, saved } = await setup({ ENABLE_ENCRYPTION: "true", PUBLIC_ENCRYPTION_KEY: TEST_KEY });
    const { error } = await submit({ formId: "intake", formVersion: 1, data: { name: "Ann" } });
    expect(error).toBeDefined();
    expect(saved()).toEqual([]);
  });
});

describe("formSubmit, captcha on", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("verifies the token at <endpoint>siteverify with the secret, then saves", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ success: true })));
    vi.stubGlobal("fetch", fetch);
    const { submit, saved } = await setup({
      ENABLE_ENCRYPTION: "false",
      ENABLE_CAPTCHA: "true",
      CAPTCHA_ENDPOINT: "https://cap.example/abc123", // the site URL, without "siteverify"
      CAPTCHA_SECRET_KEY: "shh",
    });
    const { error } = await submit({ formId: "intake", data: { name: "Ann" }, token: "tok" });
    expect(error).toBeUndefined();
    expect(fetch).toHaveBeenCalledWith("https://cap.example/abc123/siteverify", expect.anything());
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ secret: "shh", response: "tok" });
    expect(saved()).toHaveLength(1);
  });

  it("rejects a token Cap doesn't accept, saving nothing", async () => {
    vi.stubGlobal(
      "fetch",
      async () => new Response(JSON.stringify({ success: false, error: "expired" }), { status: 400 }),
    );
    const { submit, saved } = await setup({
      ENABLE_ENCRYPTION: "false",
      ENABLE_CAPTCHA: "true",
      CAPTCHA_ENDPOINT: "https://cap.example/abc123/",
      CAPTCHA_SECRET_KEY: "shh",
    });
    const { error } = await submit({ formId: "intake", data: { name: "Ann" }, token: "old" });
    expect(error).toMatchObject({ status: 400, message: "Captcha validation failed (expired)" });
    expect(saved()).toEqual([]);
  });
});
