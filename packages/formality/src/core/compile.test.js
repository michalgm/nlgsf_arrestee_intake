import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkConfig } from "./checkConfig.js";
import { compileForm, INVALID, splitColumns } from "./compile.js";

// Silence (and capture) config warnings; individual tests assert on them via form.warnings.
beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => {}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const oneStep = (fields, rest = {}) => compileForm({ pages: [{ title: "Only", sections: [{ fields }] }], ...rest });

describe("field definitions", () => {
  it("infers the component from type, enum and multiline", () => {
    const form = oneStep({
      a: {},
      b: { multiline: true },
      c: { type: "number" },
      d: { enum: ["x"] },
      e: { type: "boolean" },
      f: { type: "date" },
      g: { type: "time" },
      h: { component: "captcha" },
    });
    expect(Object.fromEntries(form.order.map((n) => [n, form.fields[n].component]))).toEqual({
      a: "text",
      b: "textarea",
      c: "number",
      d: "select",
      e: "checkbox",
      f: "date",
      g: "time",
      h: "captcha",
    });
  });

  it("title-cases the name when there is no label", () => {
    const form = oneStep({ legal_first_name: {}, zip: { label: "ZIP Code" } });
    expect(form.fields.legal_first_name.label).toBe("Legal First Name");
    expect(form.fields.zip.label).toBe("ZIP Code");
  });

  it("normalizes enum options", () => {
    const form = oneStep({ a: { enum: ["Oakland", { value: 2, label: "Two" }, { value: 3 }] } });
    expect(form.fields.a.options).toEqual([
      { value: "Oakland", label: "Oakland" },
      { value: 2, label: "Two" },
      { value: 3, label: "3" },
    ]);
  });

  it("passes props through", () => {
    const form = oneStep({ a: { props: { placeholder: "hi", minRows: 6 } } });
    expect(form.fields.a.props).toEqual({ placeholder: "hi", minRows: 6 });
  });

  it("records which page and section each field is on, in order", () => {
    const form = compileForm({
      pages: [{ sections: [{ fields: { a: {} } }, { fields: { b: {} } }] }, { sections: [{ fields: { c: {} } }] }],
    });
    expect(form.order).toEqual(["a", "b", "c"]);
    expect(form.fields.b).toMatchObject({ page: 0, section: "0.1" });
    expect(form.fields.c).toMatchObject({ page: 1, section: "1.0" });
    expect(form.pages.map((p) => p.title)).toEqual(["Page 1", "Page 2"]);
    expect(form.pages[0].sections.map((s) => s.id)).toEqual(["0.0", "0.1"]);
  });
});

describe("defaults", () => {
  it("defaults booleans to false and resolves 'now' for dates", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 2, 12, 0));
    const form = oneStep({
      flag: { type: "boolean" },
      day: { type: "date", default: "now" },
      n: { default: 3 },
      t: {},
    });
    expect(form.defaults).toEqual({ flag: false, day: "2026-12-02", n: 3 });
  });
});

describe("required", () => {
  it("reports empty required fields with the default or custom message", () => {
    const form = oneStep({ a: { required: true }, b: { required: true, requiredMessage: "Need b" }, c: {} });
    expect(form.validate({})).toEqual({ a: "This field is required", b: "Need b" });
    expect(form.validate({ a: "x", b: "y" })).toEqual({});
  });

  it("treats an unchecked required checkbox as empty", () => {
    const form = oneStep({ agree: { type: "boolean", required: true } });
    expect(form.validate({ agree: false })).toEqual({ agree: "This field is required" });
    expect(form.validate({ agree: true })).toEqual({});
  });

  it("requiredIf follows its condition", () => {
    const form = oneStep({
      tbd: { type: "boolean" },
      court_date: { type: "date", requiredIf: { "!": { var: "tbd" } } },
    });
    expect(form.validate({ tbd: false })).toHaveProperty("court_date");
    expect(form.validate({ tbd: true })).toEqual({});
    expect([...form.state({ tbd: false }).required]).toEqual(["court_date"]);
    expect([...form.state({ tbd: true }).required]).toEqual([]);
  });
});

describe("requireOneOf", () => {
  const form = oneStep(
    { email: { format: "email" }, phone: {} },
    { rules: [{ requireOneOf: ["email", "phone"], message: "Email or phone" }] },
  );

  it("flags every field when none are filled", () => {
    expect(form.validate({})).toEqual({ email: "Email or phone", phone: "Email or phone" });
  });

  it("clears all of them when any one is filled", () => {
    expect(form.validate({ phone: "555" })).toEqual({});
    expect(form.validate({ email: "a@b.co" })).toEqual({});
  });

  it("still applies the field's own checks", () => {
    expect(form.validate({ email: "nope" })).toEqual({ email: "Invalid email address" });
  });

  it("marks all of them required until one is filled, then only that one", () => {
    expect([...form.state({}).required].sort()).toEqual(["email", "phone"]);
    // phone is now what satisfies the rule, so clearing it would be an error again
    expect([...form.state({ phone: "1" }).required]).toEqual(["phone"]);
    expect([...form.state({ phone: "1", email: "a@b.co" }).required]).toEqual([]);
  });
});

describe("visibility", () => {
  const form = compileForm({
    pages: [
      {
        sections: [
          {
            fields: {
              lawyer_name: {},
              lawyer_contact: { showIf: "lawyer_name", required: true },
              secret: { hideIf: { "==": [{ var: "mode" }, "public"] } },
              mode: {},
            },
          },
          { hideIf: { "==": [{ var: "mode" }, "short"] }, fields: { long_answer: { required: true } } },
        ],
      },
      { showIf: "more", sections: [{ fields: { extra: { required: true } } }] },
      { sections: [{ fields: { more: { type: "boolean" } } }] },
    ],
  });

  it("hides fields whose condition is false and skips validating them", () => {
    expect(form.state({ mode: "short" }).hidden).toEqual(new Set(["lawyer_contact", "long_answer", "extra"]));
    expect(form.validate({ mode: "short" })).toEqual({});
  });

  it("shows and validates them once the condition is true", () => {
    expect(form.state({ lawyer_name: "Bob", mode: "short" }).hidden.has("lawyer_contact")).toBe(false);
    expect(form.validate({ lawyer_name: "Bob", mode: "short" })).toEqual({ lawyer_contact: "This field is required" });
  });

  it("hides a whole section, including its fields", () => {
    // section 1.0 is hidden because its page (shown only with "more") is
    expect(form.state({ mode: "short" }).hiddenSections).toEqual(new Set(["0.1", "1.0"]));
    expect(form.state({ more: true }).hiddenSections).toEqual(new Set());
    expect(form.validate({})).toEqual({ long_answer: "This field is required" });
  });

  it("supports hideIf with JSON Logic", () => {
    expect(form.state({ mode: "public" }).hidden.has("secret")).toBe(true);
    expect(form.state({ mode: "private" }).hidden.has("secret")).toBe(false);
  });

  it("hides a whole page, including its sections' fields", () => {
    expect(form.state({}).hiddenPages).toEqual(new Set([1]));
    expect(form.state({ more: true }).hiddenPages).toEqual(new Set());
    expect(form.validate({ more: true, mode: "short" })).toEqual({ extra: "This field is required" });
  });
});

describe("enabled state", () => {
  const form = oneStep({
    pronouns: {},
    first_name: { required: true, disableIf: "pronouns" },
    other: { enableIf: "pronouns", required: true },
  });

  it("disables fields by condition", () => {
    expect(form.state({ pronouns: "they" }).disabled).toEqual(new Set(["first_name"]));
    expect(form.state({}).disabled).toEqual(new Set(["other"]));
  });

  it("does not validate disabled fields", () => {
    expect(form.validate({ pronouns: "they" })).toEqual({ other: "This field is required" });
    expect(form.validate({})).toEqual({ first_name: "This field is required" });
  });
});

describe("value validation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 2, 12, 0));
  });

  it("checks formats with friendly messages", () => {
    const form = oneStep({ email: { format: "email" }, day: { type: "date" } });
    expect(form.validate({ email: "x", day: "12/01/2026" })).toEqual({
      email: "Invalid email address",
      day: "Invalid date",
    });
  });

  it("checks date limits, including 'now'", () => {
    const form = oneStep({
      born: { type: "date", max: "now" },
      court: { type: "date", min: "now" },
      arrested: { type: "date", min: "2020-01-01" },
    });
    expect(form.validate({ born: "2026-12-03", court: "2026-12-01", arrested: "2019-12-31" })).toEqual({
      born: "Cannot be in the future",
      court: "Cannot be in the past",
      arrested: "Must be on or after 2020-01-01",
    });
    expect(form.validate({ born: "2026-12-02", court: "2026-12-02", arrested: "2020-01-01" })).toEqual({});
  });

  it("checks numbers, patterns and enums", () => {
    const form = oneStep({
      age: { type: "integer", min: 0, max: 130 },
      zip: { pattern: "^\\d{5}$" },
      city: { enum: ["Oakland", "Berkeley"] },
    });
    expect(form.validate({ age: 200, zip: "abc", city: "Narnia" })).toEqual({
      age: "Must be at most 130",
      zip: "Invalid format",
      city: "Please choose one of the options",
    });
    expect(form.validate({ age: 30, zip: "94610", city: "Oakland" })).toEqual({});
  });

  it("uses the field's message when given", () => {
    const form = oneStep({ zip: { pattern: "^\\d{5}$", message: "5 digits please" } });
    expect(form.validate({ zip: "1" })).toEqual({ zip: "5 digits please" });
  });

  it("reports half-typed dates and times stored as INVALID", () => {
    const form = oneStep({ d: { type: "date" }, t: { type: "time" } });
    expect(form.validate({ d: INVALID, t: INVALID })).toEqual({ d: "Invalid date", t: "Invalid time" });
  });

  it("checks text length", () => {
    const form = oneStep({ code: { minLength: 3, maxLength: 5 } });
    expect(form.validate({ code: "ab" })).toEqual({ code: "Must be at least 3 characters" });
    expect(form.validate({ code: "abcdef" })).toEqual({ code: "Must be at most 5 characters" });
    expect(form.validate({ code: "abc" })).toEqual({});
  });

  it("checks types, including whole numbers", () => {
    const form = oneStep({ n: { type: "number" }, i: { type: "integer" }, s: {} });
    expect(form.validate({ n: "5", i: 1.5, s: 3 })).toEqual({
      n: "Invalid value",
      i: "Must be a whole number",
      s: "Invalid value",
    });
  });

  it("rejects impossible dates", () => {
    const form = oneStep({ d: { type: "date" } });
    expect(form.validate({ d: "2025-02-30" })).toEqual({ d: "Invalid date" });
    expect(form.validate({ d: "2024-02-29" })).toEqual({}); // leap year
  });

  it("warns about unknown formats and bad patterns instead of failing", () => {
    const form = oneStep({ url: { format: "uri" }, zip: { pattern: "([" } });
    expect(form.warnings).toEqual([
      'url: unknown format "uri" (supported: date, email)',
      expect.stringMatching(/^zip: invalid pattern/),
    ]);
    expect(form.validate({ url: "anything", zip: "anything" })).toEqual({});
  });

  it("does not check empty optional fields", () => {
    const form = oneStep({ email: { format: "email" }, zip: { pattern: "^\\d{5}$" } });
    expect(form.validate({ email: "", zip: undefined })).toEqual({});
  });
});

describe("checks", () => {
  const form = oneStep({
    arrest_date: {
      type: "date",
      checks: [{ valid: { ">": [{ var: "arrest_date" }, "2024-01-01"] }, message: "Must be after 2024" }],
    },
    court_date: {
      type: "date",
      checks: [{ valid: { ">=": [{ var: "court_date" }, { var: "arrest_date" }] } }],
    },
  });

  it("fails with the check's message", () => {
    expect(form.validate({ arrest_date: "2023-06-01" })).toEqual({ arrest_date: "Must be after 2024" });
  });

  it("can compare against other fields, with a default message", () => {
    expect(form.validate({ arrest_date: "2024-05-01", court_date: "2024-04-01" })).toEqual({
      court_date: "Invalid value",
    });
  });

  it("only runs when the field has a value", () => {
    expect(form.validate({})).toEqual({});
  });
});

describe("form-level check rules", () => {
  const form = oneStep(
    { start: { type: "date" }, end: { type: "date" }, hidden: { showIf: "nope_flag" }, nope_flag: {} },
    {
      rules: [
        {
          check: { "<=": [{ var: "start" }, { var: "end" }] },
          fields: ["end", "hidden"],
          message: "End must be after start",
        },
      ],
    },
  );

  it("puts the message on the listed, visible fields", () => {
    expect(form.validate({ start: "2024-02-01", end: "2024-01-01" })).toEqual({ end: "End must be after start" });
    expect(form.validate({ start: "2024-01-01", end: "2024-02-01" })).toEqual({});
  });
});

describe("visibleData", () => {
  it("drops hidden and empty values", () => {
    const form = oneStep({
      tbd: { type: "boolean" },
      court_date: { showIf: { "!": { var: "tbd" } } },
      name: {},
      city: {},
    });
    expect(form.visibleData({ tbd: true, court_date: "stale", name: "Ann", city: "", unknown: null })).toEqual({
      tbd: true,
      name: "Ann",
    });
  });
});

describe("config problems", () => {
  const broken = {
    pages: [
      { sections: [{ fields: { a: { shwoIf: "b", type: "dat" }, b: { showIf: "typo_field" } } }] },
      { sections: [{ fields: { a: {} } }], bogus: 1 },
    ],
    rules: [{ requireOneOf: ["a", "missing"] }],
  };

  it("checkConfig reports unknown keys and bad values", () => {
    expect(checkConfig(broken)).toEqual(
      expect.arrayContaining([
        '/pages/0/sections/0/fields/a: unknown key "shwoIf"',
        expect.stringMatching(/^\/pages\/0\/sections\/0\/fields\/a\/type: /),
        '/pages/1: unknown key "bogus"',
      ]),
    );
    expect(checkConfig({ pages: [{ sections: [{ fields: { a: {} } }] }] })).toEqual([]);
  });

  it("compileForm warns about unknown fields and duplicates", () => {
    const form = compileForm(broken);
    expect(form.warnings).toEqual(
      expect.arrayContaining([
        'b: condition refers to unknown field "typo_field"',
        'pages[1].sections[0]: field "a" is defined more than once',
        'rules[0]: unknown field "missing"',
      ]),
    );
    expect(console.warn).toHaveBeenCalled();
  });

  it("throws in strict mode", () => {
    expect(() =>
      compileForm({ pages: [{ sections: [{ fields: { a: { showIf: "nope" } } }] }] }, { strict: true }),
    ).toThrow(/unknown field "nope"/);
  });

  it("produces no warnings for a valid config", () => {
    const form = oneStep({ a: { required: true, showIf: "b" }, b: {} }, { rules: [{ requireOneOf: ["a", "b"] }] });
    expect(form.warnings).toEqual([]);
  });
});

describe("splitColumns", () => {
  const cfg = (o) => o;

  it("fills columns top to bottom, split evenly by count (like memoryhole)", () => {
    const names = ["a", "b", "c", "d", "e"];
    const configs = Object.fromEntries(names.map((n) => [n, {}]));
    expect(splitColumns(names, configs, 2)).toEqual({
      columns: [
        ["a", "b", "c"],
        ["d", "e"],
      ],
      full: [],
    });
    expect(splitColumns(names, configs, 1)).toEqual({ columns: [names], full: [] });
  });

  it("puts span: full fields below the columns", () => {
    const configs = cfg({ a: {}, notes: { span: "full" }, b: {} });
    expect(splitColumns(["a", "notes", "b"], configs, 2)).toEqual({ columns: [["a"], ["b"]], full: ["notes"] });
  });

  it("honors pinned columns and fills the rest around them", () => {
    const configs = cfg({ a: {}, b: {}, c: {}, d: { column: 1 } });
    // 4 fields, 2 per column: d is pinned to column 1, so only one more fits there.
    expect(splitColumns(["a", "b", "c", "d"], configs, 2).columns).toEqual([
      ["a", "d"],
      ["b", "c"],
    ]);
  });

  it("clamps out-of-range pins with a warning", () => {
    const warn = vi.fn();
    expect(splitColumns(["a", "b"], cfg({ a: { column: 5 }, b: {} }), 2, warn).columns).toEqual([["b"], ["a"]]);
    expect(warn).toHaveBeenCalledWith("a: column 5 but the section has 2");
  });
});

describe("sections and columns in the compiled form", () => {
  const form = compileForm({
    pages: [
      {
        sections: [
          {
            title: "Arrestee",
            columns: 2,
            fields: { first: {}, last: {}, dob: { type: "date" }, notes: { span: "full" }, nick: { showIf: "x" } },
          },
        ],
      },
    ],
  });
  const section = form.pages[0].sections[0];

  it("counts hidden fields when splitting, so columns don't shift", () => {
    expect(section.columns).toEqual([
      ["first", "last"],
      ["dob", "nick"],
    ]);
    expect(section.full).toEqual(["notes"]);
  });

  it("orders fields column by column (the order used for tabbing and focusing errors)", () => {
    expect(section.fields).toEqual(["first", "last", "dob", "nick", "notes"]);
    expect(form.order).toEqual(section.fields);
  });

  it("defaults to one column", () => {
    const f = oneStep({ a: {}, b: {} });
    expect(f.pages[0].sections[0]).toMatchObject({ columnCount: 1, columns: [["a", "b"]], full: [] });
  });
});

describe("layout", () => {
  const pages = (n) => Array.from({ length: n }, (_, i) => ({ sections: [{ fields: { [`f${i}`]: {} } }] }));

  it("defaults to a wizard for several pages and a single page otherwise", () => {
    expect(compileForm({ pages: pages(2) }).layout.type).toBe("wizard");
    expect(compileForm({ pages: pages(1) }).layout.type).toBe("single");
  });

  it("accepts the string shorthand and fills in defaults", () => {
    expect(compileForm({ layout: "single", pages: pages(3) }).layout).toEqual({
      type: "single",
      labels: { next: "Next", back: "Back", submit: "Submit" },
      breakpoint: "sm",
      spacing: 3,
      slotProps: {},
    });
  });

  it("merges custom labels and keeps slotProps", () => {
    const { layout } = compileForm({
      layout: { type: "wizard", labels: { submit: "Send" }, breakpoint: "md", slotProps: { stepper: { x: 1 } } },
      pages: pages(2),
    });
    expect(layout.labels).toEqual({ next: "Next", back: "Back", submit: "Send" });
    expect(layout.breakpoint).toBe("md");
    expect(layout.slotProps).toEqual({ stepper: { x: 1 } });
  });

  it("rejects unknown layout types", () => {
    expect(checkConfig({ layout: "tabs", pages: pages(1) })).not.toEqual([]);
  });
});

describe("row flow and spacing", () => {
  const form = compileForm({
    layout: { spacing: 3 },
    pages: [
      {
        sections: [
          { flow: "row", columns: 3, spacing: 1, fields: { a: {}, notes: { span: "full" }, b: {}, c: { column: 2 } } },
          { columns: 2, fields: { x: {}, y: {} } },
        ],
      },
    ],
  });
  const [row, col] = form.pages[0].sections;

  it("keeps config order and marks full-width fields in row flow", () => {
    expect(row).toMatchObject({ flow: "row", columns: null, full: ["notes"], fields: ["a", "notes", "b", "c"] });
  });

  it("warns that column pins do nothing in row flow", () => {
    expect(form.warnings).toEqual(['pages[0].sections[0]: c: "column" has no effect with flow: "row"']);
  });

  it("uses the section's spacing, else the layout's", () => {
    expect(row.spacing).toBe(1);
    expect(col.spacing).toBe(3);
    expect(col.flow).toBe("column");
  });
});

describe('"now" date bounds', () => {
  afterEach(() => vi.useRealTimers());
  const page = (fields) => ({ pages: [{ sections: [{ fields }] }] });

  it("are resolved when checked, not when compiled (servers and open tabs outlive a day)", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 0, 10, 12));
    const form = compileForm(page({ d: { type: "date", max: "now" } }));
    expect(form.validate({ d: "2026-01-11" })).toEqual({ d: "Cannot be in the future" });
    vi.setSystemTime(new Date(2026, 0, 11, 12));
    expect(form.validate({ d: "2026-01-11" })).toEqual({});
  });

  it("widen by dateSlackDays in both directions", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 0, 10, 12));
    const form = compileForm(page({ past: { type: "date", max: "now" }, future: { type: "date", min: "now" } }), {
      dateSlackDays: 1,
    });
    expect(form.validate({ past: "2026-01-11", future: "2026-01-09" })).toEqual({});
    expect(form.validate({ past: "2026-01-12", future: "2026-01-08" })).toEqual({
      past: "Cannot be in the future",
      future: "Cannot be in the past",
    });
  });
});

describe("display elements", () => {
  const config = {
    pages: [
      {
        sections: [
          {
            columns: 2,
            fields: {
              note: { display: "alert", title: "Heads up", text: "Only lawyers see this.", severity: "warning" },
              name: { required: true },
              rule: { display: "divider", span: "full" },
              has_lawyer: { type: "boolean" },
              lawyer_tip: { display: "paragraph", text: ["One.", "Two."], showIf: "has_lawyer" },
            },
          },
        ],
      },
    ],
  };
  const form = compileForm(config);
  const [section] = form.pages[0].sections;

  it("keeps elements out of fields, validation and submitted data", () => {
    expect(Object.keys(form.fields)).toEqual(["name", "has_lawyer"]);
    expect(Object.keys(form.elements)).toEqual(["note", "rule", "lawyer_tip"]);
    expect(form.order).toEqual(["name", "has_lawyer"]);
    expect(form.validate({})).toEqual({ name: "This field is required" });
  });

  it("normalizes element definitions", () => {
    expect(form.elements.note).toMatchObject({
      display: "alert",
      title: "Heads up",
      text: ["Only lawyers see this."],
      severity: "warning",
      props: {},
    });
    expect(form.elements.rule).toMatchObject({ text: [], severity: "info" });
  });

  it("lays elements out with the fields, but keeps them out of the focus order", () => {
    expect(section.columns).toEqual([
      ["note", "name"],
      ["has_lawyer", "lawyer_tip"],
    ]);
    expect(section.full).toEqual(["rule"]);
    expect(section.items).toEqual(["note", "name", "has_lawyer", "lawyer_tip", "rule"]);
    expect(section.fields).toEqual(["name", "has_lawyer"]);
    expect(form.pages[0].fields).toEqual(["name", "has_lawyer"]);
  });

  it("hides elements by condition", () => {
    expect(form.state({}).hidden).toEqual(new Set(["lawyer_tip"]));
    expect(form.state({ has_lawyer: true }).hidden).toEqual(new Set());
  });

  it("matches the config schema, and rejects field keys on an element", () => {
    expect(checkConfig(config)).toEqual([]);
    const bad = { pages: [{ sections: [{ fields: { x: { display: "alert", required: true } } }] }] };
    expect(checkConfig(bad)).toContain('/pages/0/sections/0/fields/x: unknown key "required"');
  });

  it("warns about conditions that refer to elements, and images without alt text", () => {
    const f = oneStep({
      pic: { display: "image", src: "/a.png" },
      a: { showIf: "pic" },
    });
    expect(f.warnings).toEqual([
      'pic: image has no "alt" text (use alt: "" if it\'s purely decorative)',
      'a: condition refers to unknown field "pic"',
    ]);
  });
});

describe("multiple choice", () => {
  const f = oneStep({ needs: { enum: ["a", "b", "c"], multiple: true, required: true }, note: {} });

  it("defaults to an empty list, and an empty list counts as empty", () => {
    expect(f.defaults.needs).toEqual([]);
    expect(f.validate({ needs: [] })).toEqual({ needs: "This field is required" });
    expect(f.visibleData({ needs: [], note: "x" })).toEqual({ note: "x" });
  });

  it("checks every item against the options, and that the value is a list", () => {
    expect(f.validate({ needs: ["a", "c"] })).toEqual({});
    expect(f.validate({ needs: ["a", "z"] })).toEqual({ needs: "Please choose one of the options" });
    expect(f.validate({ needs: "a" })).toEqual({ needs: "Invalid value" });
    expect(f.validate({ needs: [1] })).toEqual({ needs: "Invalid value" });
  });

  it("warns about multiple without an enum, and about props.multiple", () => {
    expect(oneStep({ x: { multiple: true } }).warnings).toEqual(['x: "multiple" needs an "enum" to choose from']);
    expect(oneStep({ x: { enum: ["a"], props: { multiple: true } } }).warnings).toEqual([
      `x: props.multiple has no effect: use the field's own "multiple: true"`,
    ]);
  });
});

describe("layout shorthand", () => {
  const fields = { a: {}, b: { required: true } };
  const longhand = compileForm({ pages: [{ sections: [{ fields }] }] });

  it("`fields` alone is one page with one section", () => {
    const f = compileForm({ fields });
    expect(f.pages).toHaveLength(1);
    expect(f.pages[0].sections).toHaveLength(1);
    expect(f.order).toEqual(["a", "b"]);
    expect(f.layout.type).toBe("single");
    expect(f.validate({})).toEqual(longhand.validate({}));
  });

  it("`sections` alone is one page", () => {
    const f = compileForm({ sections: [{ title: "One", fields }, { fields: { c: {} } }] });
    expect(f.pages).toHaveLength(1);
    expect(f.pages[0].sections.map((s) => s.title)).toEqual(["One", undefined]);
    expect(f.order).toEqual(["a", "b", "c"]);
  });

  it("a page can have `fields` instead of sections, mixing with longhand pages", () => {
    const f = compileForm({
      pages: [
        { title: "Quick", fields },
        { title: "Longer", sections: [{ title: "S", fields: { c: {} } }] },
      ],
    });
    expect(f.pages.map((p) => p.title)).toEqual(["Quick", "Longer"]);
    expect(f.pages[0].sections).toHaveLength(1);
    expect(f.layout.type).toBe("wizard");
  });

  it("the implied section takes columns, flow and spacing; the page keeps its title and conditions", () => {
    const f = compileForm({ columns: 2, spacing: 1, fields: { a: {}, b: {} } });
    expect(f.pages[0].sections[0]).toMatchObject({ columnCount: 2, spacing: 1, columns: [["a"], ["b"]] });
    const p = compileForm({ pages: [{ title: "P", showIf: "x", flow: "row", columns: 2, fields: { a: {}, x: {} } }] });
    expect(p.pages[0]).toMatchObject({ title: "P" });
    expect(p.pages[0].sections[0]).toMatchObject({ flow: "row", columnCount: 2 });
    expect(p.state({}).hiddenPages).toEqual(new Set([0]));
  });

  it("matches the config schema, and rejects a config with none of pages, sections or fields", () => {
    expect(checkConfig({ fields })).toEqual([]);
    expect(checkConfig({ sections: [{ fields }] })).toEqual([]);
    expect(checkConfig({ pages: [{ fields }] })).toEqual([]);
    expect(checkConfig({ title: "Nothing" })).not.toEqual([]);
    expect(checkConfig({ pages: [{ title: "Empty page" }] })).not.toEqual([]);
  });

  it("warns when a level has more than one of pages, sections and fields", () => {
    expect(compileForm({ fields, sections: [{ fields }] }).warnings).toEqual([
      'config: has "sections" and "fields"; use one',
    ]);
    expect(compileForm({ pages: [{ fields, sections: [{ fields: { c: {} } }] }] }).warnings).toEqual([
      'pages[0]: has "sections" and "fields"; use one',
    ]);
  });
});
