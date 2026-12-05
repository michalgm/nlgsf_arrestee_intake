// Checks a form config's shape against configSchema (unknown keys, wrong types, ...). Uses Ajv, which generates code
// with new Function(), so this is for tests, dev tooling and servers only: it is deliberately NOT exported from
// core/index.js, so browser bundles (which run under a CSP without 'unsafe-eval') never include it.
//
// Returns a list of problems (empty when the config is fine). compileForm's own warnings (unknown fields in
// conditions, duplicate names, bad patterns, ...) are separate; check both for a full picture.
import Ajv from "ajv";
import { configSchema } from "./configSchema.js";

let validate;

export function checkConfig(config) {
  validate ??= new Ajv({ allErrors: true, strict: false }).compile(configSchema);
  if (validate(config)) return [];
  return validate.errors.map((e) =>
    e.keyword === "additionalProperties"
      ? `${e.instancePath || "config"}: unknown key "${e.params.additionalProperty}"`
      : `${e.instancePath || "config"}: ${e.message}`,
  );
}
