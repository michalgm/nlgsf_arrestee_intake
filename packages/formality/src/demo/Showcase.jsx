// Renders the showcase form; submitting shows the data that would be sent instead of sending it.
import { Alert, AlertTitle, Box, Button } from "@mui/material";
import * as React from "react";
import { compileForm } from "../core/index.js";
import { FormLayout, createMuiFields } from "../mui/index.js";
import { Formality } from "../react/index.js";
import { showcaseConfig } from "./showcaseConfig.js";

const components = createMuiFields();

export function Showcase({ layout = "wizard" }) {
  const form = React.useMemo(
    () => compileForm({ ...showcaseConfig, layout: { ...showcaseConfig.layout, type: layout } }, { strict: true }),
    [layout],
  );
  const [submitted, setSubmitted] = React.useState(null);
  const [key, setKey] = React.useState(0);

  if (submitted) {
    return (
      <Alert
        severity="success"
        action={<Button onClick={() => (setSubmitted(null), setKey((k) => k + 1))}>Again</Button>}
      >
        <AlertTitle>Would submit (nothing was sent)</AlertTitle>
        <Box component="pre" sx={{ m: 0, whiteSpace: "pre-wrap" }}>
          {JSON.stringify(submitted, null, 2)}
        </Box>
      </Alert>
    );
  }
  return (
    <Formality key={key} form={form} components={components} onSubmit={setSubmitted}>
      <FormLayout />
    </Formality>
  );
}
