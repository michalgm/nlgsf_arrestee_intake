/*
 * Compiles a form config into field definitions plus the runtime logic: which fields are hidden,
 * disabled or required for given values, validation, and the data to submit.
 * No React or UI dependencies, so it also runs on a server (e.g. to validate submissions).
 *
 * Config:
 *   {
 *     version?, title?, intro? (string or paragraphs), success?: { title, message } (returned by the server on submit),
 *     layout?: "wizard" | "single" | { type, labels: { next, back, submit }, breakpoint, spacing, slotProps },
 *     pages: [{ title?, showIf?, hideIf?, sections: [{ title?, description?, columns?, flow?, spacing?,
 *                                                     showIf?, hideIf?, fields: { [name]: field } }] }],
 *     rules?: [...],
 *   }
 *   Layout defaults to "wizard" with more than one page, "single" otherwise. Wizard: one page per step.
 *   Single: all pages stacked, one Submit.
 *
 * Columns: `flow: "column"` (default; same model as memoryhole's fieldsToColumns) fills `columns` columns top
 * to bottom, split evenly by count. Hidden fields count too, so fields don't jump columns when a conditional
 * one appears. `span: "full"` fields go full-width below the columns; `column: n` pins a field.
 * `flow: "row"` fills left to right like a grid; `span: "full"` fields take a whole row where they are.
 * Spacing between fields: `section.spacing`, else `layout.spacing` (theme spacing units, default 3).
 *
 * Field keys:
 *   type            "string" (default) | "number" | "integer" | "boolean" | "date" | "time"
 *   component       override the component the adapter renders ("textarea", or your own). Default comes
 *                   from type/enum/multiline: text, textarea, number, select, checkbox, date, time
 *   label           default: field name in Title Case
 *   description     helper text
 *   default         initial value ("now" allowed for dates)
 *   enum            options: values, or { value, label }
 *   format          "email" or "date"
 *   pattern         regular expression (as a string) the value must match
 *   min, max        dates ("now" allowed) or numbers
 *   minLength, maxLength  text length limits
 *   multiline       render as a textarea
 *   message         error message for format/pattern/min/max/length/enum failures
 *   required        true: required whenever visible
 *   requiredIf      condition: required when true (and visible)
 *   requiredMessage message when a required field is empty
 *   showIf, hideIf  condition: visibility. Hidden fields are never validated and are dropped on submit.
 *   enableIf, disableIf  condition: enabled state. Disabled fields are not validated.
 *   checks          [{ valid: condition, message }]: custom validation, run only when the field has a value
 *   props           passed straight to the rendered component
 *   span            "full": full width (below the columns in column flow; its own row in row flow)
 *   column          pin to this column (1-based; column flow only)
 *
 * Form-level rules:
 *   { requireOneOf: ["email", "phone_number"], message }  at least one must be filled
 *   { check: condition, fields: ["a", "b"], message }      error on `fields` when the condition is false
 *
 * Conditions are JSON Logic (https://jsonlogic.com) evaluated against all form values; a plain string is
 * shorthand for "that field is truthy". Extra operations: filled, empty, today (local "YYYY-MM-DD"; ISO
 * date strings compare correctly with < and >).
 *
 * Value checks are built in (no Ajv): Ajv generates code with new Function(), which a Content Security Policy
 * without 'unsafe-eval' blocks. The config's own shape is checked by checkConfig.js (uses Ajv; tests/servers only).
 */
import { and, combine, isEmpty, isFilled, resolveDate, test, toExpr, varsIn } from "./logic.js";

// Value a date/time component stores when the user typed something that isn't a valid date/time.
export const INVALID = "Invalid Date";

const titleCase = (s) =>
  s
    .split("_")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");

const defaultComponent = (f) => {
  if (f.type === "boolean") return "checkbox";
  if (f.type === "date") return "date";
  if (f.type === "time") return "time";
  if (f.enum) return "select";
  if (f.multiline) return "textarea";
  if (f.type === "number" || f.type === "integer") return "number";
  return "text";
};

const toOption = (o) =>
  o !== null && typeof o === "object" ? { label: String(o.value), ...o } : { value: o, label: String(o) };

const isIsoDate = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

const FORMATS = {
  date: { test: isIsoDate, message: "Invalid date" },
  email: { test: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), message: "Invalid email address" },
};

// "now" as a date bound, resolved when checked (not when compiled: a server or an open tab outlives a day).
// slackDays widens it, for checkers whose clock or timezone may differ from the person filling in the form.
const shiftDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const dateBound = (bound, slackDays) => () =>
  bound === "now" ? shiftDays(resolveDate(bound), slackDays) : resolveDate(bound);

// Builds the check for one field's value; returns (value) => error message, or null when it's fine.
// Only called for filled values (emptiness is the required check's job).
const valueCheck = (f, warn, { dateSlackDays = 0 } = {}) => {
  const isNumber = f.type === "number" || f.type === "integer";
  const isDate = f.type === "date";
  const checks = [];
  const add = (fails, message) => checks.push({ fails, message });

  if (isNumber) add((v) => typeof v !== "number" || !Number.isFinite(v), "Invalid value");
  if (f.type === "integer") add((v) => !Number.isInteger(v), "Must be a whole number");
  if (f.type === "boolean") add((v) => typeof v !== "boolean", "Invalid value");
  if (!isNumber && f.type !== "boolean") add((v) => typeof v !== "string", "Invalid value");

  const format = isDate ? "date" : f.format;
  if (format) {
    if (FORMATS[format]) add((v) => !FORMATS[format].test(v), FORMATS[format].message);
    else warn(`unknown format "${format}" (supported: ${Object.keys(FORMATS).join(", ")})`);
  }
  if (f.pattern) {
    try {
      const re = new RegExp(f.pattern, "u");
      add((v) => !re.test(v), "Invalid format");
    } catch (e) {
      warn(`invalid pattern: ${e.message}`);
    }
  }
  if (f.enum) {
    const allowed = f.enum.map((o) => toOption(o).value);
    add((v) => !allowed.includes(v), "Please choose one of the options");
  }
  if (f.min != null) {
    const min = dateBound(f.min, -dateSlackDays);
    if (isDate) add((v) => v < min(), f.min === "now" ? "Cannot be in the past" : `Must be on or after ${f.min}`);
    else if (isNumber) add((v) => v < f.min, `Must be at least ${f.min}`);
  }
  if (f.max != null) {
    const max = dateBound(f.max, dateSlackDays);
    if (isDate) add((v) => v > max(), f.max === "now" ? "Cannot be in the future" : `Must be on or before ${f.max}`);
    else if (isNumber) add((v) => v > f.max, `Must be at most ${f.max}`);
  }
  if (f.minLength != null) add((v) => v.length < f.minLength, `Must be at least ${f.minLength} characters`);
  if (f.maxLength != null) add((v) => v.length > f.maxLength, `Must be at most ${f.maxLength} characters`);

  return (value) => {
    const failed = checks.find((c) => c.fails(value));
    return failed ? (f.message ?? failed.message) : null;
  };
};

// Split a section's fields into columns (see "Columns" above). Returns { columns: [[names]], full: [names] }.
export const splitColumns = (names, configs, columnCount, warn = () => {}) => {
  const full = names.filter((n) => configs[n].span === "full");
  const rest = names.filter((n) => configs[n].span !== "full");
  const perColumn = Math.ceil(rest.length / columnCount);
  const counts = Array(columnCount).fill(0);
  const columnOf = {};
  rest.forEach((n) => {
    const pinned = configs[n].column;
    if (pinned == null) return;
    if (pinned > columnCount) warn(`${n}: column ${pinned} but the section has ${columnCount}`);
    columnOf[n] = Math.min(pinned, columnCount) - 1;
    counts[columnOf[n]] += 1;
  });
  let col = 0;
  rest.forEach((n) => {
    if (columnOf[n] != null) return;
    while (col < columnCount - 1 && counts[col] >= perColumn) col += 1;
    columnOf[n] = col;
    counts[col] += 1;
  });
  return { columns: Array.from({ length: columnCount }, (_, i) => rest.filter((n) => columnOf[n] === i)), full };
};

const normalizeLayout = (layout, pageCount) => {
  const l = typeof layout === "string" ? { type: layout } : (layout ?? {});
  return {
    type: l.type ?? (pageCount > 1 ? "wizard" : "single"),
    labels: { next: "Next", back: "Back", submit: "Submit", ...l.labels },
    breakpoint: l.breakpoint ?? "sm",
    spacing: l.spacing ?? 3,
    slotProps: l.slotProps ?? {},
  };
};

// Options: strict throws on config warnings; dateSlackDays widens "now" date bounds by that many days (for a
// server checking submissions from people in other timezones).
export function compileForm(config, { strict = false, dateSlackDays = 0 } = {}) {
  const warnings = [];

  const fields = {}; // name -> field definition (for rendering) + compiled logic
  const pages = [];
  const defaults = {};
  const formChecks = [];
  const referenced = []; // [where, expr], checked once all field names are known
  const cond = (where, c) => {
    if (c != null) referenced.push([where, toExpr(c)]);
    return c;
  };

  const layout = normalizeLayout(config.layout, config.pages?.length ?? 0);

  (config.pages ?? []).forEach((page, pageIdx) => {
    const pageWhere = `pages[${pageIdx}]`;
    const pageVisible = combine(cond(pageWhere, page.showIf), cond(pageWhere, page.hideIf));

    const sections = (page.sections ?? []).map((section, sectionIdx) => {
      const where = `${pageWhere}.sections[${sectionIdx}]`;
      const sectionVisible = and(pageVisible, combine(cond(where, section.showIf), cond(where, section.hideIf)));
      const configs = section.fields ?? {};
      const names = Object.keys(configs);

      names.forEach((name) => {
        const f = configs[name];
        if (fields[name]) warnings.push(`${where}: field "${name}" is defined more than once`);

        const def = f.default ?? (f.type === "boolean" ? false : undefined);
        if (def !== undefined) defaults[name] = f.type === "date" ? resolveDate(def) : def;

        (f.checks ?? []).forEach((c) => cond(name, c.valid));
        const requiredExpr =
          f.required === true ? true : f.requiredIf != null ? toExpr(cond(name, f.requiredIf)) : null;

        fields[name] = {
          // for rendering
          name,
          page: pageIdx,
          section: `${pageIdx}.${sectionIdx}`,
          type: f.type ?? "string",
          component: f.component ?? defaultComponent(f),
          label: f.label ?? titleCase(name),
          description: f.description,
          options: f.enum?.map(toOption),
          min: f.min != null && f.type === "date" ? resolveDate(f.min) : f.min,
          max: f.max != null && f.type === "date" ? resolveDate(f.max) : f.max,
          props: f.props ?? {},
          // logic
          visible: and(sectionVisible, combine(cond(name, f.showIf), cond(name, f.hideIf))),
          enabled: combine(cond(name, f.enableIf), cond(name, f.disableIf)),
          required: requiredExpr,
          requiredMessage: f.requiredMessage,
          message: f.message,
          checks: (f.checks ?? []).map((c) => ({ valid: toExpr(c.valid), message: c.message })),
          checkValue: valueCheck(f, (w) => warnings.push(`${name}: ${w}`), { dateSlackDays }),
          config: f,
        };
      });

      const columnCount = section.columns ?? 1;
      const flow = section.flow ?? "column";
      const base = {
        id: `${pageIdx}.${sectionIdx}`,
        title: section.title,
        description: section.description,
        columnCount,
        flow,
        spacing: section.spacing ?? layout.spacing,
        visible: sectionVisible,
      };
      if (flow === "row") {
        names
          .filter((n) => configs[n].column != null)
          .forEach((n) => warnings.push(`${where}: ${n}: "column" has no effect with flow: "row"`));
        // config order is the visual order; `full` lists which fields take a whole row
        return { ...base, columns: null, full: names.filter((n) => configs[n].span === "full"), fields: names };
      }
      const { columns, full } = splitColumns(names, configs, columnCount, (w) => warnings.push(`${where}: ${w}`));
      return { ...base, columns, full, fields: [...columns.flat(), ...full] }; // fields: visual (tab/focus) order
    });

    pages.push({
      index: pageIdx,
      title: page.title ?? `Page ${pageIdx + 1}`,
      sections,
      fields: sections.flatMap((sec) => sec.fields),
      visible: pageVisible,
    });
  });

  (config.rules ?? []).forEach((rule, idx) => {
    const where = `rules[${idx}]`;
    if (rule.requireOneOf) {
      // Each field becomes required when none of the others is filled.
      rule.requireOneOf.forEach((name) => {
        if (!fields[name]) return warnings.push(`${where}: unknown field "${name}"`);
        const others = rule.requireOneOf.filter((o) => o !== name);
        fields[name].required = {
          "!": { or: others.map((o) => ({ filled: { var: o } })) },
        };
        fields[name].requiredMessage ??= rule.message;
      });
    } else if (rule.check != null) {
      (rule.fields ?? []).forEach((n) => fields[n] || warnings.push(`${where}: unknown field "${n}"`));
      formChecks.push({
        valid: toExpr(cond(where, rule.check)),
        fields: rule.fields ?? [],
        message: rule.message,
      });
    }
  });

  referenced.forEach(([where, expr]) =>
    varsIn(expr).forEach((v) => fields[v] || warnings.push(`${where}: condition refers to unknown field "${v}"`)),
  );

  if (warnings.length && strict) throw new Error(`Invalid form config:\n${warnings.join("\n")}`);
  warnings.forEach((w) => console.warn(`[formality] ${w}`));

  const order = pages.flatMap((p) => p.fields);
  const allSections = pages.flatMap((p) => p.sections);

  // Which fields are hidden / disabled / required for these values.
  const state = (values = {}) => {
    const hidden = new Set();
    const disabled = new Set();
    const required = new Set();
    order.forEach((name) => {
      const f = fields[name];
      if (f.visible && !test(f.visible, values)) return hidden.add(name);
      if (f.enabled && !test(f.enabled, values)) disabled.add(name);
      if (f.required === true || (f.required && test(f.required, values))) required.add(name);
    });
    const hiddenPages = new Set(pages.filter((p) => p.visible && !test(p.visible, values)).map((p) => p.index));
    const hiddenSections = new Set(allSections.filter((s) => s.visible && !test(s.visible, values)).map((s) => s.id));
    return { hidden, disabled, required, hiddenPages, hiddenSections };
  };

  // { [field]: message } for every visible, enabled field with a problem.
  const validate = (values = {}) => {
    const { hidden, disabled, required } = state(values);
    const errors = {};
    order.forEach((name) => {
      if (hidden.has(name) || disabled.has(name)) return;
      const f = fields[name];
      const value = values[name];
      if (isEmpty(value) || (f.type === "boolean" && value === false && required.has(name))) {
        if (required.has(name)) errors[name] = f.requiredMessage ?? "This field is required";
        return;
      }
      if (value === INVALID) {
        errors[name] = f.message ?? (f.type === "time" ? "Invalid time" : "Invalid date");
        return;
      }
      const problem = f.checkValue(value);
      if (problem) {
        errors[name] = problem;
        return;
      }
      const failed = f.checks.find((c) => !test(c.valid, values));
      if (failed) errors[name] = failed.message ?? "Invalid value";
    });
    formChecks
      .filter((c) => !test(c.valid, values))
      .forEach((c) =>
        c.fields
          .filter((n) => fields[n] && !hidden.has(n) && !disabled.has(n) && !errors[n])
          .forEach((n) => (errors[n] = c.message ?? "Invalid value")),
      );
    return errors;
  };

  // The values to submit: hidden fields and empty values removed.
  const visibleData = (values = {}) => {
    const { hidden } = state(values);
    return Object.fromEntries(Object.entries(values).filter(([k, v]) => !hidden.has(k) && isFilled(v)));
  };

  return {
    version: config.version,
    title: config.title,
    intro: config.intro == null ? [] : [].concat(config.intro),
    layout,
    fields,
    pages,
    order,
    defaults,
    state,
    validate,
    visibleData,
    warnings,
  };
}
