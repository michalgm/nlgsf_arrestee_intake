export default {
  version: 1,
  title: "Legal Support Request Form",
  success: {
    title: "Your request has been submitted",
    message: "Someone will contact you to discuss your legal support request.",
  },
  layout: {
    labels: {
      submit: "Submit Request",
    },
  },
  pages: [
    {
      sections: [
        {
          fields: {
            notice: {
              display: "alert",
              text: "If you are contacting us because you need legal support for an FBI visit, search warrant, or other law enforcement investigation, please call 415-285-1041.",
              props: { color: "success", icon: false, sx: { mb: 1 } },
            },
            disclaimer: {
              type: "boolean",
              label:
                "I am completing this confidential form for the purpose of obtaining legal advice and representation. I understand that my communications with legal support will be confidential.",
              required: true,
            },
            warning: {
              display: "alert",
              text: "Submitting this form does not guarantee legal support, it simply constitutes a request",
            },
            contact_name: { required: true },
            phone_number: {
              required: true,
              description:
                "We recommend a cell number with [**Signal**](https://signal.org/download/) installed for secure voice communication",
            },
            email: { format: "email" },
            organization: {
              label: "Group or Organization",
            },
            event_name: { label: "Event Name / Topic" },
            event_location: { label: "Event Location", required: true, description: "Please include county" },
            public_link: { label: "Public URL/Link related to the event" },
            event_date: { type: "date" },
            start_time: { type: "time" },
            end_time: { label: "Expected End Time", type: "time" },
            support_requests: {
              label: "I am requesting:",
              required: true,
              // component: "autocomplete",
              multiple: true,
              component: "checkboxes",
              // type: "multiselect",
              enum: [
                "Pre-action legal consult with an attorney",
                "Anti-repression / KYR workshop",
                "Legal hotline",
                "Legal observers",
                "On call attorney and/or defense attorney in case of arrests",
                "Jail support info",
                "Post-arrest legal meeting",
              ],
            },
            notes: { multiline: true, label: "Anything else you would like us to know?" },
          },
        },
      ],
    },
  ],
};

export const debugValues = {
  contact_name: "Frodo Baggins",
  phone_number: "(625) 251-2923",
  email: "frodo@shire.com",
  organization: "Fellowship Of The Ring",
  event_name: "Mordor lockdown",
  public_link: "none",
  event_date: "2024-03-17",
  start_time: "08:00:00",
  end_time: "17:00:00",
  support_requests: ["Legal hotline", "Legal observers"],
  notes: "We need a wizard too",
  disclaimer: true,
};
