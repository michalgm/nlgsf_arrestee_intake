// React + react-hook-form bindings. No UI library here: field components come from an adapter map.
import * as React from "react";
import { FormProvider, useForm, useFormState, useWatch } from "react-hook-form";

const FormalityContext = React.createContext(null);

export const useFormality = () => {
  const ctx = React.use(FormalityContext);
  if (!ctx) throw new Error("useFormality must be used inside <Formality>");
  return ctx;
};

// react-hook-form resolver backed by the compiled form's validate().
export const formalityResolver = (form) => (values) => {
  const errors = form.validate(values);
  const entries = Object.entries(errors);
  return entries.length
    ? {
        values: {},
        errors: Object.fromEntries(entries.map(([name, message]) => [name, { type: "formality", message }])),
      }
    : { values, errors: {} };
};

/**
 * Provides the form. Props:
 *   form          result of compileForm()
 *   components    adapter map: { [component name]: Component }, e.g. { text, textarea, select, ... }
 *   defaultValues merged over the config's defaults
 *   onSubmit      called with (values, methods) once everything validates: the visible, non-empty values, and
 *                 react-hook-form's methods. May be async: while it runs, `submitting` is true (layouts show a
 *                 spinner on the Submit button) and further submits are ignored.
 *   formOptions   extra react-hook-form useForm() options
 */
export function Formality({ form, components, defaultValues, onSubmit, formOptions, children }) {
  const methods = useForm({
    defaultValues: { ...form.defaults, ...defaultValues },
    resolver: formalityResolver(form),
    mode: "onSubmit",
    shouldFocusError: false, // we scroll/focus ourselves, since fields may live on other pages
    ...formOptions,
  });
  const values = useWatch({ control: methods.control });
  const [submitting, setSubmitting] = React.useState(false);
  const state = React.useMemo(() => form.state(values), [form, values]);

  // Pages whose errors are shown: set when the user tries to leave (Next) or submit with errors.
  const [revealed, setRevealed] = React.useState(() => new Set());
  const reveal = React.useCallback(
    (pageIdxs) => setRevealed((prev) => (pageIdxs.every((i) => prev.has(i)) ? prev : new Set([...prev, ...pageIdxs]))),
    [],
  );

  // Once a page's errors are shown, keep them current as the user edits anything (cross-field rules
  // like requireOneOf mean editing one field can fix another).
  const { trigger, subscribe } = methods;
  React.useEffect(() => {
    if (!revealed.size) return undefined;
    const names = () => form.order.filter((n) => revealed.has(form.fields[n].page));
    return subscribe({ formState: { values: true }, callback: () => trigger(names()) }); // returns unsubscribe
  }, [revealed, form, subscribe, trigger]);

  const ctx = React.useMemo(
    () => ({
      form,
      components,
      state,
      values,
      revealed,
      reveal,
      onSubmit,
      methods,
      submitting,
      setSubmitting,
    }),
    [form, components, state, values, revealed, reveal, onSubmit, methods, submitting],
  );

  return (
    <FormProvider {...methods}>
      <FormalityContext value={ctx}>{children}</FormalityContext>
    </FormProvider>
  );
}

/**
 * Renders one field with the adapter component for its type. The component receives:
 *   name, field (compiled definition: label, description, options, min, max, props, ...),
 *   disabled, required (current, after conditions), error (message, only once its page is revealed)
 * and connects to the form itself with react-hook-form's useController({ name }).
 * Other props (e.g. style) go on the wrapping element; a hidden field renders nothing at all.
 */
export function Field({ name, ...wrapperProps }) {
  const { form, components, state, revealed } = useFormality();
  const { errors } = useFormState({ name });
  const field = form.fields[name];
  if (!field) {
    console.warn(`[formality] unknown field "${name}"`);
    return null;
  }
  if (state.hidden.has(name)) return null;
  const Component = components[field.component] ?? components.text;
  const error = revealed.has(field.page) ? errors[name]?.message : undefined;
  return (
    <div data-formality-field={name} {...wrapperProps}>
      <Component
        name={name}
        field={field}
        disabled={state.disabled.has(name)}
        required={state.required.has(name)}
        error={error}
      />
    </div>
  );
}

/**
 * Renders a display element (an entry with `display`: no value, never validated) with the component named by
 * its `display`, from the same components map as fields. The component receives:
 *   name, element (compiled: display, title, text (paragraphs), severity, src, alt, props, config)
 * Other props go on the wrapping element; a hidden element renders nothing at all.
 */
export function Element({ name, ...wrapperProps }) {
  const { form, components, state } = useFormality();
  const element = form.elements[name];
  if (!element) {
    console.warn(`[formality] unknown element "${name}"`);
    return null;
  }
  if (state.hidden.has(name)) return null;
  const Component = components[element.display];
  if (!Component) {
    console.warn(`[formality] no component for display "${element.display}" (element "${name}")`);
    return null;
  }
  return (
    <div data-formality-element={name} {...wrapperProps}>
      <Component name={name} element={element} />
    </div>
  );
}

// A section item: a field or a display element.
export function Item({ name, ...wrapperProps }) {
  const { form } = useFormality();
  return form.elements[name] ? <Element name={name} {...wrapperProps} /> : <Field name={name} {...wrapperProps} />;
}

// Scroll to and focus a field's input (after the next paint, so errors have rendered).
export const focusField = (name) =>
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const escaped = globalThis.CSS?.escape ? CSS.escape(name) : name.replace(/["\\]/g, "\\$&");
      const el = document.querySelector(`[data-formality-field="${escaped}"]`);
      if (!el) return;
      el.scrollIntoView?.({ behavior: "smooth", block: "center" });
      el.querySelector("input:not([type=hidden]), textarea, [contenteditable=true], [tabindex]")?.focus({
        preventScroll: true,
      });
    }),
  );

// Visible pages (with their visible fields) for the current values.
export function useVisiblePages() {
  const { form, state } = useFormality();
  return React.useMemo(
    () =>
      form.pages
        .filter((p) => !state.hiddenPages.has(p.index))
        .map((p) => ({ ...p, visibleFields: p.fields.filter((n) => !state.hidden.has(n)) })),
    [form, state],
  );
}

/**
 * Validates every visible field and calls onSubmit with the visible, non-empty values. On failure, shows
 * the errors of the pages that have them and focuses the first bad field. Returns
 *   { submit, submitting, pageHasErrors(page) }
 * `submit({ onInvalid, revealAll })`: onInvalid(badPages) runs before focusing, e.g. to switch to the first
 * bad page. revealAll (default true) shows errors on every bad page; false shows only the first (wizard).
 */
export function useSubmit() {
  const { form, reveal, onSubmit, methods, submitting, setSubmitting } = useFormality();
  const pages = useVisiblePages();
  const busyRef = React.useRef(false); // guards double clicks before the `submitting` re-render lands
  useFormState({ control: methods.control }); // re-render when errors change
  const fieldError = (n) => methods.getFieldState(n).error;
  const pageHasErrors = (page) => page.visibleFields.some(fieldError);

  const submit = async ({ onInvalid, revealAll = true } = {}) => {
    if (busyRef.current) return undefined;
    busyRef.current = true;
    try {
      if (await methods.trigger(pages.flatMap((p) => p.visibleFields))) {
        setSubmitting(true);
        return await onSubmit?.(form.visibleData(methods.getValues()), methods);
      }
      const bad = pages.filter(pageHasErrors);
      if (!bad.length) return undefined;
      reveal((revealAll ? bad : bad.slice(0, 1)).map((p) => p.index));
      onInvalid?.(bad);
      const first = bad[0].visibleFields.find(fieldError);
      if (first) focusField(first);
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
    return undefined;
  };

  return { submit, submitting, pageHasErrors, fieldError };
}

/**
 * Headless wizard state. Returns:
 *   pages (visible ones), active (position in `pages`), isFirst, isLast, maxVisited, submitting,
 *   goTo(pos), back(), next(), submit(), pageHasErrors(pos)
 * Submit shows errors only for the first page that has them, and switches to it.
 *
 * Browser history: each step change adds a history entry (state only, the URL doesn't change), so the browser's
 * Back and Forward buttons move between steps instead of leaving the form. Forward only reaches steps already
 * visited. A reload keeps the history entry but loses the answers, so it starts again at step 1. Pass
 * `{ history: false }` to leave the browser history alone (e.g. a wizard inside an app with its own router).
 */
export function useWizard({ history = true } = {}) {
  const { reveal, methods } = useFormality();
  const pages = useVisiblePages();
  const { submit: submitAll, submitting, pageHasErrors, fieldError } = useSubmit();
  const [active, setActive] = React.useState(0);
  const [maxVisited, setMaxVisited] = React.useState(0);
  const maxVisitedRef = React.useRef(0);
  const pos = Math.min(active, pages.length - 1);

  const show = (p) => {
    maxVisitedRef.current = Math.max(maxVisitedRef.current, p);
    setActive(p);
    setMaxVisited(maxVisitedRef.current);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const goTo = (p) => {
    if (history && p !== pos) window.history.pushState({ ...window.history.state, formalityStep: p }, "");
    show(p);
  };

  React.useEffect(() => {
    if (!history) return undefined;
    // The browser keeps a reloaded page's history state, but the answers are gone: don't claim a later step.
    if (window.history.state?.formalityStep)
      window.history.replaceState({ ...window.history.state, formalityStep: 0 }, "");
    const onPopState = (e) => show(Math.min(e.state?.formalityStep ?? 0, maxVisitedRef.current));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [history]);

  const next = async () => {
    const names = pages[pos].visibleFields;
    if (await methods.trigger(names)) return goTo(pos + 1);
    reveal([pages[pos].index]);
    const first = names.find(fieldError);
    if (first) focusField(first);
    return undefined;
  };

  const submit = () =>
    submitAll({
      revealAll: false,
      onInvalid: (bad) => {
        const target = pages.indexOf(pages.find((p) => p.index === bad[0].index));
        if (target !== pos) goTo(target);
      },
    });

  return {
    pages,
    active: pos,
    isFirst: pos === 0,
    isLast: pos === pages.length - 1,
    maxVisited,
    submitting,
    goTo,
    back: () => goTo(Math.max(0, pos - 1)),
    next,
    submit,
    pageHasErrors: (p) => pageHasErrors(pages[p]),
  };
}
