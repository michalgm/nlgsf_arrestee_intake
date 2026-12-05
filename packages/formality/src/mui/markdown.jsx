// Markdown in config text (element text, descriptions, checkbox labels), rendered with MUI components.
//
// - Raw HTML in the source is not parsed (it shows as text), and markdown-to-jsx's sanitizer drops javascript: and
//   similar URLs, so config text can't inject markup or script.
// - Links open in a new tab: following one in the same tab would throw away a half-filled form.
// - Headings are toned down to sizes that fit inside a form.
import { Box, Link, Typography } from "@mui/material";
import { compiler } from "markdown-to-jsx/react";
import * as React from "react";

const Paragraph = ({ children }) => (
  <Typography variant="inherit" component="p" sx={{ m: 0, "&:not(:last-child)": { mb: 1 } }}>
    {children}
  </Typography>
);

const heading = (variant) =>
  function Heading({ children, id }) {
    return (
      <Typography variant={variant} id={id} sx={{ mt: 1, mb: 0.5, "&:first-child": { mt: 0 } }}>
        {children}
      </Typography>
    );
  };

const list = (component) =>
  function List({ children, start }) {
    return (
      <Box component={component} start={start} sx={{ m: 0, pl: 3, "&:not(:last-child)": { mb: 1 } }}>
        {children}
      </Box>
    );
  };

const ExternalLink = ({ children, href, title }) => (
  <Link href={href} title={title} target="_blank" rel="noopener noreferrer">
    {children}
  </Link>
);

const overrides = {
  p: Paragraph,
  a: ExternalLink,
  h1: heading("h6"),
  h2: heading("h6"),
  h3: heading("subtitle1"),
  h4: heading("subtitle2"),
  h5: heading("subtitle2"),
  h6: heading("subtitle2"),
  ul: list("ul"),
  ol: list("ol"),
};

const blockOptions = { overrides, disableParsingRawHTML: true, forceBlock: true, wrapper: React.Fragment };
const inlineOptions = { overrides, disableParsingRawHTML: true, forceInline: true, wrapper: React.Fragment };

/**
 * Renders markdown text. `inline` allows only inline markup (bold, italic, links, code), for places that must
 * not contain paragraphs, such as helper text and labels. `children` is a string or a list of paragraphs.
 */
export function Markdown({ children, inline = false }) {
  const source = [].concat(children ?? []).join("\n\n");
  return React.useMemo(
    () => (source ? compiler(source, inline ? inlineOptions : blockOptions) : null),
    [source, inline],
  );
}
