// The arrestee intake form. Registered via FORMS in backend/.env (default: forms/intake.js); served at /forms/intake.
// Format: packages/formality/src/core/compile.js (packages/formality/src/demo/showcaseConfig.js uses every feature).
// Must stay plain data (no functions, RegExps or Dates): it's sent to the browser as JSON.

export default {
  version: 1, // recorded with every submission; bump when fields change meaning
  title: "Legal Solidarity Bay Area Arrestee Form",
  intro: [
    "We will only use this information to keep track of people's cases, give you information, and coordinate legal defense. This information will not be shared or released.",
    "(If you have any issues with the captcha and are on a VPN, please try connecting to a different VPN server or temporarily disabling your VPN.)",
  ],
  // Returned by the server once a submission is accepted (not sent to the browser with the form).
  success: {
    title: "Thank you for submitting your information!",
    message:
      "We will use the information you have provided to try to link people with movement lawyers and/or public defenders, to give you important legal information, and to try to make sure no one falls through the cracks. However, filling out this form does not guarantee you a lawyer. You are still responsible for going to your court date and keeping track of what's happening with your case. Thank you and we will be in touch soon.",
  },
  layout: "wizard",
  pages: [
    {
      title: "Personal Information",
      sections: [
        {
          fields: {
            legal_first_name: {
              required: true,
            },
            legal_last_name: { required: true },
            preferred_name: {},
            legal_name_confidential: {
              type: "boolean",
              label: "Should we conceal your legal name in internal communications?",
              description:
                "If you check this box, we will exclusively use your preferred name in internal communications within legal support, except when it is materially necessary to use your legal name in order to organize legal support",
            },
            preferred_pronouns: {},
            birth_date: { type: "date", required: true, max: "now", props: { openTo: "year" } }, // picker starts on years, as before
            phone_number: { description: "Either email or phone number is required" },
            email: {
              format: "email",
              description: "Either email or phone number is required",
              props: { type: "email" }, // email keyboard on phones, as before
            },
            address: { label: "Street Address" },
            city: {},
            state: {},
            zip: { label: "ZIP Code" },
            special_needs: {
              multiline: true,
              label: "Do you have any special needs/accessibility needs you would like us to know about?",
            },
          },
        },
      ],
    },
    {
      title: "Arrest Information",
      sections: [
        {
          fields: {
            arrest_date: {
              type: "date",
              required: true,
              max: "now",
              checks: [
                {
                  valid: { ">": [{ var: "arrest_date" }, "2024-01-01"] },
                  message: "Arrest date must be after 2024-01-01",
                },
              ],
            },
            arrest_time: { type: "time", required: true },
            arrest_city: {
              type: "string",
              required: true, // required in the old form
              enum: [
                "Oakland",
                "San Francisco",
                "Berkeley",
                "Emeryville",
                "Dublin",
                "Hayward",
                "Palo Alto",
                "Richmond",
                "San Jose",
                "San Leandro",
                "San Mateo",
                "Santa Cruz",
                "Walnut Creek",
                "Other",
              ],
              description: "(For the purposes of this form, SFO is in San Francisco)",
            },
            arrest_location: {},
            charges: { required: true, multiline: true },
            felonies: { type: "boolean", label: "Do you have any felony charges?" },
            abuse: { label: "Jail Conditions/Police Misconduct", multiline: true },
            injured_during_arrest: {
              type: "boolean",
              label: "Were you injured during the arrest?",
            },
          },
        },
      ],
    },
    {
      title: "Court Information",
      sections: [
        {
          fields: {
            prn: { label: "Incident ID/Police Report Number" },
            docket: { label: "Docket/Citation/CEN Number" },
            court_date_tbd: {
              type: "boolean",
              label: "Court date to be determined / Citation has no court date",
            },
            court_date: {
              type: "date",
              label: "Next Court Date",
              checks: [{ valid: { ">": [{ var: "court_date" }, "2024-01-01"] } }],
              requiredIf: { "!": { var: "court_date_tbd" } },
              showIf: { "!": { var: "court_date_tbd" } },
            },
            court_time: {
              type: "time",
              label: "Next Court Time",
              requiredIf: { "!": { var: "court_date_tbd" } },
              showIf: { "!": { var: "court_date_tbd" } },
            },
            court_location: {
              label: "Next Court Location",
              showIf: { "!": { var: "court_date_tbd" } },
            },
            lawyer_name: {
              description: "If you have spoken with any lawyers about this arrest, please add their name",
            },
            lawyer_contact_info: { multiline: true, showIf: "lawyer_name" },
            notes: {
              multiline: true,
              label: "Other Info",
              description:
                "Please do not describe anything you witnessed or did that could be incriminating to you or others",
            },
          },
        },
      ],
    },
  ],
  rules: [
    {
      requireOneOf: ["email", "phone_number"],
      message: "Please provide either email or phone number",
    },
  ],
};

// Prefilled with ?debug=1
export const debugValues = {
  legal_first_name: "Fakey",
  legal_last_name: "MacFakePerson",
  preferred_name: "fake-o-phone",
  birth_date: "1983-01-15",
  phone_number: "123-234-1234",
  email: "john@doe.com",
  address: "123 Main St",
  city: "Oakland",
  state: "CA",
  zip: "94610",
  arrest_date: "2024-05-30",
  arrest_time: "11:32 AM",
  arrest_city: "Oakland",
  arrest_location: "10th and Broadway",
  charges: "123 Bad cops",
  felonies: false,
  prn: "12345678",
  docket: "AB-123456",
  court_date: "2024-07-20",
  court_date_tbd: false,
  court_time: "04:12 PM",
  abuse: "Ouch",
  notes: "Thank you",
};
