// MUI layouts for formality: <FormLayout> picks <Wizard> or <SinglePage> from the config's `layout`.
//
// Customizing: every layout takes `slots` (replace a part's component) and `slotProps` (props for a part).
// slotProps come from the config's layout.slotProps and from JSX, JSX winning; a value can also be a
// function of the part's state, e.g. step: ({ position, active }) => ({ ... }) (JSX only, not JSON).
// `sx` is combined with the defaults rather than replacing them.
//
// Slots:
//   Wizard and SinglePage: root, page, pageTitle, actions, submitButton
//   Wizard only: stepper, step, stepButton, backButton, nextButton
//   Every section: section, sectionTitle, sectionDescription, columns (the grid), column (column flow only)
//
// Spacing between fields comes from section.spacing / layout.spacing (fields themselves have no margin).
import { Box, Button, Stack, Step, StepButton, Stepper, Typography } from "@mui/material";
import { Markdown } from "./markdown.jsx";
import { Item, useFormality, useSubmit, useVisiblePages, useWizard } from "../react/index.js";

const resolve = (value, state) => (typeof value === "function" ? value(state) : value) ?? {};

// Merge a part's default props with its slotProps from config and JSX.
const useSlotProps = (slotProps = {}) => {
  const { form } = useFormality();
  const fromConfig = form.layout.slotProps;
  return (name, defaults = {}, state = {}) => {
    const a = resolve(fromConfig[name], state);
    const b = resolve(slotProps[name], state);
    const sx = [defaults.sx, a.sx, b.sx].flat().filter(Boolean);
    return { ...defaults, ...a, ...b, ...(sx.length && { sx }) };
  };
};

const useLabels = (labels) => ({ ...useFormality().form.layout.labels, ...labels });

export function Section({ section, slots = {}, slotProps = {} }) {
  const { form, state } = useFormality();
  const get = useSlotProps(slotProps);
  if (state.hiddenSections.has(section.id)) return null;
  const { breakpoint } = form.layout;
  const { spacing, columnCount } = section;
  const s = { section };
  const Root = slots.section ?? Box;
  const stack = (names) => (
    <Stack spacing={spacing}>
      {names.map((name) => (
        <Item key={name} name={name} />
      ))}
    </Stack>
  );
  const grid = (sx) => ({
    sx: {
      display: "grid",
      gridTemplateColumns: { xs: "minmax(0, 1fr)", [breakpoint]: `repeat(${columnCount}, minmax(0, 1fr))` },
      columnGap: 2,
      alignItems: "start",
      ...sx,
    },
  });

  let body;
  if (section.flow === "row") {
    // Left to right like a grid; full-width fields take a whole row in place.
    const full = new Set(section.full);
    body = (
      <Box {...get("columns", grid({ rowGap: spacing }), s)}>
        {section.items.map((name) => (
          <Item key={name} name={name} style={full.has(name) ? { gridColumn: "1 / -1" } : undefined} />
        ))}
      </Box>
    );
  } else if (columnCount > 1) {
    // Columns filled top to bottom, then full-width fields below.
    body = (
      <Stack spacing={spacing}>
        <Box {...get("columns", grid({ rowGap: spacing }), s)}>
          {section.columns.map((names, i) => (
            <Stack
              // eslint-disable-next-line @eslint-react/no-array-index-key
              key={i}
              spacing={spacing}
              data-formality-column={i + 1}
              {...get("column", {}, { ...s, column: i + 1 })}
            >
              {names.map((name) => (
                <Item key={name} name={name} />
              ))}
            </Stack>
          ))}
        </Box>
        {section.full.length > 0 && stack(section.full)}
      </Stack>
    );
  } else {
    body = stack(section.items);
  }

  return (
    <Root data-formality-section={section.id} {...get("section", { sx: { mb: 3 } }, s)}>
      {section.title && (
        <Typography variant="h6" component="h3" {...get("sectionTitle", { sx: { mt: 1 } }, s)}>
          {section.title}
        </Typography>
      )}
      {section.description && (
        <Typography variant="body2" color="text.secondary" component="div" {...get("sectionDescription", {}, s)}>
          <Markdown>{section.description}</Markdown>
        </Typography>
      )}
      {/* outlined labels sit above their box, so leave room under a title */}
      <Box sx={{ pt: section.title || section.description ? 2 : 1 }}>{body}</Box>
    </Root>
  );
}

const PageBody = ({ page, slots, slotProps }) =>
  page.sections.map((section) => <Section key={section.id} section={section} slots={slots} slotProps={slotProps} />);

export function Wizard({ slots = {}, slotProps = {}, labels, history }) {
  const { pages, active, isFirst, isLast, maxVisited, submitting, goTo, back, next, submit, pageHasErrors } = useWizard(
    { history },
  );
  const get = useSlotProps(slotProps);
  const text = useLabels(labels);
  if (!pages.length) return null;
  const page = pages[active];
  const Root = slots.root ?? Box;
  const BackButton = slots.backButton ?? Button;
  const NextButton = slots.nextButton ?? Button;
  const SubmitButton = slots.submitButton ?? Button;

  return (
    <Root {...get("root")}>
      {pages.length > 1 && (
        <Stepper activeStep={active} nonLinear {...get("stepper", { sx: { mb: 2 } })}>
          {pages.map((p, position) => {
            const s = { page: p, position, active: position === active };
            return (
              <Step
                key={p.index}
                completed={position < maxVisited && position !== active && !pageHasErrors(position)}
                {...get("step", {}, s)}
              >
                <StepButton
                  onClick={() => goTo(position)}
                  disabled={submitting || position > maxVisited}
                  {...get("stepButton", {}, s)}
                >
                  {p.title}
                </StepButton>
              </Step>
            );
          })}
        </Stepper>
      )}
      <Box data-formality-page={page.index} {...get("page", {}, { page })}>
        <PageBody page={page} slots={slots} slotProps={slotProps} />
      </Box>
      <Stack direction="row" spacing={2} justifyContent="end" {...get("actions", { sx: { my: 2 } })}>
        {!isFirst && (
          <BackButton variant="outlined" onClick={back} disabled={submitting} {...get("backButton")}>
            {text.back}
          </BackButton>
        )}
        {isLast ? (
          <SubmitButton
            variant="contained"
            onClick={submit}
            loading={submitting}
            loadingPosition="start"
            {...get("submitButton")}
          >
            {text.submit}
          </SubmitButton>
        ) : (
          <NextButton variant="contained" onClick={next} {...get("nextButton")}>
            {text.next}
          </NextButton>
        )}
      </Stack>
    </Root>
  );
}

export function SinglePage({ slots = {}, slotProps = {}, labels }) {
  const pages = useVisiblePages();
  const { submit, submitting } = useSubmit();
  const get = useSlotProps(slotProps);
  const text = useLabels(labels);
  const Root = slots.root ?? Box;
  const SubmitButton = slots.submitButton ?? Button;

  return (
    <Root {...get("root")}>
      {pages.map((page) => (
        <Box key={page.index} data-formality-page={page.index} {...get("page", {}, { page })}>
          {pages.length > 1 && (
            <Typography variant="h5" component="h2" {...get("pageTitle", { sx: { mt: 2, mb: 1 } }, { page })}>
              {page.title}
            </Typography>
          )}
          <PageBody page={page} slots={slots} slotProps={slotProps} />
        </Box>
      ))}
      <Stack direction="row" justifyContent="end" {...get("actions", { sx: { my: 2 } })}>
        <SubmitButton
          variant="contained"
          onClick={() => submit()}
          loading={submitting}
          loadingPosition="start"
          {...get("submitButton")}
        >
          {text.submit}
        </SubmitButton>
      </Stack>
    </Root>
  );
}

// Renders the layout the config asks for. Props are passed through to it.
export function FormLayout(props) {
  const { form } = useFormality();
  return form.layout.type === "wizard" ? <Wizard {...props} /> : <SinglePage {...props} />;
}
