// Tests for the real arrestee form config: catches config mistakes and pins down its behavior.
import { describe, expect, it } from "vitest";
import { compileForm } from "@memoryhole/formality/core";
import { checkConfig } from "@memoryhole/formality/core/checkConfig";
import formConfig, { debugValues } from "./intake.js";

const form = compileForm(formConfig, { strict: true });
const complete = { ...form.defaults, ...debugValues };

describe("arrestee form config", () => {
  it("is plain data (survives a JSON round trip, as it will when served from the API)", () => {
    expect(JSON.parse(JSON.stringify({ formConfig, debugValues }))).toEqual({ formConfig, debugValues });
  });

  it("matches the config schema", () => {
    expect(checkConfig(formConfig)).toEqual([]);
  });

  it("compiles without warnings", () => {
    expect(form.warnings).toEqual([]);
  });

  it("only has debug values for real fields", () => {
    expect(Object.keys(debugValues).filter((k) => !form.fields[k])).toEqual([]);
  });

  it("has a title, intro text and success message", () => {
    expect(form.title).toMatch(/Arrestee Form/);
    expect(form.intro.length).toBeGreaterThan(0);
    expect(formConfig.success).toMatchObject({ title: expect.any(String), message: expect.any(String) });
  });

  it("accepts the debug values", () => {
    expect(form.validate(complete)).toEqual({});
  });

  it("requires email or phone", () => {
    const errors = form.validate({ ...complete, email: undefined, phone_number: undefined });
    expect(errors).toEqual({
      email: "Please provide either email or phone number",
      phone_number: "Please provide either email or phone number",
    });
    expect(form.validate({ ...complete, email: undefined })).toEqual({});
  });

  it("hides and stops requiring the court date/time when the court date is TBD", () => {
    const tbd = { ...complete, court_date_tbd: true, court_date: undefined, court_time: undefined };
    expect(form.validate(tbd)).toEqual({});
    const { hidden } = form.state(tbd);
    expect(hidden.has("court_date")).toBe(true);
    expect(hidden.has("court_time")).toBe(true);

    const notTbd = { ...complete, court_date: undefined, court_time: undefined };
    expect(Object.keys(form.validate(notTbd)).sort()).toEqual(["court_date", "court_time"]);
  });

  it("only shows lawyer contact info once a lawyer is named", () => {
    expect(form.state(complete).hidden.has("lawyer_contact_info")).toBe(true);
    expect(form.state({ ...complete, lawyer_name: "Bob" }).hidden.has("lawyer_contact_info")).toBe(false);
  });

  it("rejects arrest dates before 2024", () => {
    expect(form.validate({ ...complete, arrest_date: "2023-12-31" })).toHaveProperty("arrest_date");
  });

  it("drops hidden fields from the submitted data", () => {
    const data = form.visibleData({ ...complete, court_date_tbd: true, lawyer_contact_info: "stale" });
    expect(data).not.toHaveProperty("court_date");
    expect(data).not.toHaveProperty("lawyer_contact_info");
    expect(data).toMatchObject({ legal_first_name: "Fakey", court_date_tbd: true });
  });
});
