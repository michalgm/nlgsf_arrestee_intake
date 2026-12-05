import { createTheme } from "@mui/material/styles";

// Light and dark palettes. Dark uses lighter tints of the brand colours: #01579b is too dark to read on a dark page.
const palettes = {
  light: {
    primary: { main: "#01579b" },
    secondary: { main: "#9c27b0" },
    background: { default: "#f7f7f7" },
  },
  dark: {
    primary: { main: "#1976d2" },
    secondary: { main: "#9c27b0" },
  },
};

export const createAppTheme = (mode) => createTheme({ palette: { mode, ...palettes[mode] } });

// The system setting, unless ?theme=dark or ?theme=light says otherwise (handy for testing; anything else is ignored).
export const resolveMode = (search, prefersDark) => {
  const asked = new URLSearchParams(search).get("theme");
  if (asked === "dark" || asked === "light") return asked;
  return prefersDark ? "dark" : "light";
};
