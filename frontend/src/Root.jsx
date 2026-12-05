import { CssBaseline, useMediaQuery } from "@mui/material";
import { StyledEngineProvider, ThemeProvider } from "@mui/material/styles";
import { LocalizationProvider } from "@mui/x-date-pickers";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import React from "react";
import { ErrorBoundary } from "react-error-boundary";
import App from "./App";
import { createAppTheme, resolveMode } from "./theme";

// Light or dark follows the system setting (?theme=dark|light overrides it). noSsr reads it on the first render, so
// there's no flash of the wrong theme.
export default function Root() {
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)", { noSsr: true });
  const mode = resolveMode(window.location.search, prefersDark);
  const theme = React.useMemo(() => createAppTheme(mode), [mode]);
  return (
    <StyledEngineProvider injectFirst>
      <ThemeProvider theme={theme}>
        <CssBaseline enableColorScheme />
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <ErrorBoundary
            fallbackRender={({ error, resetErrorBoundary }) => (
              <div>
                <p>Something went wrong:</p>
                <pre>{error.message}</pre>
                <button onClick={resetErrorBoundary}>Try again</button>
              </div>
            )}
          >
            <App />
          </ErrorBoundary>
        </LocalizationProvider>
      </ThemeProvider>
    </StyledEngineProvider>
  );
}
