# TODO / decisions / open questions

Lightweight tracking for the form rework (formality) and this app. Newest decisions at the top of each list.
When something is done, delete it (git history has it) or move a one-line note to **Decided** if it records a choice.

## Decided

- **Dark mode follows the system setting** (`prefers-color-scheme`, `?theme=dark|light` overrides): the app's theme
  (`frontend/src/theme.js`) is built per mode; formality needs nothing (it only uses theme tokens). Read with
  `useMediaQuery(..., { noSsr: true })` rather than MUI's CSS-variables colour schemes, which inject an inline script
  that our CSP blocks. Dark mode has a lighter primary (`#4fc3f7`); the header uses `primary.contrastText`. No manual
  toggle yet.
- **Simple forms need no pages or sections**: `fields` for `sections`, `sections` for `pages`, at the form level or on
  a page (`normalizePages` in `core/compile.js`). The compiled form always has pages and sections; the server's startup
  check compiles and requires at least one page instead of insisting on a `pages` array.
- **Wizard steps are browser history entries** (`useWizard`, `history: false` to opt out): push on each step change,
  restore on `popstate` (never past the furthest step reached), no URL change. History state survives a reload but the
  answers don't, so a reload resets to step 1. The success screen, an app-level swap, doesn't hide the old entries.
- **`npm run dev` loads forms locally** (`import.meta.glob` of `backend/forms/*.js` in `frontend/src/config.js`):
  instant reload when a form changes, no backend. No encryption/captcha; Submit only logs. `npm run dev:server`
  (`vite --mode server` + backend) keeps the production path, with a Vite plugin that reloads the page once nodemon
  has restarted the backend after a form change. The default form id is read from `backend/.env` the same way.
- **Markdown via markdown-to-jsx directly, not mui-markdown** (`formality/mui/markdown.jsx`): mui-markdown brings
  code highlighting, tables, Mermaid/KaTeX and an overrides-or-options API we'd fight; a dozen lines of overrides
  map to MUI. Raw HTML not parsed, links open in a new tab (following one mid-form would lose it). Block markdown:
  element text, section descriptions, form intro/success; inline: field descriptions, checkbox labels, alert titles.
  Other labels stay plain (they float inside the input and are its accessible name).
- **Display elements live in `fields`, marked by `display`** (`alert`, `divider`, `paragraph`, `image`, or a custom
  component from the `components` map). Same map as fields so they share ordering, columns, `span` and `showIf`; kept
  in `form.elements`, out of `form.fields`/`order`/validation, so the server rejects their names like any unknown key.
  Text is plain (no HTML/Markdown). Arbitrary markup = register a component in code and pass `props` from config; no
  JSX or nested element trees in configs (hard to keep readable and safe).
- **npm workspaces** (root `package.json`): `packages/formality` (`@memoryhole/formality`, imported as
  `/core`, `/core/checkConfig`, `/react`, `/mui`, `/demo`; plain source, no build step), `frontend`, `backend`. One
  lockfile, one `npm install`; shared ESLint (`eslint.config.mjs`), Prettier (`.prettierrc.json`, width 120),
  jsconfig and Vitest (`test.projects`) at the root. Root scripts: `dev`, `build`, `test`, `lint`, `format`,
  `check`. The backend serves `frontend/dist` directly (`PUBLIC_DIR` overrides; no `backend/public` symlink).
  Renamed from formkit: `<Formality>`, `useFormality`, `data-formality-*`.
- **The server checks unencrypted submissions with formality's own rules** (`checkSubmission` in formSubmit.js):
  only the form's fields, nothing hidden or empty (the browser sends exactly `visibleData`), every field valid.
  The backend imports `@memoryhole/formality/core` (no React) and compiles each form once at startup with `dateSlackDays: 1`, so "now" bounds tolerate the
  person being a day ahead or behind the server. Errors name fields, never values. `formVersion` must be an
  integer or absent; a mismatch alone is not rejected (a deploy mid-fill shouldn't lose someone's answers).
  Encrypted submissions can't be checked server-side.
- **"now" date bounds resolve when checked**, not at compile time (a server, or a tab left open overnight,
  outlives a day).
- **Invisible captcha, solved on submit** (Cap's programmatic mode, `frontend/src/captcha.js`): one hidden
  `<cap-widget>` attached to `<html>` outside React, solved after validation passes, a fresh token per attempt. Replaced
  a visible captcha field on page 1, which lost its solved state whenever the wizard unmounted it (the widget resets
  itself in `disconnectedCallback`), needed reset logic after failed submits (tokens are single-use) and could expire
  while the form was filled in. Floating mode was rejected: it hijacks the button's click before validation and keeps
  the token on a DOM attribute. Upstream idea: a display-only "restore solved state" API, `connectedMoveCallback`.
- **Submit button shows the busy state**: formality tracks `submitting` while an async `onSubmit` runs (spinner on
  Submit via MUI's `loading`, Back/steps disabled, double submits ignored). Replaced the full-screen backdrop.
- **No Ajv (or anything using eval / new Function) in the browser**: the production CSP has no 'unsafe-eval', and
  Ajv's generated validators crashed the page under it. Value checks are built into `formality/core/compile.js`
  (date, email, pattern, enum, min/max, minLength/maxLength; the `schema` escape hatch is gone). The config's shape
  is checked by `formality/core/checkConfig.js` (Ajv), which is never imported by browser code (not in core/index.js);
  tests use it, and later the backend. Also took 41 KB off the bundle and most of the compile time.
- **CSP** (helmet, `backend/index.js`) follows Cap's guide: 'wasm-unsafe-eval', `worker-src blob:`, `connect-src`
  Cap server + cdn.jsdelivr.net, and a per-response script nonce injected into index.html as
  `window.CAP_SCRIPT_NONCE` (Cap's instrumentation iframe inherits the CSP). No style nonce: it would disable
  'unsafe-inline', which MUI needs. Express serves index.html itself (to add the nonce); reCAPTCHA leftovers gone.
- **Title, intro and success text live in the form config.** Title/intro are served with the form; `success` stays
  on the server and is returned by `/submit` once a submission is accepted (`SUCCESS_*` env remain as fallback).
- **Debug values stay one separate object per form** (not per field): keeps fake data out of the definition and
  allows named scenarios later (`?debug=tbd`). A test checks every debug key is a real field.
- **Compile in the browser, not the server**: the compiled form contains functions (conditions, checks), so it can't
  be sent as JSON; the server serves the plain config (built once at startup) and the browser compiles it in ms.
- **Captcha WASM is self-hosted** on the Cap server (dashboard: Settings > Widget files; `CAPTCHA_ASSETS_URL` in
  `backend/.env`; verified: every request goes to the Cap server, none to jsDelivr). The server sends
  `wasmUrl`/`hashwxUrl` in the captcha settings, the frontend sets `CAP_CUSTOM_WASM_URL`/`CAP_CUSTOM_HASHWX_URL`, and the
  CSP allows that origin instead of jsDelivr. The widget fetches its WASM as soon as its module loads, so App.jsx
  imports `cap-widget` dynamically _after_ setting those (bonus: no widget download when captcha is off). Keep
  `cap-widget` and capd versions in step. (Cap's pako fallback for browsers without DecompressionStream still points at jsDelivr
  and is blocked by our script-src; all current browsers have DecompressionStream.)
- **No caching of the compiled form**: compiling takes ~5 ms (23 ms cold) in the browser and can't be stored (it
  has functions). The backend builds each `/forms` response once at startup instead of per request.
- **The server serves one form, named by `FORM_CONFIG_FILE`** (a file in `backend/forms/`, default `default.js`,
  usually a symlink): replaces the `FORMS` list and `DEFAULT_FORM`, which the server now refuses to start with so a
  stale `.env` can't quietly serve the wrong form. The id (recorded with each submission) is the real file's name,
  so re-pointing the symlink is visible in the data. A client-chosen id added surface for little use, and once forms
  are tied to domains `/forms/:id` would let any domain fetch any registered form. `/submit` rejects a `formId` that
  isn't the served form ("reload the page"). If more than one form is ever needed per server, the likely shape is a
  backend-only host to form map.
- **One endpoint**: `GET /forms` → `{ id, version, config, settings, debugValues? }`;
  `/pubkey` is gone. One call keeps config, key and captcha state consistent, is one round trip on bad phone
  connections, and gives one loading/error state. `debugValues` only outside production.
- **Encryption and captcha on/off are backend settings, not form config**: they're security policy (the client
  can't be trusted to enforce them) and their secrets live on the server. Env vars (`ENABLE_ENCRYPTION`,
  `ENABLE_CAPTCHA`, `CAPTCHA_ENDPOINT` or derived from `CAPTCHA_VERIFY_URL`) are the deployment defaults; the frontend
  only reads the effective `settings`. Captcha off → `settings.captcha` is null and the frontend skips the solve.
- **Submissions record `formId` + `formVersion`** (the config's `version`; replaces the hardcoded `FORM_VERSION`),
  outside the envelope for routing and inside the sealed payload. Plain (unencrypted) records are saved as
  `{ formId, formVersion, submittedAt, data }`, the same shape as a decrypted payload.

- **Configs are JS modules** (comments, trailing commas, no parser) but must stay **plain data**: no functions,
  RegExps or Dates, since they'll be served as JSON and stored in a DB. Tests JSON-round-trip the intake form and the
  showcase to enforce it. YAML considered; not worth it.

- **The arrestee form stays plain for now** (one untitled section per page, no columns). Every feature is
  demonstrated in `formality/demo/showcaseConfig.js` instead: view at `?showcase` / `?showcase=single`; its tests
  compile it in strict mode so it stays valid.
- **Spacing belongs to the layout, not the fields**: fields have no margin (no `dense`); sections stack fields with
  `section.spacing` ?? `layout.spacing` (default 3). Sections also take `flow: "column"` (default, memoryhole's
  model) or `"row"` (left to right; `span: "full"` takes a whole row in place; `column` pins warn).
- **Wizard submit reveals only the first bad page** (the others aren't visible yet); single layout reveals all.
- **Layout structure**: `layout` → `pages` → `sections` → `fields`, fixed depth, no nesting. Top level is named
  `pages` (works for both layouts; "steps" only fits the wizard).
  - `pages` is required even for single-page forms (one shape everywhere; simpler schema and builder UI).
  - "section" = a titled box of fields, as in memoryhole's `FormSection`.
  - `layout: { type: "wizard" | "single", labels, breakpoint, slotProps }` (or just the type string). Default: wizard
    with more than one page, single otherwise. Wizard: each page is a step. Single: pages stacked, one Submit.
  - Sections and pages take `showIf`/`hideIf` too; hiding one hides (and un-requires) everything inside.
  - Columns follow memoryhole's `fieldsToColumns`: `section.columns: n`, fields fill columns top-to-bottom split evenly
    by count; `span: "full"` fields go full-width below. Plus: optional `column: n` to pin a field, and split counting
    hidden fields so fields don't jump columns when a conditional one appears. Collapse to one column on phones.
- **Props passthrough**: fields use a flat `props` (spread onto the main MUI component; `props.slotProps` reaches MUI's
  own slots; for selects `props.slotProps.textField` reaches the inner TextField, same as the pickers).
  Layouts use MUI-style `slots` / `slotProps`; slotProps come from config `layout.slotProps` and JSX (JSX wins),
  can be functions of state (JSX only), and `sx` is combined with the defaults. Slot names: see `formality/mui/layout.jsx`.
- **Errors appear per page** only after the user tries to leave it (Next) or submits; then they update live.
- **Hidden and disabled fields** are never validated; hidden fields are dropped from submitted data.
- **All conditional logic is JSON Logic** (showIf/hideIf, enableIf/disableIf, requiredIf, checks, form rules).
  Safe to evaluate user-authored conditions; never add side-effecting custom operations.
- **Layers**: `formality/core` (no React/UI, usable on a server) → `formality/react` (react-hook-form, no UI lib) →
  `formality/mui` (adapter). Apps can add their own components to the map.
- **Own Controller-based MUI fields** instead of react-hook-form-mui: no extra dependency that pins the MUI version.
- **Stay on MUI 7 for now** (memoryhole is stuck on 7 by Material React Table, see below; JSON Forms is gone, so
  nothing here blocks 9). MUI 9 upgrade only touches `formality/mui` and App.jsx.
- **formality requires React 19** (`React.use`, `<Context>` as provider; peer dependency `react ^19`). This
  reverses the earlier "stay React 18-compatible" plan: formality tracks the latest React, and memoryhole
  upgrades to React 19 when it adopts formality.
- **Lint** (root `eslint.config.mjs`, `npm run lint`, currently clean): js recommended, @eslint-react,
  react-hooks (incl. React Compiler checks), jsx-a11y, react-refresh (frontend), @vitest/eslint-plugin (tests),
  Prettier last. jsx-a11y 6.10.2 doesn't declare ESLint 10 support yet: installed via an `overrides` entry in the
  root package.json; drop the override once it does.
- **Tests**: vitest, one project per workspace, all run by `npm test` at the root. formality: core in node, React
  in jsdom (`// @vitest-environment jsdom`). Backend: registry, settings, submit handler, and the intake form
  compiled strictly (`backend/forms/intake.test.js`).

## Next up

- [ ] Commit the work on `lsba` (nothing committed yet).
- [ ] Verify a full captcha solve under the production CSP on staging/the real domain. Locally verified: the
      prod build renders under the CSP with no violations and reaches the Cap server; but the Cap server only accepts
      allowed origins (localhost:5173 yes, the localhost:7001 test server no: 503 without CORS), so the solve itself
      and the nonce-dependent instrumentation step couldn't be exercised.
- [ ] Check the showcase's two-column layout on a wide screen (only seen collapsed so far: an 883px window is below
      its `md` breakpoint, which confirmed the one-column collapse works).

## Open questions

- [ ] Intake form vs the old (data-driven-forms) form — remaining differences, your call: - `court_location` is now hidden when the court date is TBD (old: always shown). A citation with no date may
      still name a courthouse; probably should stay visible. - Date limits: old arrest date min 2020-01-01; new is a check `> 2024-01-01` (excludes Jan 1 itself). Old court
      date min 2020-01-01; new check `> 2024-01-01` has no message (shows "Invalid value"). Old birth date had an
      implicit min of 1920-01-01; new has none. Suggest `min:` (inclusive, built-in message) instead of checks. - Submissions: old sent every field, empty ones as `""`; new omits empty fields. Matters if anything reading
      the decrypted data expects every key. - Wording changed (fine if intended): "Zip" → "ZIP Code", "Court Location" → "Next Court Location",
      "Do you have felony charges?" → "...any felony charges?", "...during your arrest?" → "...during the arrest?". - Email check is looser (old regex required a 2-5 letter TLD and a limited charset). - Restored already: arrest city required, birth date picker opens on years, email field `type="email"`. - Nice-to-have not in the old form either: phone `props: { type: "tel" }` for the phone keypad.

- [ ] Storybook for the showcase? Leaning: not yet; set it up when formality moves to its own repo, where it doubles
      as library docs and (via its Vitest browser-mode integration) real-browser tests for the pickers.
      Until then `?showcase` + `showcase.test.js` is enough.
- [ ] Zod (or another validation library)? Leaning no: Zod schemas are code, but configs must be data (stored in a
      DB, edited by a builder UI, validated on the server, safe when user-authored). JSON Schema (Ajv) + JSON Logic
      already cover value checks and cross-field rules as data. If we move to TypeScript, generate types from
      `configSchema` (e.g. json-schema-to-ts) rather than adding a second schema language.
- [ ] Collapsible sections (memoryhole's accordion) now, or when memoryhole adopts formality?
- [ ] Stable field `id`s separate from `name`, so renames don't break conditions. Needed before a builder UI.
- [ ] Time save format: currently `hh:mm A` (matches old submissions). Switch to `HH:mm`? Check what reads the
      decrypted data first.
- [ ] Rest of per-form settings (runtime loading, title/intro/success are done): - Server-only per-form settings (notification recipients/subject, encryption/captcha overrides of the env
      defaults): where? A named `server` export in the form module is the obvious place. - Strict validation at backend startup (compileForm `strict: true` + checkConfig in loadForms)? Possible now
      that formality is a package; today the backend tests do it for the intake form. - Keep old form versions (or a hash) so old submissions can still be decoded against the right config. - `?form=<id>` today; nicer URLs (`/f/intake`) would need routing + an Express fallback to index.html.
- [ ] `backend/form.json` (old data-driven-forms dump) is no longer used by anything; delete when convenient.
- [ ] Backend `npm audit`: 8 high / 2 moderate, all transitive: `basic-ftp` and `js-yaml` via `pm2` (its
      `@pm2/agent` proxy support), `js-yaml` via eslint. Check for a pm2 update; `npm audit fix --force` is breaking.
- [ ] Bundle: libsodium is a big part of the remaining ~427 KB; could be loaded lazily (on submit). Low priority.
- [ ] Condition editor for the builder UI: look at react-awesome-query-builder (reads/writes JSON Logic; unverified).

## Later

- [ ] Untitled sections get the full gap between sections (`mb: 3`), so one that continues the previous section
      (e.g. the showcase's court date/time under "No court date yet") looks detached. Smaller gap when untitled?
- [ ] Upgrade to MUI 9.
- [ ] Extract formality to its own repo once memoryhole starts using it.
- [ ] Format reference doc (for now: the header comment in `formality/core/compile.js`).
- [ ] Playwright tests for the date/time pickers and the real captcha solve (not covered by jsdom tests).

## memoryhole notes

- Material React Table blocks MUI 9: no official support, maintainer suggests copying TanStack Table examples instead
  (https://github.com/KevinVandy/material-react-table/issues/1516). Options: stay on MUI 7, patch the
  `MenuListProps` → `slotProps.list` break, use a community fork, or move to TanStack Table + MUI.
- `BaseField.jsx` is the model for formality's MUI adapter; reuse its field types when memoryhole adopts formality.
