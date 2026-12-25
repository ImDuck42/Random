import { describeAllowed, describeExpected } from "./errors.js";

export function matchPatterns(segments, patterns, ctx) {
  ctx.where    = "path";
  ctx.given    = segments.join("/") || null;
  ctx.expected = "path matching a route pattern";
  ctx.allowed  = patterns;

  for (const pattern of patterns) {
    const parts = pattern.split("/").filter(Boolean);
    if (parts.length !== segments.length) continue;

    const params = {};
    let matched = true;

    for (let i = 0; i < parts.length; i++) {
      if (parts[i].startsWith(":")) {
        params[parts[i].slice(1)] = decodeURIComponent(segments[i]);
      } else if (parts[i].toLowerCase() !== segments[i].toLowerCase()) {
        matched = false;
        break;
      }
    }

    if (matched) return { pattern, params };
  }

  throw new Error("Path does not match any pattern");
}

function coerceValue(raw, rule, field) {
  if (rule?.enum && !rule.enum.includes(raw)) {
    throw new Error(`Invalid ${field}`);
  }
  if (rule?.match && !rule.match.test(raw)) {
    throw new Error(`Invalid ${field}`);
  }
  if (rule?.type === "boolean") {
    const lower = raw.toLowerCase();
    if (!["true", "false", "1", "0", ""].includes(lower)) {
      throw new Error(`Invalid ${field}`);
    }
    return lower === "" || lower === "1" || lower === "true";
  }
  if (rule?.type === "number") {
    const num = Number(raw);
    if (!Number.isFinite(num) || (rule.integer && !Number.isInteger(num))) {
      throw new Error(`Invalid ${field}`);
    }
    if ((rule.min !== undefined && num < rule.min) || (rule.max !== undefined && num > rule.max)) {
      throw new Error(`Invalid ${field}`);
    }
    return num;
  }
  return raw;
}

export function validateParams(params, rules = {}, ctx) {
  const out = {};

  for (const [name, value] of Object.entries(params)) {
    const rule   = rules[name];
    ctx.where    = `params.${name}`;
    ctx.given    = value;
    ctx.expected = describeExpected(rule);
    ctx.allowed  = describeAllowed(rule);
    out[name]    = coerceValue(value, rule, ctx.where);
  }

  return out;
}

export function parseQuery(searchParams, rules = {}, ctx) {
  for (const [name, raw] of searchParams.entries()) {
    if (!(name in rules)) {
      ctx.where    = `query.${name}`;
      ctx.given    = raw;
      ctx.expected = "known query parameter";
      ctx.allowed  = Object.keys(rules);
      throw new Error(`Unknown query parameter "${name}"`);
    }
  }

  const out = {};

  for (const [name, rule] of Object.entries(rules)) {
    ctx.where    = `query.${name}`;
    ctx.expected = describeExpected(rule);
    ctx.allowed  = describeAllowed(rule);

    if (!searchParams.has(name)) {
      ctx.given = null;
      if (rule.required) throw new Error(`Missing ${ctx.where}`);
      out[name] = rule.default ?? null;
      continue;
    }

    const raw = searchParams.get(name);
    ctx.given = raw;
    out[name] = coerceValue(raw, rule, ctx.where);
  }

  return out;
}