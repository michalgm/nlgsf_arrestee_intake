import { describe, expect, it } from "vitest";
import { createAppTheme, resolveMode } from "./theme";

describe("resolveMode", () => {
  it("follows the system setting", () => {
    expect(resolveMode("", false)).toBe("light");
    expect(resolveMode("", true)).toBe("dark");
    expect(resolveMode("?form=intake", true)).toBe("dark");
  });

  it("lets ?theme override it, and ignores other values", () => {
    expect(resolveMode("?theme=dark", false)).toBe("dark");
    expect(resolveMode("?theme=light", true)).toBe("light");
    expect(resolveMode("?theme=purple", true)).toBe("dark");
  });
});

describe("createAppTheme", () => {
  it("builds a theme per mode, with a lighter primary in dark mode", () => {
    const light = createAppTheme("light");
    const dark = createAppTheme("dark");
    expect(light.palette.mode).toBe("light");
    expect(dark.palette.mode).toBe("dark");
    expect(dark.palette.primary.main).not.toBe(light.palette.primary.main);
  });
});
