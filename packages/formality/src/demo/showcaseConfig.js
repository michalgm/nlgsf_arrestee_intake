// A form that uses every formality feature: view it at ?showcase (wizard) or ?showcase=single, and it is
// compiled in strict mode by showcase.test.js so it stays valid as formality changes. Each feature is
// tagged with a comment so you can find an example quickly.

export const showcaseConfig = {
  version: 1,
  // layout: object form with custom labels, breakpoint and slotProps (string form: layout: "wizard")
  layout: {
    type: "wizard",
    labels: { next: "Continue", submit: "Send it" },
    breakpoint: "md", // columns collapse to one below md
    spacing: 2, // default space between fields; sections can override
    slotProps: { stepper: { sx: { mb: 3 } }, sectionTitle: { color: "primary" } },
  },
  pages: [
    {
      title: "Person",
      sections: [
        {
          fields: {
            // display elements: no value, never validated or submitted
            welcome: {
              display: "alert", // info panel (severity: info | success | warning | error)
              title: "About this demo",
              // text, descriptions and checkbox labels are markdown; links open in a new tab
              text: [
                "Every formality feature appears somewhere in this form. **Nothing is sent anywhere.**",
                "Conditions are written in [JSON Logic](https://jsonlogic.com).",
              ],
            },
          },
        },
        {
          // section: title + description + 2 columns (fields fill top to bottom)
          title: "Name",
          description: "Two columns, split evenly by count. Collapses to one column on narrow screens.",
          columns: 2,
          fields: {
            first_name: { required: true }, // required
            last_name: { required: true },
            nickname: {
              disableIf: "anonymous", // disableIf (string shorthand: "that field is truthy")
              props: { placeholder: "Optional" }, // props passthrough to the MUI TextField
            },
            pronouns: { enum: ["she/her", "he/him", "they/them", "other"] }, // select
            languages: { enum: ["English", "Spanish", "Chinese", "Other"], multiple: true }, // multiple choice: a list
            pronouns_other: {
              label: "Your pronouns",
              showIf: { "==": [{ var: "pronouns" }, "other"] }, // showIf with JSON Logic
              required: true, // only required while visible
            },
            anonymous: { type: "boolean", label: "Keep me anonymous", column: 2 }, // column: pin to column 2
            bio: {
              multiline: true, // textarea
              span: "full", // full width, below the columns
              props: { minRows: 2 },
            },
          },
        },
        {
          title: "Contact",
          description: "At least one of email or phone (form-level requireOneOf rule).",
          columns: 2,
          fields: {
            email: { format: "email", description: "We'll _never_ share it" }, // description: inline markdown
            phone: {
              pattern: "^[0-9 ()+-]{7,}$", // pattern
              message: "Digits, spaces and ()+- only", // custom message for format/pattern failures
            },
            best_times: {
              // component: "checkboxes": a multiple choice drawn as a group of checkboxes (props go on the group)
              enum: ["Mornings", "Afternoons", "Evenings"],
              multiple: true,
              component: "checkboxes",
              description: "Pick any that suit you",
              props: { row: true },
            },
            contact_preference: {
              enum: [
                { value: "email", label: "Email me" }, // enum options with labels
                { value: "phone", label: "Call me" },
              ],
              props: { slotProps: { textField: { placeholder: "Choose…" } } }, // select's inner TextField
            },
          },
        },
      ],
    },
    {
      title: "Details",
      sections: [
        {
          title: "Incident",
          columns: 3, // three columns
          fields: {
            incident_date: { type: "date", required: true, max: "now", default: "now" }, // date, max/default "now"
            incident_time: { type: "time" }, // time
            people_involved: { type: "integer", min: 1, max: 50, default: 1 }, // integer with min/max + default
            kind: { enum: ["arrest", "citation", "other"], required: true },
            kind_other: {
              label: "What happened?",
              showIf: { "==": [{ var: "kind" }, "other"] },
              required: true,
            },
          },
        },
        {
          // flow: "row": fills left to right; a span: "full" field takes its own row in place
          title: "Where",
          description: "Row flow: fields fill left to right. Tighter spacing (spacing: 1).",
          flow: "row",
          columns: 3,
          spacing: 1,
          fields: {
            street: { span: "full" },
            city: {},
            state: {},
            zip: { pattern: "^[0-9]{5}$", message: "5 digits" },
          },
        },
        {
          title: "Court date",
          fields: {
            court_date_tbd: { type: "boolean", label: "No court date yet" },
          },
        },
        {
          // section-level hideIf: hides (and un-requires) every field inside
          hideIf: "court_date_tbd",
          columns: 2,
          fields: {
            court_date: {
              type: "date",
              required: true,
              checks: [
                {
                  // checks: custom validation comparing two fields
                  valid: { ">=": [{ var: "court_date" }, { var: "incident_date" }] },
                  message: "Must be on or after the incident date",
                },
              ],
            },
            court_time: { type: "time", requiredIf: "court_date" }, // requiredIf
          },
        },
        {
          title: "Lawyer",
          fields: {
            has_lawyer: { type: "boolean", label: "I have a lawyer" },
            lawyer_tip: {
              display: "paragraph", // plain text, with showIf like any field
              text: "If you know it, include their **phone number**.",
              showIf: "has_lawyer",
              props: { color: "text.secondary" }, // props go to the MUI Typography
            },
            lawyer_name: { showIf: "has_lawyer", required: true, requiredMessage: "Who is your lawyer?" }, // requiredMessage
            lawyer_phone: { showIf: "has_lawyer", enableIf: "lawyer_name" }, // enableIf
          },
        },
        {
          title: "More",
          fields: {
            more_rule: { display: "divider" }, // horizontal rule
            want_extras: {
              type: "boolean",
              label: "Show the optional last page",
            },
          },
        },
      ],
    },
    {
      // page-level showIf: the whole step disappears from the wizard
      title: "Extras",
      showIf: "want_extras",
      sections: [
        {
          title: "Availability",
          description: "Form-level check rule: end must not be before start.",
          columns: 2,
          fields: {
            available_from: { type: "date", min: "now" }, // min "now"
            available_until: { type: "date" },
            hours_per_week: { type: "number", min: 0, max: 80 }, // number
            notes: {
              multiline: true,
              span: "full",
              maxLength: 200, // length limit
              message: "200 characters at most",
            },
          },
        },
      ],
    },
  ],
  rules: [
    { requireOneOf: ["email", "phone"], message: "Email or phone, please" }, // requireOneOf
    {
      // check: form-level JSON Logic rule, error shown on the listed fields
      check: {
        or: [
          { "!": { var: "available_from" } },
          { "!": { var: "available_until" } },
          { "<=": [{ var: "available_from" }, { var: "available_until" }] },
        ],
      },
      fields: ["available_until"],
      message: "Must be on or after the start date",
    },
  ],
};
