// @vitest-environment jsdom
import { LocalizationProvider } from "@mui/x-date-pickers";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compileForm } from "../core/index.js";
import { Formality } from "../react";
import { FormLayout, createMuiFields } from ".";

const renderForm = (fields) => {
  const form = compileForm({ pages: [{ sections: [{ fields }] }] });
  render(
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Formality form={form} components={createMuiFields()} onSubmit={vi.fn()}>
        <FormLayout />
      </Formality>
    </LocalizationProvider>,
  );
};

describe("date and time pickers", () => {
  afterEach(() => vi.restoreAllMocks());

  it("render without React warnings (a TimePicker must not get minDate/maxDate)", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    renderForm({
      court_date: { type: "date", min: "2020-01-01", max: "now" },
      court_time: { type: "time", min: "2020-01-01", max: "now" },
    });
    expect(screen.getAllByRole("group").length).toBeGreaterThan(0);
    expect(consoleError).not.toHaveBeenCalled();
  });
});
