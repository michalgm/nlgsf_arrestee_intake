import "./App.css";

import { Alert, AlertTitle, Box, CircularProgress, Container, Paper, Snackbar, Typography } from "@mui/material";
import axios from "axios";
import * as React from "react";
import { createCaptcha } from "./captcha";
import { loadForm } from "./config";
import { createSealer } from "./encryption";
import { compileForm } from "@memoryhole/formality/core";
import { Showcase } from "@memoryhole/formality/demo";
import { FormLayout, Markdown, createMuiFields } from "@memoryhole/formality/mui";
import { Formality } from "@memoryhole/formality/react";

// URL flags: ?form=<file name> picks a form (npm run dev only: the server serves one form), ?debug=1 prefills test
// data, ?nosubmit=1 skips the POST, ?showcase[=single] shows the formality demo.
const urlParams = new URLSearchParams(window.location.search);

const fields = createMuiFields({ timeSaveFormat: "hh:mm A" });

const errorMessage = (e) => (e?.response?.data?.error ? e.response.data.error : (e?.message ?? String(e)));

// Fetches the form and its settings, compiles it, and sets up encryption and the captcha if the server asks for them.
function useLoadedForm(id) {
  const [state, setState] = React.useState({ status: "loading" });
  React.useEffect(() => {
    let cancelled = false;
    let ready;
    (async () => {
      const loaded = await loadForm(id);
      const { encryption, captcha } = loaded.settings;
      if (captcha) {
        // Self-hosted solver WASM (CAPTCHA_ASSETS_URL on the server). The widget fetches its WASM as soon as its
        // module loads, so these must be set before importing it. (Also: no widget download when captcha is off.)
        if (captcha.wasmUrl) window.CAP_CUSTOM_WASM_URL = captcha.wasmUrl;
        if (captcha.hashwxUrl) window.CAP_CUSTOM_HASHWX_URL = captcha.hashwxUrl;
        await import("cap-widget");
      }
      const result = {
        status: "ready",
        id: loaded.id,
        version: loaded.version,
        form: compileForm(loaded.config),
        components: fields,
        sealer: encryption ? await createSealer(encryption) : null,
        defaultValues: urlParams.get("debug") ? loaded.debugValues : undefined,
        // npm run dev: loaded from the module; keeps the success text (the server would normally return it)
        local: loaded.local ? { success: loaded.config.success } : null,
      };
      // Last: it attaches a hidden widget to the page, which nothing would remove if a step above failed.
      result.captcha = captcha ? createCaptcha(captcha) : null;
      return result;
    })().then(
      (result) => {
        ready = result;
        if (cancelled) result.captcha?.destroy();
        else setState(result);
      },
      (e) => {
        console.error("Loading the form failed", e);
        const message = e?.permanent ? e.message : `${e?.message ?? e}. Please try reloading the page.`;
        if (!cancelled) setState({ status: "error", message });
      },
    );
    return () => {
      cancelled = true;
      ready?.captcha?.destroy(); // its hidden widget lives outside React
    };
  }, [id]);
  return state;
}

function ArresteeForm() {
  const loaded = useLoadedForm(urlParams.get("form") ?? undefined);
  const [error, setError] = React.useState(null);
  const [success, setSuccess] = React.useState(null);

  // Formality shows a spinner on the Submit button while this runs.
  const submit = React.useCallback(
    async (data) => {
      setError(null);
      try {
        // Solved now, after validation passed: a fresh single-use token for every attempt.
        const token = loaded.captcha ? await loaded.captcha.token() : undefined;
        const meta = { formId: loaded.id, formVersion: loaded.version };
        // Encrypted: the payload (with the form id/version inside) is sealed; otherwise the values go as-is.
        const body = loaded.sealer
          ? { ...meta, token, envelope: loaded.sealer.seal({ ...meta, submittedAt: new Date().toISOString(), data }) }
          : { ...meta, token, data };
        if (loaded.local) {
          // npm run dev: the form came from the module, not the server, so there's nowhere to send it.
          console.info("Local dev form: not sent.", body);
          const { title = "Not sent", message = "" } = loaded.local.success ?? {};
          setSuccess({
            title,
            message: `${message}\n\n_Local dev mode (\`npm run dev\`): nothing was sent. The data is in the console._`,
          });
        } else if (!urlParams.get("nosubmit")) {
          const response = await axios.post("/submit", body);
          setSuccess(response.data);
        }
      } catch (e) {
        console.error(e);
        setError(errorMessage(e));
      }
    },
    [loaded],
  );

  // The page title comes from the form config.
  const title = loaded.form?.title;
  React.useEffect(() => {
    if (title) document.title = title;
  }, [title]);

  if (success) {
    return (
      <>
        <FormHeader title={title} />
        <Alert severity="success">
          <AlertTitle>{success.title}</AlertTitle>
          <Markdown>{success.message}</Markdown>
        </Alert>
      </>
    );
  }

  if (loaded.status === "loading") {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress aria-label="Loading the form" />
      </Box>
    );
  }

  if (loaded.status === "error") {
    return (
      <Alert severity="error">
        <AlertTitle>The form could not be loaded</AlertTitle>
        {loaded.message}
      </Alert>
    );
  }

  return (
    <>
      <FormHeader title={title} />
      <Snackbar
        open={Boolean(error)}
        onClose={() => setError(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert severity="error" onClose={() => setError(null)}>
          <AlertTitle>An error occurred while submitting the form:</AlertTitle>
          {error}
        </Alert>
      </Snackbar>
      {loaded.form.intro.length > 0 && (
        <Alert severity="info" icon={false} sx={{ mb: 2 }}>
          <Typography variant="subtitle1" component="div">
            <Markdown>{loaded.form.intro}</Markdown>
          </Typography>
        </Alert>
      )}
      <Formality
        form={loaded.form}
        components={loaded.components}
        defaultValues={loaded.defaultValues}
        onSubmit={submit}
      >
        <FormLayout />
      </Formality>
    </>
  );
}

function FormHeader({ title }) {
  if (!title) return null;
  return (
    <Box sx={{ bgcolor: "primary.main", color: "primary.contrastText", p: 2, mb: 4 }}>
      <Typography variant="h4" component="h1" align="center">
        {title}
      </Typography>
    </Box>
  );
}

export default function App() {
  return (
    <Container maxWidth="md">
      <Paper sx={{ p: 2.5 }}>
        {urlParams.has("showcase") ? (
          <>
            <FormHeader title="formality showcase" />
            <Showcase layout={urlParams.get("showcase") === "single" ? "single" : "wizard"} />
          </>
        ) : (
          <ArresteeForm />
        )}
      </Paper>
    </Container>
  );
}
