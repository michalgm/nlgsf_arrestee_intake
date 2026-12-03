import { afterEach, describe, expect, it, vi } from "vitest";
import { and, combine, isEmpty, isFilled, jsonLogic, resolveDate, test, toExpr, today, varsIn } from "./logic.js";

describe("isEmpty / isFilled", () => {
  it.each([undefined, null, "", []])("treats %j as empty", (v) => {
    expect(isEmpty(v)).toBe(true);
    expect(isFilled(v)).toBe(false);
  });

  it.each([0, false, "0", " ", [1], {}])("treats %j as filled", (v) => {
    expect(isFilled(v)).toBe(true);
  });
});

describe("today", () => {
  afterEach(() => vi.useRealTimers());

  it("uses the local date, not UTC", () => {
    vi.useFakeTimers();
    // 11:30pm local on Dec 2: in UTC this is already Dec 3 for anyone west of Greenwich.
    vi.setSystemTime(new Date(2026, 11, 2, 23, 30));
    expect(today()).toBe("2026-12-02");
  });

  it("resolveDate maps 'now' to today and passes other values through", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 5, 9, 0));
    expect(resolveDate("now")).toBe("2026-01-05");
    expect(resolveDate("2020-01-01")).toBe("2020-01-01");
  });
});

describe("toExpr", () => {
  it("turns a field name into a truthiness check", () => {
    expect(toExpr("lawyer_name")).toEqual({ "!!": { var: "lawyer_name" } });
  });

  it("passes JSON Logic through unchanged", () => {
    const expr = { "==": [{ var: "a" }, 1] };
    expect(toExpr(expr)).toBe(expr);
  });
});

describe("test", () => {
  it("evaluates with JSON Logic truthiness", () => {
    expect(test(toExpr("x"), { x: "hi" })).toBe(true);
    expect(test(toExpr("x"), { x: "" })).toBe(false);
    expect(test(toExpr("x"), {})).toBe(false);
    expect(test({ "<": [{ var: "d" }, "2024-01-01"] }, { d: "2023-12-31" })).toBe(true);
  });

  it("treats missing data as an empty object", () => {
    expect(test({ "!": { var: "x" } }, undefined)).toBe(true);
  });

  it("supports the extra filled / empty / today operations", () => {
    expect(test({ filled: { var: "x" } }, { x: false })).toBe(true);
    expect(test({ empty: { var: "x" } }, { x: "" })).toBe(true);
    expect(jsonLogic.apply({ today: [] })).toBe(today());
  });
});

describe("combine / and", () => {
  it("returns null when there is nothing to combine", () => {
    expect(combine(undefined, undefined)).toBeNull();
    expect(and(null, undefined)).toBeNull();
  });

  it("negates the second condition", () => {
    const expr = combine(undefined, "hidden");
    expect(test(expr, { hidden: true })).toBe(false);
    expect(test(expr, { hidden: false })).toBe(true);
  });

  it("requires both when both are given", () => {
    const expr = combine("a", "b");
    expect(test(expr, { a: true, b: false })).toBe(true);
    expect(test(expr, { a: true, b: true })).toBe(false);
    expect(test(expr, { a: false, b: false })).toBe(false);
  });

  it("and() returns a single expression as-is", () => {
    const e = toExpr("a");
    expect(and(null, e)).toBe(e);
  });
});

describe("varsIn", () => {
  it("collects field names from nested expressions", () => {
    const expr = { or: [{ var: "a" }, { and: [{ "!": { var: ["b", "default"] } }, { var: "c.nested" }] }] };
    expect(varsIn(expr).sort()).toEqual(["a", "b", "c"]);
  });

  it("ignores the whole-data var", () => {
    expect(varsIn({ var: "" })).toEqual([]);
  });
});
