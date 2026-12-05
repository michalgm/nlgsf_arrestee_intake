// MUI field components for formality. Each gets { name, field, disabled, required, error } from <Field>
// and connects to react-hook-form with useController. `field.props` from the config is spread last onto
// the main MUI component, so any MUI prop can be set from config.
// Fields have no outer margin: spacing between them belongs to the layout (see layout.jsx).
import {
  Alert,
  AlertTitle,
  Autocomplete,
  Box,
  Checkbox,
  Divider,
  FormControl,
  FormControlLabel,
  FormGroup,
  FormHelperText,
  FormLabel,
  TextField,
  Typography,
} from "@mui/material";
import { DatePicker, TimePicker } from "@mui/x-date-pickers";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import * as React from "react";
import { useController } from "react-hook-form";
import { INVALID } from "../core/index.js";
import { Markdown } from "./markdown.jsx";

dayjs.extend(customParseFormat);

// Descriptions are inline markdown (helper text is a <p>, so no paragraphs or lists).
const helper = (error, field) => error || (field.description ? <Markdown inline>{field.description}</Markdown> : null);

const TextInput = ({ name, field, disabled, required, error }) => {
  const { field: input } = useController({ name });
  const multiline = field.component === "textarea";
  const isNumber = field.component === "number";
  return (
    <TextField
      fullWidth
      label={field.label}
      required={required}
      disabled={disabled}
      error={!!error}
      helperText={helper(error, field)}
      name={input.name}
      value={input.value ?? ""}
      onChange={(e) => {
        const v = e.target.value;
        input.onChange(isNumber ? (v === "" ? undefined : Number(v)) : v);
      }}
      onBlur={input.onBlur}
      inputRef={input.ref}
      {...(multiline && { multiline: true, minRows: 4 })}
      {...(isNumber && { type: "number" })}
      {...field.props}
    />
  );
};

const SelectInput = ({ name, field, disabled, required, error }) => {
  const { field: input } = useController({ name });
  const options = field.options ?? [];
  const { multiple } = field;
  // multiple: the value is a list of option values; otherwise one value (or none)
  const selected = multiple
    ? options.filter((o) => Array.isArray(input.value) && input.value.includes(o.value))
    : (options.find((o) => o.value === input.value) ?? null);
  // props go to the Autocomplete; props.slotProps.textField to the TextField inside it (same as the pickers).
  const { slotProps: { textField: textFieldProps, ...slotProps } = {}, ...props } = field.props;
  return (
    <Autocomplete
      options={options}
      value={selected}
      multiple={multiple}
      {...(multiple && { filterSelectedOptions: true, disableCloseOnSelect: true })}
      onChange={(_e, chosen) =>
        input.onChange(multiple ? chosen.map((o) => o.value) : chosen ? chosen.value : undefined)
      }
      onBlur={input.onBlur}
      disabled={disabled}
      autoHighlight
      isOptionEqualToValue={(o, v) => o.value === v.value}
      getOptionLabel={(o) => o.label}
      renderInput={(params) => (
        <TextField
          {...params}
          label={field.label}
          required={required}
          error={!!error}
          helperText={helper(error, field)}
          inputRef={input.ref}
          {...textFieldProps}
        />
      )}
      {...props}
      {...(Object.keys(slotProps).length && { slotProps })}
    />
  );
};

const CheckboxInput = ({ name, field, disabled, required, error }) => {
  const { field: input } = useController({ name });
  return (
    <FormControl error={!!error} disabled={disabled} required={required}>
      <FormControlLabel
        label={<Markdown inline>{field.label}</Markdown>} // e.g. "I agree to the [privacy policy](…)"
        control={
          <Checkbox
            name={input.name}
            checked={!!input.value}
            onChange={(e) => input.onChange(e.target.checked)}
            onBlur={input.onBlur}
            inputRef={input.ref}
            {...field.props}
          />
        }
      />
      {(error || field.description) && <FormHelperText>{helper(error, field)}</FormHelperText>}
    </FormControl>
  );
};

// A group of checkboxes for a `multiple` enum field: the value is the list of checked options' values, kept in
// the order the options are defined. `field.props` goes on the FormGroup (e.g. `row: true` to lay them out in a row).
const CheckboxGroupInput = ({ name, field, disabled, required, error }) => {
  const { field: input } = useController({ name });
  const options = field.options ?? [];
  const checked = Array.isArray(input.value) ? input.value : [];
  const toggle = (value, on) =>
    input.onChange(options.map((o) => o.value).filter((v) => (v === value ? on : checked.includes(v))));
  const { sx, ...props } = field.props ?? {};
  return (
    <FormControl component="fieldset" error={!!error} disabled={disabled} required={required}>
      <FormLabel component="legend">{field.label}</FormLabel>
      <FormGroup onBlur={input.onBlur} sx={{ ml: 5, ...sx }} {...props}>
        {options.map((o, i) => (
          <FormControlLabel
            key={String(o.value)}
            label={o.label}
            control={
              <Checkbox
                checked={checked.includes(o.value)}
                onChange={(e) => toggle(o.value, e.target.checked)}
                inputRef={i === 0 ? input.ref : undefined}
              />
            }
          />
        ))}
      </FormGroup>
      {(error || field.description) && <FormHelperText>{helper(error, field)}</FormHelperText>}
    </FormControl>
  );
};

// Date and time pickers store strings in `saveFormat`. While the user is mid-typing (or typed something
// invalid) we store INVALID, and keep the picker's own dayjs object so its typed text isn't reset.
// Only date pickers take minDate/maxDate (a TimePicker passes unknown props on to the DOM).
const makePicker = (Picker, { format, saveFormat, dateBounds = false }) =>
  function PickerInput({ name, field, disabled, required, error }) {
    const { field: input } = useController({ name });
    const lastRef = React.useRef(null);
    let value = null;
    if (input.value === INVALID) value = lastRef.current;
    else if (input.value) value = dayjs(input.value, saveFormat, true);
    const bound = (v) => (v != null && typeof v === "string" ? dayjs(v, "YYYY-MM-DD") : undefined);
    const { slotProps, ...props } = field.props;
    return (
      <Picker
        label={field.label}
        format={format}
        value={value}
        onChange={(d) => {
          lastRef.current = d;
          input.onChange(d == null ? undefined : d.isValid() ? d.format(saveFormat) : INVALID);
        }}
        disabled={disabled}
        {...(dateBounds && { minDate: bound(field.min), maxDate: bound(field.max) })}
        inputRef={input.ref}
        slotProps={{
          ...slotProps,
          textField: {
            fullWidth: true,
            required,
            error: !!error,
            helperText: helper(error, field),
            onBlur: input.onBlur,
            ...slotProps?.textField,
          },
        }}
        {...props}
      />
    );
  };

// Display elements (entries with `display`). Each gets { name, element }; `element.props` goes on the MUI component.
// Text is markdown (see markdown.jsx); alert titles are inline markdown.
const AlertElement = ({ element }) => (
  <Alert severity={element.severity} {...element.props}>
    {element.title && (
      <AlertTitle>
        <Markdown inline>{element.title}</Markdown>
      </AlertTitle>
    )}
    <Markdown>{element.text}</Markdown>
  </Alert>
);

const ParagraphElement = ({ element }) => (
  <Typography variant="body1" component="div" {...element.props}>
    <Markdown>{element.text}</Markdown>
  </Typography>
);

const DividerElement = ({ element }) => <Divider {...element.props} />;

const ImageElement = ({ element }) => (
  <Box
    component="img"
    src={element.src}
    alt={element.alt ?? ""}
    {...element.props}
    sx={[{ display: "block", maxWidth: "100%", height: "auto" }, element.props.sx].flat().filter(Boolean)}
  />
);

/**
 * Builds the MUI component map: field components plus the display elements (alert, divider, paragraph, image). Options:
 *   dateFormat / dateSaveFormat  shown / stored date format (default "MM/DD/YYYY" / "YYYY-MM-DD")
 *   timeFormat / timeSaveFormat  shown / stored time format (default "hh:mm A" / "HH:mm")
 * Stored dates must stay "YYYY-MM-DD" for min/max/"now" and date comparisons in conditions to work.
 */
export function createMuiFields({
  dateFormat = "MM/DD/YYYY",
  dateSaveFormat = "YYYY-MM-DD",
  timeFormat = "hh:mm A",
  timeSaveFormat = "HH:mm",
} = {}) {
  return {
    text: TextInput,
    textarea: TextInput,
    number: TextInput,
    select: SelectInput,
    checkbox: CheckboxInput,
    checkboxes: CheckboxGroupInput,
    date: makePicker(DatePicker, {
      dateBounds: true,
      format: dateFormat,
      saveFormat: dateSaveFormat,
    }),
    time: makePicker(TimePicker, {
      format: timeFormat,
      saveFormat: timeSaveFormat,
    }),
    alert: AlertElement,
    divider: DividerElement,
    paragraph: ParagraphElement,
    image: ImageElement,
  };
}
