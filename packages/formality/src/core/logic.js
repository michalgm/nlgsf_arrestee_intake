// JSON Logic setup and helpers. No React or UI dependencies.
import jsonLogic from "json-logic-js";

export const isEmpty = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
export const isFilled = (v) => !isEmpty(v);

// Local date as YYYY-MM-DD (toISOString would give the UTC date, which is "tomorrow" in the evening in the US).
export const today = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const resolveDate = (d) => (d === "now" ? today() : d);

// Extra operations available in every condition. Keep these side-effect free: conditions may be user-authored.
jsonLogic.add_operation("empty", isEmpty);
jsonLogic.add_operation("filled", isFilled);
jsonLogic.add_operation("today", today);

// A condition is a JSON Logic expression, or a field name as shorthand for "that field is truthy".
export const toExpr = (cond) => (typeof cond === "string" ? { "!!": { var: cond } } : cond);

export const test = (expr, data) => jsonLogic.truthy(jsonLogic.apply(expr, data ?? {}));

// Combine a positive and a negative condition (showIf/hideIf, enableIf/disableIf) into one expression, or null.
export const combine = (positive, negative) => {
  const parts = [positive != null && toExpr(positive), negative != null && { "!": toExpr(negative) }].filter(Boolean);
  if (!parts.length) return null;
  return parts.length === 1 ? parts[0] : { and: parts };
};

export const and = (...exprs) => {
  const parts = exprs.filter((e) => e != null);
  if (!parts.length) return null;
  return parts.length === 1 ? parts[0] : { and: parts };
};

// Every field name an expression reads (first path segment of each `var`).
export const varsIn = (expr) => {
  if (Array.isArray(expr)) return expr.flatMap(varsIn);
  if (!expr || typeof expr !== "object") return [];
  return Object.entries(expr).flatMap(([op, args]) => {
    if (op !== "var") return varsIn(args);
    const name = Array.isArray(args) ? args[0] : args;
    return typeof name === "string" && name !== "" ? [name.split(".")[0]] : [];
  });
};

export { jsonLogic };
