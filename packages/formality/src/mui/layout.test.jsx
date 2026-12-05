// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { compileForm } from "../core/index.js";
import { Formality } from "../react";
import { FormLayout, Wizard, createMuiFields } from ".";

const config = {
  pages: [
    {
      title: "Contact",
      sections: [
        {
          fields: {
            name: { required: true },
            email: { format: "email" },
            phone: {},
            nickname: { disableIf: "anonymous" },
            anonymous: { type: "boolean" },
          },
        },
      ],
    },
    {
      title: "Lawyer",
      sections: [
        {
          fields: {
            has_lawyer: { type: "boolean", label: "I have a lawyer" },
            lawyer_name: { showIf: "has_lawyer", required: true },
            city: { enum: ["Oakland", "Berkeley"] },
            notes: { multiline: true, props: { placeholder: "Anything else?" } },
          },
        },
      ],
    },
  ],
  rules: [{ requireOneOf: ["email", "phone"], message: "Email or phone, please" }],
};
const form = compileForm(config);

const components = createMuiFields();

const setup = (props = {}, { compiled = form, layout = <Wizard /> } = {}) => {
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(
    <Formality form={compiled} components={components} onSubmit={onSubmit} {...props}>
      {layout}
    </Formality>,
  );
  return { user, onSubmit };
};

const field = (label) => screen.getByLabelText(new RegExp(`^${label}`));
const button = (name) => screen.getByRole("button", { name });

const fillContactStep = async (user) => {
  await user.type(field("Name"), "Ann");
  await user.type(field("Phone"), "555-1234");
};

describe("<Wizard>", () => {
  it("shows the first step with no errors until the user tries to continue", () => {
    setup();
    expect(field("Name")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Lawyer Name/)).not.toBeInTheDocument();
    expect(screen.queryByText("This field is required")).not.toBeInTheDocument();
    expect(field("Name")).toBeRequired();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
  });

  it("blocks Next, shows the step's errors and focuses the first bad field", async () => {
    const { user } = setup();
    await user.click(button("Next"));

    expect(await screen.findByText("This field is required")).toBeInTheDocument();
    expect(screen.getAllByText("Email or phone, please")).toHaveLength(2);
    expect(field("Name")).toBeInTheDocument(); // still on step 1
    await waitFor(() => expect(field("Name")).toHaveFocus());
  });

  it("keeps errors current once shown (fixing one field clears a cross-field rule)", async () => {
    const { user } = setup();
    await user.click(button("Next"));
    await screen.findByText("This field is required");

    await user.type(field("Phone"), "5");
    await waitFor(() => expect(screen.queryByText("Email or phone, please")).not.toBeInTheDocument());
    expect(screen.getByText("This field is required")).toBeInTheDocument();
  });

  it("validates formats", async () => {
    const { user } = setup();
    await user.type(field("Email"), "not-an-email");
    await user.click(button("Next"));
    expect(await screen.findByText("Invalid email address")).toBeInTheDocument();
  });

  it("disables fields by condition", async () => {
    const { user } = setup();
    expect(field("Nickname")).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: "Anonymous" }));
    expect(field("Nickname")).toBeDisabled();
  });

  it("moves between steps and keeps values", async () => {
    const { user } = setup();
    await fillContactStep(user);
    await user.click(button("Next"));

    expect(await screen.findByRole("checkbox", { name: "I have a lawyer" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Name/)).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Anything else?")).toBeInTheDocument(); // props pass through

    await user.click(button("Back"));
    expect(field("Name")).toHaveValue("Ann");
  });

  it("shows conditional fields and requires them only while visible", async () => {
    const { user, onSubmit } = setup();
    await fillContactStep(user);
    await user.click(button("Next"));

    await user.click(await screen.findByRole("checkbox", { name: "I have a lawyer" }));
    expect(field("Lawyer Name")).toBeInTheDocument();
    await user.click(button("Submit"));
    expect(await screen.findByText("This field is required")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(screen.getByRole("checkbox", { name: "I have a lawyer" }));
    expect(screen.queryByLabelText(/^Lawyer Name/)).not.toBeInTheDocument();
    await user.click(button("Submit"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });

  it("shows a spinner on Submit and locks the buttons while onSubmit runs", async () => {
    let finish;
    const { user, onSubmit } = setup();
    onSubmit.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    await fillContactStep(user);
    await user.click(button("Next"));

    await user.click(await screen.findByRole("button", { name: "Submit" }));
    await waitFor(() => expect(button("Submit")).toBeDisabled());
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(button("Back")).toBeDisabled();
    expect(onSubmit).toHaveBeenCalledTimes(1);

    finish();
    await waitFor(() => expect(button("Submit")).toBeEnabled());
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(button("Back")).toBeEnabled();
  });

  it("submits only visible, non-empty values", async () => {
    const { user, onSubmit } = setup();
    await fillContactStep(user);
    await user.click(button("Next"));

    // Fill a conditional field, then hide it again: its stale value must not be submitted.
    await user.click(await screen.findByRole("checkbox", { name: "I have a lawyer" }));
    await user.type(field("Lawyer Name"), "Bob");
    await user.click(screen.getByRole("checkbox", { name: "I have a lawyer" }));

    await user.click(screen.getByRole("combobox", { name: /^City/ }));
    await user.click(await screen.findByRole("option", { name: "Berkeley" }));
    await user.click(button("Submit"));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toEqual({
      name: "Ann",
      phone: "555-1234",
      anonymous: false,
      has_lawyer: false,
      city: "Berkeley",
    });
  });

  it("on Submit, jumps back to the first step that has errors", async () => {
    const { user, onSubmit } = setup();
    await fillContactStep(user);
    await user.click(button("Next"));
    await screen.findByRole("checkbox", { name: "I have a lawyer" });

    // Go back via the stepper, break step 1, then return to step 2 the same way and submit.
    await user.click(screen.getByRole("button", { name: /Contact/ }));
    await user.clear(field("Name"));
    await user.click(screen.getByRole("button", { name: /Lawyer/ }));
    await user.click(button("Submit"));

    expect(await screen.findByText("This field is required")).toBeInTheDocument();
    expect(field("Name")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("doesn't show a step's errors until the user tries to leave or submit from it", async () => {
    const { user, onSubmit } = setup();
    await fillContactStep(user);
    await user.click(button("Next"));
    // Make step 2 invalid (required lawyer name), then break step 1 and submit.
    await user.click(await screen.findByRole("checkbox", { name: "I have a lawyer" }));
    await user.click(screen.getByRole("button", { name: /Contact/ }));
    await user.clear(field("Name"));
    await user.click(screen.getByRole("button", { name: /Lawyer/ }));
    await user.click(button("Submit"));

    // Sent back to step 1; fix it and continue.
    await screen.findByText("This field is required");
    await user.type(field("Name"), "Ann");
    await user.click(button("Next"));

    // Step 2's error was computed by the failed submit, but the user hasn't tried to leave step 2 yet.
    expect(await screen.findByLabelText(/^Lawyer Name/)).toBeInTheDocument();
    expect(screen.queryByText("This field is required")).not.toBeInTheDocument();

    await user.click(button("Submit"));
    expect(await screen.findByText("This field is required")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("starts from defaultValues", () => {
    setup({ defaultValues: { name: "Prefilled", anonymous: true } });
    expect(field("Name")).toHaveValue("Prefilled");
    expect(within(screen.getByText("Anonymous").closest("label")).getByRole("checkbox")).toBeChecked();
  });
});

describe("<SinglePage> (layout: single)", () => {
  const single = compileForm({ ...config, layout: "single" });
  const setupSingle = () => setup({}, { compiled: single, layout: <FormLayout /> });

  it("shows every page with its title and a single Submit", () => {
    setupSingle();
    expect(screen.getByRole("heading", { name: "Contact" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Lawyer" })).toBeInTheDocument();
    expect(field("Name")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "I have a lawyer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Submit" })).toHaveLength(1);
  });

  it("on Submit shows errors on every page and focuses the first", async () => {
    const { user, onSubmit } = setupSingle();
    await user.click(screen.getByRole("checkbox", { name: "I have a lawyer" }));
    await user.click(button("Submit"));

    expect(await screen.findAllByText("This field is required")).toHaveLength(2); // name + lawyer_name
    expect(screen.getAllByText("Email or phone, please")).toHaveLength(2);
    await waitFor(() => expect(field("Name")).toHaveFocus());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits the visible values", async () => {
    const { user, onSubmit } = setupSingle();
    await fillContactStep(user);
    await user.click(button("Submit"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toEqual({ name: "Ann", phone: "555-1234", anonymous: false, has_lawyer: false });
  });
});

describe("<FormLayout>", () => {
  it("renders a wizard when the config asks for one", () => {
    setup({}, { layout: <FormLayout /> }); // two pages, no layout given -> wizard
    expect(button("Next")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "I have a lawyer" })).not.toBeInTheDocument();
  });
});

describe("sections and columns", () => {
  const compiled = compileForm({
    layout: "single",
    pages: [
      {
        sections: [
          {
            title: "Arrestee",
            description: "About the person",
            columns: 2,
            fields: {
              first: {},
              last: {},
              dob: {},
              confidential: { type: "boolean" },
              notes: { multiline: true, span: "full" },
            },
          },
          { title: "Extra", showIf: "confidential", fields: { reason: {} } },
        ],
      },
    ],
  });

  it("renders the section title, description and columns", () => {
    setup({}, { compiled, layout: <FormLayout /> });
    expect(screen.getByRole("heading", { name: "Arrestee" })).toBeInTheDocument();
    expect(screen.getByText("About the person")).toBeInTheDocument();

    const fieldsIn = (el) => [...el.querySelectorAll("[data-formality-field]")].map((f) => f.dataset.formalityField);
    const columns = document.querySelectorAll('[data-formality-section="0.0"] [data-formality-column]');
    expect([...columns].map(fieldsIn)).toEqual([
      ["first", "last"],
      ["dob", "confidential"],
    ]);
    // the full-width field comes after the columns
    expect(fieldsIn(document.querySelector('[data-formality-section="0.0"]')).at(-1)).toBe("notes");
  });

  it("shows and hides whole sections by condition", async () => {
    const { user } = setup({}, { compiled, layout: <FormLayout /> });
    expect(screen.queryByRole("heading", { name: "Extra" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Confidential" }));
    expect(screen.getByRole("heading", { name: "Extra" })).toBeInTheDocument();
    expect(field("Reason")).toBeInTheDocument();
  });
});

describe("customizing layouts", () => {
  it("uses labels and slotProps from the config", () => {
    const compiled = compileForm({
      ...config,
      layout: {
        type: "wizard",
        labels: { next: "Continue" },
        slotProps: { nextButton: { "data-testid": "next" }, sectionTitle: { "data-testid": "unused" } },
      },
    });
    setup({}, { compiled, layout: <FormLayout /> });
    expect(screen.getByTestId("next")).toHaveTextContent("Continue");
  });

  it("lets JSX slotProps override the config's, including per-step functions", () => {
    const compiled = compileForm({ ...config, layout: { slotProps: { nextButton: { color: "secondary" } } } });
    setup(
      {},
      {
        compiled,
        layout: (
          <FormLayout
            labels={{ next: "Onward" }}
            slotProps={{
              nextButton: { "data-testid": "next" },
              stepButton: ({ position, active }) => ({ "data-testid": `step-${position}`, "data-active": active }),
            }}
          />
        ),
      },
    );
    expect(screen.getByTestId("next")).toHaveTextContent("Onward");
    expect(screen.getByTestId("next")).toHaveClass("MuiButton-containedSecondary"); // config slotProps still apply
    expect(screen.getByTestId("step-0")).toHaveAttribute("data-active", "true");
    expect(screen.getByTestId("step-1")).toHaveAttribute("data-active", "false");
  });

  it("lets slots replace parts", () => {
    const Custom = ({ onClick, children }) => (
      <button type="button" onClick={onClick}>
        custom {children}
      </button>
    );
    setup({}, { layout: <Wizard slots={{ nextButton: Custom }} /> });
    expect(screen.getByRole("button", { name: "custom Next" })).toBeInTheDocument();
  });

  it("passes select props.slotProps.textField to the select's text field", () => {
    const compiled = compileForm({
      pages: [
        {
          sections: [
            {
              fields: { city: { enum: ["Oakland"], props: { slotProps: { textField: { placeholder: "Pick one" } } } } },
            },
          ],
        },
      ],
    });
    setup({}, { compiled, layout: <FormLayout /> });
    expect(screen.getByRole("combobox", { name: /^City/ })).toHaveAttribute("placeholder", "Pick one");
  });
});

describe("row flow and spacing", () => {
  const compiled = compileForm({
    layout: "single",
    pages: [
      {
        sections: [
          {
            flow: "row",
            columns: 2,
            fields: { a: {}, b: {}, notes: { span: "full" }, c: {}, hidden_one: { showIf: "a" } },
          },
        ],
      },
    ],
  });

  it("renders fields left to right in config order, full-width fields spanning the row", () => {
    setup({}, { compiled, layout: <FormLayout /> });
    const rendered = [...document.querySelectorAll("[data-formality-field]")];
    expect(rendered.map((el) => el.dataset.formalityField)).toEqual(["a", "b", "notes", "c"]); // hidden one: no cell
    expect(rendered[2]).toHaveStyle({ gridColumn: "1 / -1" });
    expect(document.querySelector("[data-formality-column]")).toBeNull();
  });

  it("leaves spacing to the layout: fields have no margin of their own", () => {
    setup({}, { compiled, layout: <FormLayout /> });
    expect(document.querySelector(".MuiFormControl-marginDense, .MuiFormControl-marginNormal")).toBeNull();
  });
});

describe("wizard browser history", () => {
  const step = () => window.history.state?.formalityStep;
  const onStep2 = () => expect(screen.getByLabelText(/^I have a lawyer/)).toBeInTheDocument();
  const onStep1 = () => expect(field("Name")).toBeInTheDocument();

  // jsdom keeps history across tests in a file: start each from a known entry.
  beforeEach(() => window.history.replaceState(null, ""));

  it("adds an entry per step, and the browser's Back and Forward move between steps", async () => {
    const { user } = setup();
    const before = window.history.length;
    await fillContactStep(user);
    await user.click(button("Next"));
    await screen.findByLabelText(/^I have a lawyer/);
    expect(step()).toBe(1);
    expect(window.history.length).toBe(before + 1);

    window.history.back();
    await waitFor(onStep1);
    expect(field("Name")).toHaveValue("Ann"); // answers are kept

    window.history.forward();
    await waitFor(onStep2);
  });

  it("the Back button and the stepper add entries too, so the browser's Back retraces the steps taken", async () => {
    const { user } = setup();
    await fillContactStep(user);
    await user.click(button("Next"));
    await screen.findByLabelText(/^I have a lawyer/);
    await user.click(button("Back"));
    await waitFor(onStep1);
    expect(step()).toBe(0);
    window.history.back(); // the entry before is step 2 (the one before Back was clicked)
    await waitFor(onStep2);
  });

  it("won't go forward to a step that hasn't been reached", async () => {
    setup();
    window.history.pushState({ formalityStep: 1 }, ""); // e.g. a stale entry from before a reload
    window.history.back();
    window.history.forward();
    await waitFor(() => expect(window.history.state.formalityStep).toBe(1));
    onStep1(); // still on step 1: it was never visited
  });

  it("starts at step 1 after a reload, which keeps the old history state", () => {
    window.history.replaceState({ formalityStep: 1, other: "kept" }, "");
    setup();
    onStep1();
    expect(window.history.state).toEqual({ formalityStep: 0, other: "kept" });
  });

  it("leaves the browser history alone with history: false", async () => {
    const { user } = setup({}, { layout: <Wizard history={false} /> });
    const before = window.history.length;
    await fillContactStep(user);
    await user.click(button("Next"));
    await screen.findByLabelText(/^I have a lawyer/);
    expect(window.history.length).toBe(before);
    expect(step()).toBeUndefined();
  });
});

describe("multiple choice", () => {
  it("selects several options, shows them as chips, and submits a list", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const compiled = compileForm({
      layout: "single",
      pages: [{ sections: [{ fields: { needs: { enum: ["Bail", "Lawyer", "Ride"], multiple: true } } }] }],
    });
    render(
      <Formality form={compiled} components={components} onSubmit={onSubmit}>
        <FormLayout />
      </Formality>,
    );
    const input = screen.getByRole("combobox", { name: /^Needs/ }); // starts as [], not null
    await user.click(input);
    await user.click(screen.getByRole("option", { name: "Lawyer" }));
    await user.click(screen.getByRole("option", { name: "Ride" }));
    expect(screen.getByText("Lawyer")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toEqual({ needs: ["Lawyer", "Ride"] });
  });
});

describe("checkbox group", () => {
  const compiled = compileForm({
    layout: "single",
    pages: [
      {
        sections: [
          {
            fields: {
              needs: {
                enum: ["Bail", "Lawyer", { value: "ride", label: "A ride home" }],
                multiple: true,
                component: "checkboxes",
                required: true,
                description: "Pick any",
              },
            },
          },
        ],
      },
    ],
  });

  it("renders one checkbox per option under a labelled group, and submits the checked ones in option order", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <Formality form={compiled} components={components} onSubmit={onSubmit}>
        <FormLayout />
      </Formality>,
    );
    const group = screen.getByRole("group", { name: /^Needs/ });
    expect(within(group).getAllByRole("checkbox")).toHaveLength(3);
    expect(screen.getByText("Pick any")).toBeInTheDocument();

    await user.click(button("Submit")); // nothing checked yet
    expect(await screen.findByText("This field is required")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(screen.getByRole("checkbox", { name: "A ride home" }));
    await user.click(screen.getByRole("checkbox", { name: "Bail" }));
    await user.click(screen.getByRole("checkbox", { name: "Lawyer" }));
    await user.click(screen.getByRole("checkbox", { name: "Lawyer" })); // and off again
    await user.click(button("Submit"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toEqual({ needs: ["Bail", "ride"] });
  });
});

describe("display elements", () => {
  const compiled = compileForm({
    layout: "single",
    pages: [
      {
        sections: [
          {
            fields: {
              note: { display: "alert", title: "Heads up", text: ["First.", "Second."], severity: "warning" },
              has_lawyer: { type: "boolean", label: "I have a lawyer" },
              rule: { display: "divider" },
              tip: { display: "paragraph", text: "Ask for their bar number.", showIf: "has_lawyer" },
              logo: { display: "image", src: "/logo.png", alt: "Our logo" },
              banner: { display: "banner", props: { tone: "loud" } },
            },
          },
        ],
      },
    ],
  });
  const Banner = ({ element }) => <p>banner: {element.props.tone}</p>;

  it("renders alerts, dividers, paragraphs, images and custom components in place", async () => {
    const user = userEvent.setup();
    render(
      <Formality form={compiled} components={{ ...components, banner: Banner }} onSubmit={vi.fn()}>
        <FormLayout />
      </Formality>,
    );
    const items = [...document.querySelectorAll("[data-formality-element], [data-formality-field]")];
    expect(items.map((el) => el.dataset.formalityElement ?? el.dataset.formalityField)).toEqual([
      "note",
      "has_lawyer",
      "rule",
      "logo",
      "banner",
    ]);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveClass("MuiAlert-standardWarning");
    expect(within(alert).getByText("Heads up")).toBeInTheDocument();
    expect(within(alert).getByText("Second.")).toBeInTheDocument();
    expect(screen.getByRole("separator")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Our logo" })).toHaveAttribute("src", "/logo.png");
    expect(screen.getByText("banner: loud")).toBeInTheDocument();

    expect(screen.queryByText("Ask for their bar number.")).toBeNull();
    await user.click(screen.getByLabelText("I have a lawyer"));
    expect(screen.getByText("Ask for their bar number.")).toBeInTheDocument();
  });
});
