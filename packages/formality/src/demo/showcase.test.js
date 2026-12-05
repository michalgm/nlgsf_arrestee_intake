// Keeps the showcase valid: it must compile cleanly in strict mode, and its documented behaviors must hold.
import { describe, expect, it } from "vitest";
import { compileForm } from "../core/index.js";
import { checkConfig } from "../core/checkConfig.js";
import { showcaseConfig } from "./showcaseConfig.js";

const form = compileForm(showcaseConfig, { strict: true });
const valid = {
  ...form.defaults,
  first_name: "Ann",
  last_name: "Lee",
  email: "ann@example.com",
  kind: "arrest",
  court_date_tbd: true,
};

describe("showcase config", () => {
  it("is plain data (survives a JSON round trip)", () => {
    expect(JSON.parse(JSON.stringify(showcaseConfig))).toEqual(showcaseConfig);
  });

  it("matches the config schema", () => {
    expect(checkConfig(showcaseConfig)).toEqual([]);
  });

  it("compiles in strict mode with no warnings", () => {
    expect(form.warnings).toEqual([]);
  });

  it("has a minimal valid submission", () => {
    expect(form.validate(valid)).toEqual({});
  });

  it("hides the Extras page until asked for", () => {
    expect(form.state(valid).hiddenPages).toEqual(new Set([2]));
    expect(form.state({ ...valid, want_extras: true }).hiddenPages).toEqual(new Set());
  });

  it("requires a court date unless TBD, and checks it against the incident date", () => {
    const withCourt = { ...valid, court_date_tbd: false };
    expect(form.validate(withCourt)).toEqual({ court_date: "This field is required" });
    // once a court date is entered, the time becomes required (requiredIf: "court_date")
    expect(form.validate({ ...withCourt, court_date: "2000-01-01", incident_date: "2020-01-01" })).toEqual({
      court_date: "Must be on or after the incident date",
      court_time: "This field is required",
    });
    expect(
      form.validate({ ...withCourt, court_date: "2030-01-01", court_time: "10:00", incident_date: "2020-01-01" }),
    ).toEqual({});
  });

  it("applies the form-level date range check", () => {
    const extras = { ...valid, want_extras: true, available_from: "2999-02-01", available_until: "2999-01-01" };
    expect(form.validate(extras)).toEqual({ available_until: "Must be on or after the start date" });
  });

  it("pins the anonymous checkbox to the second column", () => {
    const name = form.pages[0].sections[1];
    expect(name.columns[1]).toContain("anonymous");
    expect(name.full).toEqual(["bio"]);
  });

  it("has display elements that are neither fields nor submitted", () => {
    expect(Object.keys(form.elements)).toEqual(["welcome", "lawyer_tip", "more_rule"]);
    expect(form.state(valid).hidden).toContain("lawyer_tip");
    expect(form.order).not.toContain("welcome");
  });
});
