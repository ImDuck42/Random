export function describeExpected(rule) {
  if (!rule) return null;
  if (rule.enum)               return `one of ${rule.enum.length} allowed values`;
  if (rule.type === "boolean") return "boolean";
  if (rule.type === "number")  return rule.integer  ? "integer" : "number";
  if (rule.match)              return `${rule.type ?? "string"} matching pattern`;
  return rule.type ?? "string";
}

export function describeAllowed(rule) {
  if (!rule)                   return null;
  if (rule.enum)               return rule.enum;
  if (rule.type === "boolean") return ["true", "false", "1", "0"];
  if (rule.match)              return `/${rule.match.source}/${rule.match.flags}`;
  if (rule.type === "number") {
    const bounds = {};
    if (rule.min !== undefined) bounds.min = rule.min;
    if (rule.max !== undefined) bounds.max = rule.max;
    return Object.keys(bounds).length ? bounds : "finite number";
  }
  return rule.type ?? "any";
}

export function summarizeSchema(schema) {
  const mapRules = (rules = {}) =>
    Object.fromEntries(Object.entries(rules).map(([k, r]) => [k, describeAllowed(r)]));

  return {
    patterns: schema.patterns ?? [],
    params:   mapRules(schema.params),
    query:    mapRules(schema.query),
  };
}

function inferCode(err, ctx) {
  if (typeof err?.code === "string")                              return err.code;
  if (err?.name === "TimeoutError" || err?.name === "AbortError") return "TIMEOUT";
  if (ctx.where === "route")                                      return ctx.given ? "UNKNOWN_ROUTE" : "MISSING_ROUTE";
  if (ctx.where?.startsWith("module("))                           return "MODULE_LOAD_ERROR";
  if (ctx.where === "path")                                       return "PATH_MISMATCH";
  if (ctx.where?.startsWith("params."))                           return "INVALID_PARAM";
  if (ctx.where?.startsWith("query.")) {
    if (ctx.expected === "known query parameter") return "UNKNOWN_QUERY";
    return ctx.given === null ? "MISSING_QUERY" : "INVALID_QUERY";
  }
  if (ctx.where?.startsWith("handler(")) {
    if (/^HTTP\s+\d+/i.test(err?.message)) return "UPSTREAM_HTTP";
    if (/^API error/i.test(err?.message))  return "UPSTREAM_API";
    return "HANDLER_ERROR";
  }
  return "INTERNAL_ERROR";
}

export function formatError(err, ctx = {}) {
  return {
    ok: false,
    error: {
      code: inferCode(err, ctx),
      message:  err?.message ?? String(err),
      where:    ctx.where    ?? "unknown",
      given:    ctx.given    ?? null,
      expected: ctx.expected ?? null,
      allowed:  ctx.allowed  ?? null,
    },
  };
}