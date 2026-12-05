// JSON Schema for the form config itself. Used to reject bad configs (typos, wrong shapes) at compile
// time, and meant to be reused by a config editor UI or a backend startup check.

const condition = {
  description: "JSON Logic expression, or a field name as shorthand for 'that field is truthy'",
  anyOf: [{ type: "string", minLength: 1 }, { type: "object" }, { type: "boolean" }],
};

const option = {
  anyOf: [
    { type: ["string", "number", "boolean"] },
    {
      type: "object",
      properties: {
        value: { type: ["string", "number", "boolean"] },
        label: { type: "string" },
      },
      required: ["value"],
      additionalProperties: false,
    },
  ],
};

const field = {
  type: "object",
  additionalProperties: false,
  properties: {
    type: { enum: ["string", "number", "integer", "boolean", "date", "time"] },
    component: {
      type: "string",
      description: "Override the component (e.g. 'textarea', or a custom one)",
    },
    label: { type: "string" },
    description: { type: "string" },
    default: {},
    enum: { type: "array", items: option, minItems: 1 },
    multiple: { type: "boolean", description: "Choose any number of the enum options; the value is a list" },
    format: { enum: ["email", "date"] },
    pattern: { type: "string" },
    min: {
      type: ["string", "number"],
      description: "Minimum date ('now' allowed) or number",
    },
    max: {
      type: ["string", "number"],
      description: "Maximum date ('now' allowed) or number",
    },
    multiline: { type: "boolean" },
    message: {
      type: "string",
      description: "Message when the value fails format/pattern/min/max/length/enum",
    },
    required: { type: "boolean" },
    requiredIf: condition,
    requiredMessage: { type: "string" },
    showIf: condition,
    hideIf: condition,
    enableIf: condition,
    disableIf: condition,
    checks: {
      type: "array",
      items: {
        type: "object",
        properties: { valid: condition, message: { type: "string" } },
        required: ["valid"],
        additionalProperties: false,
      },
    },
    minLength: { type: "integer", minimum: 0 },
    maxLength: { type: "integer", minimum: 0 },
    props: {
      type: "object",
      description: "Passed straight to the rendered component",
    },
    span: { const: "full", description: "Full width, below the section's columns" },
    column: { type: "integer", minimum: 1, description: "Pin to this column (1-based)" },
  },
};

// An entry with `display` is a display element (no value), not a field.
const element = {
  type: "object",
  additionalProperties: false,
  required: ["display"],
  properties: {
    display: {
      type: "string",
      minLength: 1,
      description: "'alert', 'divider', 'paragraph', 'image', or the name of your own component",
    },
    title: { type: "string", description: "Alert heading" },
    text: {
      description: "Alert or paragraph text: a paragraph or a list of paragraphs",
      anyOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
    },
    severity: { enum: ["info", "success", "warning", "error"], description: "Alert colour (default info)" },
    src: { type: "string", description: "Image URL" },
    alt: { type: "string", description: "Image text alternative ('' if purely decorative)" },
    props: { type: "object", description: "Passed straight to the rendered component" },
    span: field.properties.span,
    column: field.properties.column,
    showIf: condition,
    hideIf: condition,
  },
};

const fieldOrElement = { if: { required: ["display"] }, then: element, else: field };

const fieldsMap = { type: "object", additionalProperties: fieldOrElement };

// A section's layout options. A page or the form can hold them too when it uses the `fields` shorthand.
const sectionOptions = {
  columns: { type: "integer", minimum: 1, maximum: 6 },
  flow: { enum: ["column", "row"], description: "Fill columns top to bottom (default) or rows left to right" },
  spacing: { type: "number", minimum: 0, description: "Space between fields (theme spacing units)" },
};

const section = {
  type: "object",
  additionalProperties: false,
  required: ["fields"],
  properties: {
    title: { type: "string" },
    description: { type: "string" },
    ...sectionOptions,
    showIf: condition,
    hideIf: condition,
    fields: fieldsMap,
  },
};

const sections = { type: "array", items: section, minItems: 1 };

// A page has `sections`, or `fields` as shorthand for a single section.
const page = {
  type: "object",
  additionalProperties: false,
  anyOf: [{ required: ["sections"] }, { required: ["fields"] }],
  properties: {
    title: { type: "string" },
    showIf: condition,
    hideIf: condition,
    sections,
    fields: fieldsMap,
    ...sectionOptions,
  },
};

const layout = {
  anyOf: [
    { enum: ["wizard", "single"] },
    {
      type: "object",
      additionalProperties: false,
      properties: {
        type: { enum: ["wizard", "single"] },
        labels: {
          type: "object",
          additionalProperties: false,
          properties: { next: { type: "string" }, back: { type: "string" }, submit: { type: "string" } },
        },
        breakpoint: { enum: ["xs", "sm", "md", "lg", "xl"], description: "Columns collapse below this width" },
        spacing: { type: "number", minimum: 0, description: "Default space between fields (theme spacing units)" },
        slotProps: { type: "object", description: "Props for the layout's parts, keyed by slot name" },
      },
    },
  ],
};

const rule = {
  anyOf: [
    {
      type: "object",
      additionalProperties: false,
      required: ["requireOneOf"],
      properties: {
        requireOneOf: { type: "array", items: { type: "string" }, minItems: 2 },
        message: { type: "string" },
      },
    },
    {
      type: "object",
      additionalProperties: false,
      required: ["check"],
      properties: {
        check: condition,
        fields: { type: "array", items: { type: "string" } },
        message: { type: "string" },
      },
    },
  ],
};

export const configSchema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  type: "object",
  additionalProperties: false,
  // `pages`, or `sections` (one page), or `fields` (one page, one section)
  anyOf: [{ required: ["pages"] }, { required: ["sections"] }, { required: ["fields"] }],
  properties: {
    version: { type: ["string", "number"] },
    title: { type: "string", description: "Shown at the top of the form" },
    intro: {
      description: "Text above the form: a paragraph or a list of paragraphs",
      anyOf: [{ type: "string" }, { type: "array", items: { type: "string" } }],
    },
    success: {
      type: "object",
      additionalProperties: false,
      description: "Shown after a successful submit (returned by the server, not used by the form itself)",
      properties: { title: { type: "string" }, message: { type: "string" } },
    },
    layout,
    pages: { type: "array", items: page, minItems: 1 },
    sections,
    fields: fieldsMap,
    ...sectionOptions,
    rules: { type: "array", items: rule },
  },
};
