# @memoryhole/formality

Forms from plain-data configs. A config describes pages, sections, and fields. Conditions and validation rules are defined using [JSON Logic](https://jsonlogic.com). The form is rendered using react-hook-form and MUI.

Configs are plain data (no functions), so they can be stored as JSON, served by an API, or edited by a tool. The same compiled rules run in the browser and on a server.

```js
import { compileForm } from "@memoryhole/formality/core";

const form = compileForm({
  pages: [
    {
      sections: [
        {
          fields: {
            name: { required: true },
            has_lawyer: { type: "boolean", label: "I have a lawyer" },
            lawyer_name: { showIf: "has_lawyer", required: true },
          },
        },
      ],
    },
  ],
});

form.validate({ has_lawyer: true }); // { name: "This field is required", lawyer_name: "This field is required" }
form.visibleData({ name: "Ana", has_lawyer: false, lawyer_name: "Bo" }); // { name: "Ana", has_lawyer: false }
```

## Contents

- [Packages](#packages)
- [Rendering a form](#rendering-a-form)
- [Config reference](#config-reference): [form](#form), [layout](#layout), [pages](#pages), [sections](#sections),
  [fields](#fields), [display elements](#display-elements), [rules](#form-level-rules), [markdown](#markdown)
- [Conditions](#conditions)
- [Validation](#validation)
- [Layout: columns and spacing](#columns-and-spacing)
- [The compiled form](#the-compiled-form)
- [React API](#react-api)
- [MUI adapter](#mui-adapter)
- [Using it on a server](#using-it-on-a-server)
- [Checking configs](#checking-configs)
- [Showcase](#showcase)

## Packages

Plain source, no build step. Each entry point only needs the dependencies its layer uses:

| Import                                   | What                                                               | Needs                                                              |
| ---------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `@memoryhole/formality/core`             | `compileForm`, validation, conditions. No React; runs in Node.     | `json-logic-js`                                                    |
| `@memoryhole/formality/core/checkConfig` | Checks a config's shape against the JSON Schema. Not for browsers. | `ajv`                                                              |
| `@memoryhole/formality/react`            | `<Formality>`, `<Field>`, `useSubmit`, `useWizard`: headless.      | `react` 19, `react-hook-form`                                      |
| `@memoryhole/formality/mui`              | Field components, layouts (`<FormLayout>`, ...), `<Markdown>`.     | `@mui/material`, `@mui/x-date-pickers`, `dayjs`, `markdown-to-jsx` |
| `@memoryhole/formality/demo`             | `showcaseConfig` (uses every feature) and `<Showcase>`.            | all of the above                                                   |

The UI packages are optional peer dependencies: a server that only validates needs none of them.

## Rendering a form

```jsx
import { LocalizationProvider } from "@mui/x-date-pickers";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { compileForm } from "@memoryhole/formality/core";
import { FormLayout, createMuiFields } from "@memoryhole/formality/mui";
import { Formality } from "@memoryhole/formality/react";

const form = compileForm(config); // compile once, not on every render
const components = createMuiFields();

export function MyForm() {
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Formality form={form} components={components} onSubmit={async (data) => save(data)}>
        <FormLayout />
      </Formality>
    </LocalizationProvider>
  );
}
```

`onSubmit` gets only the **visible, non-empty** values, and only after everything validates. While an async `onSubmit`
runs, the Submit button shows a spinner and further clicks are ignored. Handle errors inside `onSubmit` (e.g. show a
message): the layouts don't catch them. Either way the button resets afterwards, so the user can try again.

The date and time pickers need a `LocalizationProvider` with the dayjs adapter somewhere above the form.

## Config reference

### Form

```js
{
  version: 1,                       // optional; your own bookkeeping (e.g. recorded with each submission)
  title: "Arrestee Form",           // optional; for your page header
  intro: ["Paragraph one.", "..."], // optional; a string or a list of paragraphs
  success: { title, message },      // optional; not used by formality (e.g. returned by a server after submit)
  layout: "wizard",                 // optional; see Layout
  pages: [ ... ],                   // required: pages, or sections, or fields (see Simple forms)
  rules: [ ... ],                   // optional; form-level rules
}
```

`title`, `intro` and `success` are carried for the app's use; the MUI layouts don't render them.

### Simple forms

You don't need pages and sections to make a simple form. `fields` can stand in for `sections` (one section), and
`sections` for `pages` (one page), at the form level or on any page:

```js
// A whole form
{ fields: { name: { required: true }, email: { format: "email" } } }

// A form with several sections but no pages
{ sections: [{ title: "You", fields: { ... } }, { title: "Event", fields: { ... } }] }

// A wizard where one step is just a list of fields
{ pages: [{ title: "Basics", fields: { ... } }, { title: "Details", sections: [ ... ] }] }
```

The implied section takes `columns`, `flow` and `spacing` from the level that has the shorthand
(`{ columns: 2, fields: { ... } }`); a page's own `title`, `showIf` and `hideIf` stay the page's. If you need a section
title or a section-level `showIf`, use `sections`. A level that has more than one of `pages`, `sections` and `fields`
warns, and the first one wins. The compiled form always has `pages` and `sections`.

### Layout

A string, `"wizard"` or `"single"`, or an object:

| Key          | Default                                            | Meaning                                                           |
| ------------ | -------------------------------------------------- | ----------------------------------------------------------------- |
| `type`       | `"wizard"` with 2+ pages, else `"single"`          | Wizard: one page per step. Single: all pages stacked, one Submit. |
| `labels`     | `{ next: "Next", back: "Back", submit: "Submit" }` | Button text; give only the ones you change.                       |
| `breakpoint` | `"sm"`                                             | Below this width, multi-column sections collapse to one column.   |
| `spacing`    | `3`                                                | Space between fields, in MUI theme spacing units.                 |
| `slotProps`  | `{}`                                               | Props for the layout's parts (see [MUI adapter](#mui-adapter)).   |

A form with one page is `"single"` unless you ask for `"wizard"`.

### Pages

```js
{ title: "About you", showIf, hideIf, sections: [ ... ] }
```

`title` defaults to "Page 1", "Page 2", ... and appears as the wizard step label (or a heading in single layout). A
hidden page disappears from the wizard, and all its fields count as hidden.

### Sections

```js
{
  title: "Contact",
  description: "At least one of email or phone.",
  columns: 2,          // 1–6, default 1
  flow: "column",      // or "row"; see Columns and spacing
  spacing: 2,          // overrides layout.spacing
  showIf, hideIf,
  fields: { name: { ... }, ... },
}
```

A hidden section hides every field in it. Fields are an object keyed by field name; the key order is the display order.
`fields` can also hold [display elements](#display-elements) (info panels, dividers, ...) in among the fields.

### Fields

The key is the field's name: it's the key in the submitted data and in conditions. Names must be unique across the
whole form, not just the section.

Every field key is optional; `{}` is a required-less text field labelled from its name.

**What it is**

| Key         | Meaning                                                                                                                                                                                                                                       |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`      | `"string"` (default), `"number"`, `"integer"`, `"boolean"`, `"date"`, `"time"`. Decides the stored value.                                                                                                                                     |
| `enum`      | Options: a list of values (`["a", "b"]`) or of `{ value, label }`. Renders a select.                                                                                                                                                          |
| `multiple`  | With `enum`: choose any number of the options. The value is a list (default `[]`); empty counts as empty, and each item must be one of the options. Drawn as a multi-select; use `component: "checkboxes"` for a group of checkboxes instead. |
| `multiline` | Render a string as a textarea.                                                                                                                                                                                                                |
| `component` | Render with this component instead (a key in the `components` map, e.g. `"textarea"` or your own).                                                                                                                                            |
| `default`   | Initial value. Dates accept `"now"` (today, local time). Booleans default to `false`.                                                                                                                                                         |

The component is picked from these, first match: `boolean` → `checkbox`, `date` → `date`, `time` → `time`, `enum` →
`select`, `multiline` → `textarea`, `number`/`integer` → `number`, else `text`.

`component: "checkboxes"` is for a `multiple` enum: a labelled group of checkboxes, one per option, in option order
(`props` go on the group, e.g. `props: { row: true }` for a row). Without `multiple: true` it has no list to fill.

```js
best_times: { enum: ["Mornings", "Afternoons", "Evenings"], multiple: true, component: "checkboxes", props: { row: true } },
```

**How it looks**

| Key           | Meaning                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `label`       | Default: the name in Title Case (`phone_number` → "Phone Number"). Inline [markdown](#markdown) for checkboxes; plain text otherwise. |
| `description` | Helper text under the field (replaced by the error message while there is one). Inline [markdown](#markdown).                         |
| `props`       | Passed straight to the rendered component, so any MUI prop can be set from the config.                                                |
| `span`        | `"full"`: full width. See [Columns and spacing](#columns-and-spacing).                                                                |
| `column`      | Pin to this column (1-based; column flow only).                                                                                       |

**When it applies**

| Key                      | Meaning                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `showIf` / `hideIf`      | [Condition](#conditions). Hidden fields aren't rendered, validated, or submitted.                          |
| `enableIf` / `disableIf` | Condition. Disabled fields are rendered greyed out and not validated (but their value is still submitted). |
| `required`               | `true`: required whenever visible and enabled.                                                             |
| `requiredIf`             | Condition: required when it's true (and visible and enabled).                                              |

**What's valid**

| Key                      | Meaning                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| `format`                 | `"email"` or `"date"` (YYYY-MM-DD; implied by `type: "date"`).                                    |
| `pattern`                | A regular expression, as a string, that the whole value must match. Use `^...$` to anchor it.     |
| `min`, `max`             | Numbers, or dates as `"YYYY-MM-DD"` or `"now"`. Ignored for other types (including time).         |
| `minLength`, `maxLength` | Text length limits.                                                                               |
| `checks`                 | `[{ valid: condition, message }]`: custom checks, run in order; the first false one is the error. |
| `message`                | Replaces the built-in message for type/format/pattern/enum/min/max/length failures.               |
| `requiredMessage`        | Replaces "This field is required".                                                                |

### Display elements

An entry in `fields` with a `display` key is a display element, not a field: it has no value, and is never validated
or submitted. It sits in the layout like a field (columns, `span`, `column`), and can be shown or hidden by condition.

```js
fields: {
  privacy_note: {
    display: "alert",
    severity: "warning",
    title: "Who sees this",
    text: ["Only our legal team can read your answers.", "They are encrypted before they leave your device."],
  },
  name: { required: true },
  section_break: { display: "divider" },
  lawyer_tip: { display: "paragraph", text: "Include their **phone number** if you know it.", showIf: "has_lawyer" },
  map: { display: "image", src: "/images/court-map.png", alt: "Map of the courthouse entrances", span: "full" },
}
```

| `display`   | Renders                                                                                             | Keys                        |
| ----------- | --------------------------------------------------------------------------------------------------- | --------------------------- |
| `alert`     | An info panel (MUI Alert).                                                                          | `title`, `text`, `severity` |
| `paragraph` | Text (MUI Typography, `body1`).                                                                     | `text`                      |
| `divider`   | A horizontal rule (MUI Divider).                                                                    |                             |
| `image`     | An image, scaled down to fit its column.                                                            | `src`, `alt`                |
| your own    | The component registered under that name (see [Custom display elements](#custom-display-elements)). | anything, via `props`       |

Common keys:

| Key                | Meaning                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `text`             | [Markdown](#markdown): a string, or a list of strings (joined as separate paragraphs). `title` is inline markdown.    |
| `severity`         | Alert colour: `"info"` (default), `"success"`, `"warning"`, `"error"`.                                                |
| `src`, `alt`       | Image URL and its text alternative. Compiling warns if `alt` is missing; use `alt: ""` for decoration.                |
| `props`            | Passed straight to the MUI component, e.g. `{ variant: "h6" }` on a paragraph, `{ variant: "outlined" }` on an alert. |
| `showIf`, `hideIf` | [Conditions](#conditions), as for fields.                                                                             |
| `span`, `column`   | As for fields.                                                                                                        |

Element names share the namespace with field names (they must be unique), but conditions and rules can't refer to
them: they have no value. A server using the compiled form rejects an element's name in submitted data like any
unknown key, since elements aren't in `form.fields`.

Images are loaded by the browser from `src`, so a Content Security Policy must allow that origin in `img-src` (the
default `'self'` covers images served by your own app).

### Markdown

These are rendered as markdown by the MUI adapter:

| Where                                                | Markdown                                                              |
| ---------------------------------------------------- | --------------------------------------------------------------------- |
| Display element `text`, section `description`        | Block: paragraphs, lists, headings, **bold**, _italic_, links, `code` |
| Field `description`, checkbox `label`, alert `title` | Inline only: bold, italic, links, code (no paragraphs or lists)       |

Other labels (text inputs, selects, date pickers), page and section titles and option labels are plain text. A label
like "Name" floats inside the input and is the input's accessible name, so links or formatting there would be
unusable or confusing. Checkbox labels are the exception, since "I agree to the [privacy policy](…)" is common.

```js
consent: {
  type: "boolean",
  required: true,
  label: "I agree to the [privacy policy](https://example.org/privacy)",
  description: "We **never** share your answers.",
},
```

- **Links open in a new tab**, so following one doesn't throw away a half-filled form.
- **Raw HTML isn't parsed**: `<b>` shows as text. `javascript:` and similar URLs are dropped. Config text can't
  inject markup or script.
- Headings are scaled down to sizes that fit a form (`#` and `##` render as `h6`).
- `<Markdown>` (and `<Markdown inline>`) is exported from `@memoryhole/formality/mui` for your own text, such as the
  form's `intro` or `success` message.

### Form-level rules

```js
rules: [
  // At least one of these must be filled. Each listed field is required while all the others are empty
  // (this replaces the fields' own required/requiredIf).
  { requireOneOf: ["email", "phone"], message: "Email or phone, please" },

  // A condition over the whole form; when false, the message is shown on each listed field.
  { check: { "<=": [{ var: "from" }, { var: "until" }] }, fields: ["until"], message: "Must be after the start" },
];
```

A `check` rule runs on every validation, even when its fields are empty, so guard for empty values yourself (see the
availability rule in `src/demo/showcaseConfig.js`). Its error goes only on listed fields that are visible, enabled and
don't already have an error.

## Conditions

`showIf`, `hideIf`, `enableIf`, `disableIf`, `requiredIf`, `checks[].valid` and `rules[].check` are conditions:
[JSON Logic](https://jsonlogic.com) expressions evaluated against **all** the form's current values.

```js
showIf: "has_lawyer"                                          // shorthand: that field is truthy
showIf: { "==": [{ var: "pronouns" }, "other"] }
hideIf: { in: [{ var: "status" }, ["released", "unknown"]] }
requiredIf: { and: [{ var: "has_court_date" }, { "!": { var: "court_date_tbd" } }] }
valid: { ">=": [{ var: "court_date" }, { var: "incident_date" }] }   // ISO dates compare correctly as strings
```

A plain string is shorthand for `{ "!!": { var: "<name>" } }`. `true`/`false` work too.

Extra operations, on top of JSON Logic's own:

| Operation                  | True when / returns                                |
| -------------------------- | -------------------------------------------------- |
| `{ filled: { var: "x" } }` | `x` is not empty (`undefined`, `null`, `""`, `[]`) |
| `{ empty: { var: "x" } }`  | `x` is empty                                       |
| `{ today: [] }`            | Today's local date, `"YYYY-MM-DD"`                 |

Visibility nests: a field is visible only if its page, section and own condition all allow it. Conditions can read
hidden fields' values, but hidden fields are never submitted, so don't rely on that for anything the server sees.

Compiling warns about conditions that refer to unknown field names (usually typos).

## Validation

For each **visible, enabled** field, in order:

1. **Empty** (`undefined`, `null`, `""`, `[]`, or an unchecked required checkbox): an error only if it's required. An
   empty optional field passes, and nothing below runs.
2. **Type**: numbers must be finite numbers, integers whole, booleans booleans, everything else strings. Dates must be
   real `YYYY-MM-DD` dates; a half-typed date or time is "Invalid date" / "Invalid time".
3. **Value checks**: `format`, `pattern`, `enum`, `min`/`max`, `minLength`/`maxLength`. The first failure is the error.
4. **`checks`**: the first condition that's false gives the error.

Then form-level `check` rules add errors to their listed fields.

`"now"` in `min`/`max` is resolved each time a value is checked, not when the form is compiled, so a page left open
overnight (or a long-running server) stays correct.

**In the browser**, errors appear per page: nothing is shown until the user tries to leave a page (Next) or submit.
From then on, that page's errors update as the user types, including cross-field ones (fixing `phone` clears the
`requireOneOf` error on `email`). On submit, the wizard jumps to the first page with errors; the single layout shows
all of them. The first bad field is scrolled to and focused.

There's deliberately no Ajv or other `eval`-based validator in the browser code, so it runs under a Content Security
Policy without `'unsafe-eval'`.

## Columns and spacing

**`flow: "column"`** (default) fills the section's `columns` top to bottom, split evenly by count. Hidden fields still
count, so fields don't jump between columns when a conditional one appears. `column: n` pins a field to a column (the
others fill around it). `span: "full"` fields go full-width **below** the columns.

```
columns: 2, fields a b c d e (e span: "full")

  a   c
  b   d
  e  e e
```

**`flow: "row"`** fills left to right like a grid, in config order. A `span: "full"` field takes a whole row **where
it is**. `column` has no effect (compiling warns).

```
flow: "row", columns: 3, fields street (span: "full") city state zip

  street street street
  city   state  zip
```

Below `layout.breakpoint`, every section is one column. Space between fields is `section.spacing`, else
`layout.spacing` (default 3). Fields have no margins of their own.

## The compiled form

`compileForm(config, options)` returns:

| Property                    | What                                                                                                                                                                         |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fields`                    | `{ [name]: field }`: label, description, options, min, max, props, component, page, section, ...                                                                             |
| `elements`                  | `{ [name]: element }`: display, title, text (a list), severity, src, alt, props, page, section.                                                                              |
| `pages`                     | `[{ index, title, sections, fields }]`. Each section has `items` (fields and elements, visual order), `columns` and `full` (items), and `fields` (fields only, focus order). |
| `order`                     | All field names in visual (tab) order.                                                                                                                                       |
| `defaults`                  | Initial values from `default` (with `"now"` resolved).                                                                                                                       |
| `state(values)`             | `{ hidden, disabled, required, hiddenPages, hiddenSections }` (Sets) for these values. `hidden` includes hidden elements.                                                    |
| `validate(values)`          | `{ [name]: message }` for every field with a problem; `{}` when valid.                                                                                                       |
| `visibleData(values)`       | The values to submit: hidden fields and empty values removed.                                                                                                                |
| `layout`                    | The normalized layout (all defaults filled in).                                                                                                                              |
| `version`, `title`, `intro` | From the config (`intro` always a list).                                                                                                                                     |
| `warnings`                  | Problems found while compiling (unknown fields, duplicate names, bad patterns, ...).                                                                                         |

Options:

- `strict: true` throws on any warning instead of logging it (use it in tests).
- `dateSlackDays: n` widens `"now"` bounds by `n` days, for a server whose date may differ from the user's (see
  [Using it on a server](#using-it-on-a-server)).

The compiled form contains functions, so it can't be serialized: send the config, and compile where it's used.
Compiling takes a few milliseconds.

## React API

From `@memoryhole/formality/react`. No UI library: field components come from the `components` map.

**`<Formality form components defaultValues onSubmit formOptions>`** provides the form to everything inside it.

| Prop            | Meaning                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| `form`          | The result of `compileForm()`.                                                                       |
| `components`    | `{ [component name]: Component }`, e.g. from `createMuiFields()`. Unknown names fall back to `text`. |
| `defaultValues` | Merged over the config's defaults (e.g. test data, or a saved draft).                                |
| `onSubmit`      | `(data, methods)`: the visible, non-empty values and react-hook-form's methods. May be async.        |
| `formOptions`   | Extra options for react-hook-form's `useForm()`.                                                     |

**`<Field name />`** renders one field with its component, or nothing while it's hidden. Other props go on the wrapping
`<div data-formality-field="name">`. **`<Element name />`** does the same for a display element
(`data-formality-element`), and **`<Item name />`** renders whichever of the two `name` is.

**`useWizard()`**: headless wizard state: `pages` (visible ones), `active`, `isFirst`, `isLast`, `maxVisited`,
`submitting`, `goTo(position)`, `back()`, `next()` (validates the current page first), `submit()`,
`pageHasErrors(position)`. Each step change adds a browser history entry (the URL doesn't change), so the browser's Back
and Forward buttons move between steps instead of leaving the form. Forward only reaches steps already visited, and a
reload starts again at step 1 (the answers are gone). `useWizard({ history: false })` leaves the history alone, e.g.
inside an app with its own router. After the form is submitted, the entries stay in the history: if your app shows a
thank-you screen, the browser's Back button still steps through the old entries.

**`useSubmit()`**: `{ submit, submitting, pageHasErrors }` for a single-page layout.
`submit({ onInvalid, revealAll })` validates everything; `onInvalid(badPages)` runs before focusing the first bad field.

**`useFormality()`**: the context: `form`, `values`, `state` (current hidden/disabled/required sets), `methods`
(react-hook-form), `submitting`, ...

**`useVisiblePages()`**: visible pages, each with `visibleFields`.

### Custom field components

A component in the `components` map receives:

| Prop       | What                                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------------------- |
| `name`     | Field name.                                                                                                      |
| `field`    | The compiled field: `label`, `description`, `options`, `min`, `max`, `props`, `type`, `config` (the raw config). |
| `disabled` | Current, after conditions.                                                                                       |
| `required` | Current, after conditions and rules.                                                                             |
| `error`    | The message to show, or `undefined` (only set once the field's page has been revealed).                          |

It connects to the form with react-hook-form's `useController({ name })`, and should store values in the shape
validation expects (a number for numbers, `"YYYY-MM-DD"` for dates, ...).

```jsx
function Rating({ name, field, disabled, error }) {
  const { field: input } = useController({ name });
  return (
    <MyStars label={field.label} value={input.value ?? 0} onChange={input.onChange} disabled={disabled} error={error} />
  );
}

const components = { ...createMuiFields(), rating: Rating };
// config: { stars: { type: "integer", component: "rating", min: 1, max: 5 } }
```

### Custom display elements

Any React component can be a display element: add it to the same `components` map and name it in `display`. It
receives `name` and `element` (the compiled element: `display`, `title`, `text` as a list, `severity`, `src`, `alt`,
`props`, and `config`, the raw config). There's no JSX in configs: put the markup in the component, and pass
whatever varies from the config through `props`.

```jsx
function Hotline({ element }) {
  return (
    <Card variant="outlined">
      <CardContent>
        <Typography variant="h6">{element.title ?? "Jail support hotline"}</Typography>
        <Link href={`tel:${element.props.number}`}>{element.props.number}</Link>
      </CardContent>
    </Card>
  );
}

const components = { ...createMuiFields(), hotline: Hotline };
// config: { hotline_card: { display: "hotline", props: { number: "555-0100" } } }
```

## MUI adapter

From `@memoryhole/formality/mui`.

**`createMuiFields(options)`** returns the component map: the fields `text`, `textarea`, `number`, `select` (an
Autocomplete), `checkbox`, `checkboxes` (a group, for `multiple` enums), `date`, `time`, and the display elements `alert`, `divider`, `paragraph`, `image`. Options:

| Option           | Default        | Meaning                                                                      |
| ---------------- | -------------- | ---------------------------------------------------------------------------- |
| `dateFormat`     | `"MM/DD/YYYY"` | How dates are shown and typed.                                               |
| `dateSaveFormat` | `"YYYY-MM-DD"` | How dates are stored. Keep the default: `min`/`max` and comparisons need it. |
| `timeFormat`     | `"hh:mm A"`    | How times are shown and typed.                                               |
| `timeSaveFormat` | `"HH:mm"`      | How times are stored.                                                        |

A field's `props` go onto the main MUI component: the TextField, Checkbox, Autocomplete or picker. For selects and
pickers, `props.slotProps.textField` reaches the TextField inside.

**`<FormLayout>`** renders `<Wizard>` or `<SinglePage>` according to `layout.type`, passing its props through. Both
take `labels`, `slots` and `slotProps`; `<Wizard history={false}>` turns off [browser history](#react-api) for the
steps. `<Section section>` renders one section, for building your own layout.

**Customizing parts.** `slots` replaces a part's component; `slotProps` adds props to it. `slotProps` can come from
the config's `layout.slotProps` and from JSX (JSX wins; `sx` values are combined, not replaced). In JSX, a slotProps
value can also be a function of the part's state, e.g. `step: ({ position, active }) => ({ ... })`.

| Slots                                                                | Where                 |
| -------------------------------------------------------------------- | --------------------- |
| `root`, `page`, `pageTitle`, `actions`, `submitButton`               | Wizard and SinglePage |
| `stepper`, `step`, `stepButton`, `backButton`, `nextButton`          | Wizard only           |
| `section`, `sectionTitle`, `sectionDescription`, `columns`, `column` | Every section         |

```js
layout: {
  type: "wizard",
  slotProps: { stepper: { sx: { mb: 3 } }, sectionTitle: { color: "primary" } },
}
```

The rendered DOM carries `data-formality-page`, `data-formality-section`, `data-formality-column`,
`data-formality-field` and `data-formality-element` attributes, for tests and styling.

### Dark mode and theming

The MUI components only use colours from the MUI theme (palette tokens such as `text.secondary` and `primary.main`), so
a form follows whatever theme it's inside, including a dark one: create the theme with `palette: { mode: "dark" }` and
`<CssBaseline enableColorScheme />`. Anything you put in `props` or `slotProps` should use theme tokens too (`color:
"primary"`, `sx={{ bgcolor: "background.paper" }}`), not fixed colours like `"#fff"`, or it won't adapt.

## Using it on a server

`core` has no React or DOM dependencies, so a server can apply the same rules to what it receives:

```js
import { compileForm } from "@memoryhole/formality/core";

const form = compileForm(config, { dateSlackDays: 1 }); // once, at startup

function check(data) {
  const unknown = Object.keys(data).filter((k) => !form.fields[k]);
  const hiddenOrEmpty = Object.keys(data).filter((k) => !(k in form.visibleData(data)));
  const errors = form.validate(data);
  // reject if any of these are non-empty
}
```

The browser submits exactly `visibleData(values)`, so a legitimate submission has no unknown, hidden or empty keys.
`dateSlackDays: 1` lets a `"now"` bound be a day off either way, since the user's local date can differ from the
server's.

## Checking configs

`compileForm` catches problems it can see while compiling: unknown fields in conditions and rules, duplicate names,
invalid patterns, unknown formats, `column` in row flow. `checkConfig` catches the rest of the shape: unknown keys
(typos like `requird`), wrong types, missing `pages`/`sections`/`fields`.

```js
import { compileForm } from "@memoryhole/formality/core";
import { checkConfig } from "@memoryhole/formality/core/checkConfig";

expect(checkConfig(config)).toEqual([]);
expect(() => compileForm(config, { strict: true })).not.toThrow();
```

Run both in a test for each config. `checkConfig` uses Ajv, which generates code with `new Function()`, so it's kept
out of `core`'s main entry point and should never be imported by browser code. The JSON Schema itself is exported as
`configSchema` from `core`, for editors and other tools.

## Showcase

`src/demo/showcaseConfig.js` uses every feature, each tagged with a comment, so it doubles as an example for anything
above. Its test compiles it in strict mode, so it stays current. In the arrestee-intake app, view it at `?showcase`
(wizard) or `?showcase=single`.

## Development

From the repository root: `npm test` (or `npx vitest --project formality`), `npm run lint`.
