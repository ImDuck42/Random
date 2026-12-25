import { formatError, summarizeSchema }              from "./errors.js";
import { matchPatterns, validateParams, parseQuery } from "./router.js";
import { ROUTES }                                    from "./routes/index.js";

function stripBase(pathname, base) {
  if (base && pathname.toLowerCase().startsWith(base.toLowerCase())) {
    return pathname.slice(base.length) || "/";
  }
  return pathname;
}

export async function run(base = "") {
  const ctx = {
    where:    "boot",
    given:    location.pathname + location.search,
    expected: null,
    allowed:  null,
  };

  try {
    const url     = new URL(location.href);
    const path    = stripBase(url.pathname, base);
    const [rawKey = "", ...segments] = path.split("/").filter(Boolean);
    const key     = rawKey.toLowerCase();

    ctx.where    = "route";
    ctx.given    = key || null;
    ctx.expected = "registered route key";
    ctx.allowed  = Object.keys(ROUTES);

    const loadRoute = ROUTES[key];
    if (!loadRoute) {
      throw new Error(key ? `Unknown route "${key}"` : "No route key provided in URL");
    }

    ctx.where                = `module(${key})`;
    ctx.expected             = "valid route module";
    const { schema, handle } = await loadRoute();

    const { pattern, params: rawParams } = matchPatterns(segments,      schema.patterns, ctx);
    const params                         = validateParams(rawParams,    schema.params,   ctx);
    const query                          = parseQuery(url.searchParams, schema.query,    ctx);

    ctx.where    = `handler(${key})`;
    ctx.given    = { pattern, params, query };
    ctx.expected = "valid response from handler";
    ctx.allowed  = summarizeSchema(schema);

    return await handle({ key, pattern, params, query, url });
  } catch (err) {
    return formatError(err, ctx);
  }
}