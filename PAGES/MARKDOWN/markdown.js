class MD {
  static ansi       = /(?:\u001b|\\(?:u001b|x1b|e))\[[\d;]*m/i
  static scheme     = "(?!(?:javascript|data|vbscript):)[a-z][a-z\\d+.-]*:"
  static autoScheme = "(?<![a-z\\d+.-]|[a-z\\d]_)" + MD.scheme + "(?!:|[.,!?;*~|_]*(?:[\\s<>\"'\\])]|$))"

  // Spans which never close a ** __ ~~ || pair
  static opaque = new RegExp(
    "```[\\s\\S]*?```|(`+)(?!`)[\\s\\S]*?(?<!`)\\1(?!`)|\\\\[^\\n]|" + MD.autoScheme + "[^\\s<>\"'|*~]*[^\\s<>\"'|*~_.,!?;:]", "gi"
  )

  static maskedPattern = new RegExp(
    `\\[([^\\]]+)\\]\\((?:<(${MD.scheme}[^\\s)"]+?)>|(${MD.scheme}(?:[^\\s()"]|\\([^\\s()"]*\\))+))\\)`, "i"
  )

  static wordPattern       = /[a-z\d]+/i
  static anglePattern      = new RegExp(`<(${MD.scheme}[^\\s"<>]+)>`, "i")
  static barePattern       = new RegExp(`${MD.autoScheme}[^\\s<>"'\\])\\\\\\u001b]+`, "i")
  static underscorePattern = new RegExp(`(?:(?<!\\w)|(?<=${MD.ansi.source}))_(.+?)_(?!\\w)`, "i")

  static hoistPattern = (() => {
    const wrapper = `(?:${MD.ansi.source}|\\*{1,3}(?!\\*)|_{1,3}(?!_)|~~|\\|\\|)`
    const item    = "(?:[-*]|\\d+\\.) "
    const marker  = `${item}|-# (?:> |${item})?|> |#{1,3} `
    return new RegExp(`^([ \\t]*)(${wrapper}+)(${marker}|>>> ?)(.+)$`, "gim")
  })()

  static formatters = {}
  static compiled   = new Map()
  static entities   = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }

  static ansiColors = {
    30: "#4f545c", 31: "#dc322f", 32: "#859900", 33: "#b58900",
    34: "#268bd2", 35: "#d33682", 36: "#2aa198", 37: "#ffffff",
    40: "#002b36", 41: "#cb4b16", 42: "#586e75", 43: "#657b83",
    44: "#839496", 45: "#6c71c4", 46: "#93a1a1", 47: "#fdf6e3"
  }

  static timestampStyles = {
    t: { timeStyle: "short"  },
    T: { timeStyle: "medium" },
    d: { dateStyle: "short"  },
    D: { dateStyle: "long"   },
    f: { dateStyle: "long",  timeStyle: "short"  },
    F: { dateStyle: "full",  timeStyle: "short"  },
    s: { dateStyle: "short", timeStyle: "short"  },
    S: { dateStyle: "short", timeStyle: "medium" }
  }

  static relativeUnits = [
    ["year",   31536000],
    ["month",  2592000],
    ["day",    86400],
    ["hour",   3600],
    ["minute", 60],
    ["second", 1]
  ]


  /* ========================= CODE ========================= */
  static codeBlock = function isCodeBlock(at) {
    const found = at.match(/\n?```(?:([\w-]*)\n)?([\s\S]*?)\n?```\n?/)
    if (!found) return false

    const lang = found[1] || ""
    const ansi = lang.toLowerCase() === "ansi"
    return {
      size: found[0].length,
      body: found[2],
      raw : true,
      html: inner => ansi
        ? `<pre><code class="lang-ansi">${MD.paint(MD.markAnsi(inner))}</code></pre>`
        : `<pre><code${lang ? ` class="lang-${lang}"` : ""}>${inner}</code></pre>`
    }
  }

  static inlineCode = function isInlineCode(at) {
    const found = at.match(/(`+)(?!`)([\s\S]*?)(?<!`)\1(?!`)/)
    if (!found) return false

    const [whole, ticks, code] = found
    const padded               = ticks.length > 1 && code.startsWith(" ") && code.endsWith(" ") && code.trim()
    return {
      size: whole.length,
      body: padded ? code.slice(1, -1) : code,
      raw : true,
      html: inner => `<code>${inner}</code>`
    }
  }


  /* ========================= SINGLE TOKENS ========================= */
  static ansiCode = function isAnsiCode(at) {
    const found = at.match(MD.ansi)
    return found && { size: found[0].length, html: () => MD.markAnsi(found[0]) }
  }

  static escaped = function isEscaped(at) {
    const found = at.match(/\\([\\*_~|`#<>&[\]()!:\-.])/)
    return found && { size: 2, html: () => MD.escape(found[1]) }
  }

  static timestamp = function isTimestamp(at) {
    const found = at.match(/<t:(-?\d+)(?::([tTdDfFsSR]))?>/)
    if (!found) return false

    const rendered = MD.formatTimestamp(Number(found[1]), found[2])
    return rendered && { size: found[0].length, html: () => rendered }
  }


  /* ========================= LINKS ========================= */
  static link = function isLink(at) {
    // Inside code only bare URLs link
    const masked = !at.raw && at.match(MD.maskedPattern)
    if (masked) {
      return {
        size: masked[0].length,
        body: masked[1],
        html: inner => MD.anchor(masked[2] || masked[3], inner)
      }
    }

    const angle = !at.raw && at.match(MD.anglePattern)
    if (angle) return { size: angle[0].length, html: () => MD.anchor(angle[1], MD.escape(angle[1])) }

    const bare = at.match(MD.barePattern)
    if (!bare) return false

    // A trailing _ belongs to the surrounding italics if the line opened one
    const trailing = at.linePrefix.includes("_") ? /[.,!?;:*~|_]+$/ : /[.,!?;:*~|]+$/
    const url      = bare[0].replace(trailing, "")
    return { size: url.length, html: () => MD.anchor(url, MD.escape(url)) }
  }


  /* ========================= LINES ========================= */
  static quote = function isQuote(at) {
    const found = at.match(/^>>> ?\n?([\s\S]+)/m) || at.match(/^(?:>(?: .*)?(?:\n|$))+/m)
    return found && {
      size : found[0].length,
      body : found[1] ?? found[0].replace(/^> ?/gm, "").trimEnd(),
      block: true,
      html : inner => `<blockquote>${inner}</blockquote>`
    }
  }

  static list = function isList(at) {
    const found = at.match(/^(?:[ \t]*(?:[-*]|\d+\.) [^\S\n]*\S.*(?:\n|$))+/m)
    return found && {
      size: found[0].length,
      html: (inner, parse) => MD.buildList(found[0], item => parse(item, { block: true }))
    }
  }

  static header = function isHeader(at) {
    const found = at.match(/^(#{1,3}) (.+)\n?/m)
    if (!found) return false

    const level = found[1].length
    return {
      size: found[0].length,
      body: found[2],
      html: inner => `<h${level}>${inner}</h${level}>`
    }
  }

  static subtext = function isSubtext(at) {
    const found = at.match(/^-# (.+)\n?/m)
    return found && {
      size: found[0].length,
      body: found[1],
      html: inner => `<small>${inner}</small>`
    }
  }


  /* ========================= STYLES ========================= */
  static bold = function isBold(at) {
    return MD.wrap(at, /\*\*(?!\*[^*\n]+\*\*(?!\*))(.+?)\*\*(?!\*)/, "<strong>", "</strong>")
  }

  static underline = function isUnderline(at) {
    return MD.wrap(at, /__(.+?)__(?!_)/, "<u>", "</u>")
  }

  static strike = function isStrike(at) {
    return MD.wrap(at, /~~(.+?)~~/, "<s>", "</s>")
  }

  static spoiler = function isSpoiler(at) {
    const found = at.pair(/\|\|([\s\S]+?)\|\|/)
    return found && {
      size : found[0].length,
      body : found[1].replace(/^\n|\n$/g, ""),
      block: found[1].startsWith("\n"),
      html : inner => `<span class="spoiler">${inner}</span>`
    }
  }

  static italic = function isItalic(at) {
    return MD.wrap(at, /(?<!\*)\*(?!\s|\*(?!\*))((?:\*\*|[^*\n])+?)(?<!\s)\*(?!\*)/, "<em>", "</em>")
        || MD.wrap(at, MD.underscorePattern, "<em>", "</em>")
  }

  static lineBreak = function isLineBreak(at) {
    return at.match(/\n/) && { size: 1, html: () => "<br>" }
  }


  /* ========================= ENGINE ========================= */
  static features() {
    return Object.entries(this).filter(([, value]) => typeof value === "function")
  }

  static parse(input) {
    const clean = String(input).replace(/\r\n?/g, "\n").replace(/[\0-\x02]/g, "")
    return this.paint(this.scan(clean, { path: [], raw: false, block: true }))
  }

  static scan(source, scope) {
    // A dummy character in front decides if ^ can match at the start
    const text   = (scope.block ? "\n" : "\x02") + (scope.raw ? source : this.hoist(source))
    const active = this.features().filter(([name]) => this.allowed(name, scope))
    const at     = this.cursor(text, scope)
    let output   = ""

    while (at.index < text.length) {
      let hit  = null
      let name = ""

      for (const [candidate, detect] of active) {
        const result = detect.call(this, at)
        if (result && result.size > 0) {
          hit  = result
          name = candidate
          break
        }
      }

      if (!hit) {
        const word  = this.exec(this.wordPattern, text, at.index)?.[0]
        const plain = word ?? text[at.index]
        output     += word ?? this.entities[plain] ?? plain
        at.index   += plain.length
        continue
      }

      const parse = (body, options = {}) => this.scan(body, {
        path : [...scope.path, name],
        raw  : scope.raw || Boolean(options.raw),
        block: Boolean(options.block)
      })
      const inner = hit.body === undefined ? "" : parse(hit.body, hit)

      output   += hit.html(inner, parse)
      at.index += hit.size
    }

    return output
  }

  static cursor(text, { path, raw }) {
    let mask

    return {
      path,
      raw,
      index: 1,
      get linePrefix() { return text.slice(text.lastIndexOf("\n", this.index - 1) + 1, this.index) },
      match(regex) { return MD.exec(regex, text, this.index) },

      // Find the pair and read the same positions from the real text
      pair(regex) {
        mask ??= text.replace(MD.opaque, span => "\x02".repeat(span.length))

        const found = MD.exec(regex, mask, this.index)
        return found && found.indices.map(range => range && text.slice(...range))
      }
    }
  }

  static exec(regex, text, index) {
    const key   = String(regex)
    let pattern = this.compiled.get(key)

    if (!pattern) {
      pattern = new RegExp(regex.source, regex.flags.replace(/[dgy]/g, "") + "dy")
      this.compiled.set(key, pattern)
    }

    pattern.lastIndex = index
    return pattern.exec(text)
  }

  static allowed(name, { path, raw }) {
    let fires = !raw
    let depth = 0

    for (const rule of this.exceptions) {
      const subject = rule.yes ?? rule.not
      if (subject !== name && subject !== "*") continue

      const chain = rule.ifIs?.split(/\s*,\s*/) ?? []
      if (chain.length > 1 && chain.at(-1) === subject) chain.pop()

      let matched = 0
      for (const parent of path) if (parent === chain[matched]) matched++

      if (matched === chain.length && chain.length >= depth) {
        fires = "yes" in rule
        depth = chain.length
      }
    }

    return fires
  }


  /* ========================= HELPERS ========================= */
  static wrap(at, regex, open, close) {
    const found = at.pair(regex)
    return found && {
      size: found[0].length,
      body: found[1],
      html: inner => `${open}${inner}${close}`
    }
  }

  static markAnsi(text) {
    return text.replace(new RegExp(this.ansi.source, "gi"), code => `\x01${code.match(/\[([\d;]*)/)[1]}\x01`)
  }

  static escape(text) {
    return text.replace(/[&<>"]/g, char => this.entities[char])
  }

  static anchor(url, label) {
    const attrs = /^https?:\/\//i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : ""
    return `<a href="${this.escape(url)}"${attrs}>${label}</a>`
  }

  // "**# Title**" becomes "# **Title**", so line features still see their marker
  static hoist(source) {
    if (!/[*_~|\x1b\\]|-# /.test(source)) return source

    return source
      .split(/(```[\s\S]*?```)/)
      .map((part, i) => i % 2 ? part : part
        .replace(this.hoistPattern, (match, indent, wrap, mark, body) => {
          if (indent && !/^(?:[-*]|\d+\.) $/.test(mark)) return match

          const ops = wrap.replace(new RegExp(this.ansi.source, "gi"), "").match(/\*{1,3}|_{1,3}|~~|\|\|/g)
          if (ops && !ops.every(op => body.includes(op, 1))) return match

          return `${indent}${mark.replace(/^-# (> |(?:[-*]|\d+\.) )$/, "$1-# ")}${wrap}${body}`
        })
        .replace(/^([ \t]*)-# (> |(?:[-*]|\d+\.) )/gm, "$1$2-# ")
      )
      .join("")
  }

  static buildList(block, render) {
    const levels = []
    let html     = ""

    for (const line of block.trimEnd().split("\n")) {
      const [, space, bullet, number, content] = line.match(/^([ \t]*)(?:([-*])|(\d+)\.) (.+)$/)

      const indent = space.replace(/\t/g, "  ").length
      const tag    = bullet ? "ul" : "ol"
      const start  = number && number !== "1" ? ` start="${Number(number)}"` : ""
      const item   = render(content)

      if (!levels.length || indent > levels.at(-1).indent) {
        html += `<${tag}${start}><li>${item}`
        levels.push({ tag, indent })
        continue
      }

      while (levels.length > 1 && indent < levels.at(-1).indent) {
        html += `</li></${levels.pop().tag}>`
      }

      const current  = levels.at(-1)
      html          += current.tag === tag ? "</li><li>" : `</li></${current.tag}><${tag}${start}><li>`
      html          += item
      current.tag    = tag
      current.indent = indent
    }

    while (levels.length) html += `</li></${levels.pop().tag}>`
    return html
  }

  // Turns \x01codes\x01 markers into styled spans
  static paint(html) {
    if (!html.includes("\x01")) return html

    const state = { bold: false, underline: false, color: "", background: "" }
    let style   = ""
    let open    = false
    let output  = ""

    const close = () => {
      if (open) output += "</span>"
      open = false
    }

    for (const part of html.split(/(<code[^>]*>[\s\S]*?<\/code>|<[^>]+>|\x01[\d;]*\x01)/)) {
      if (!part) continue

      if (part[0] === "<") {
        close()
        output += part
      } else if (part[0] === "\x01") {
        close()

        for (const value of (part.slice(1, -1) || "0").split(";").map(Number)) {
          if      (value === 0)                 { state.bold = state.underline = false; state.color = state.background = "" }
          else if (value === 1 || value === 22)   state.bold       = value === 1
          else if (value === 4 || value === 24)   state.underline  = value === 4
          else if (value === 39)                  state.color      = ""
          else if (value === 49)                  state.background = ""
          else if (value >= 30 && value <= 37)    state.color      = this.ansiColors[value]
          else if (value >= 40 && value <= 47)    state.background = this.ansiColors[value]
        }

        style = [
          state.bold       && "font-weight:bold",
          state.underline  && "text-decoration:underline",
          state.color      && `color:${state.color}`,
          state.background && `background:${state.background}`
        ].filter(Boolean).join(";")
      } else {
        if (style && !open) {
          output += `<span style="${style}">`
          open = true
        }
        output += part
      }
    }

    close()
    return output
  }

  static formatTimestamp(unix, style = "f") {
    const date = new Date(unix * 1000)
    if (Number.isNaN(date.getTime())) return ""

    const full = this.formatter("F").format(date)
    let text   = ""

    if (style === "R") {
      const relative        = this.formatters.R ??= new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })
      const diff            = unix - Math.floor(Date.now() / 1000)
      const [unit, seconds] = this.relativeUnits.find(([, s]) => Math.abs(diff) >= s) || ["second", 1]
      text                  = relative.format(Math.round(diff / seconds), unit)
    } else {
      text = this.formatter(style).format(date)
    }

    return `<time class="timestamp" datetime="${date.toISOString()}" title="${full}">${text}</time>`
  }


  static formatter(style) {
    return this.formatters[style] ??= new Intl.DateTimeFormat(undefined, this.timestampStyles[style])
  }


  /* ========================= DOM ========================= */
  static toggle(event) {
    event.target.closest(".spoiler")?.classList.toggle("revealed")
  }

  static init(selector = ".md") {
    document.addEventListener("click", this.toggle)
    this.render(selector)
  }

  static render(selector = ".md") {
    for (const element of document.querySelectorAll(selector)) {
      if ("md" in element.dataset) continue

      const target = element.tagName === "SCRIPT"
        ? Object.assign(document.createElement("div"), { className: element.className })
        : element

      target.innerHTML  = this.parse(this.dedent(element.textContent))
      target.dataset.md = ""
      if (target !== element) element.replaceWith(target)
    }
  }

  static dedent(text) {
    const body   = text.replace(/^[ \t]*\r?\n|\s+$/g, "")
    const spaces = body.match(/^ *(?=.*\S)/gm) ?? [""]
    const indent = spaces.reduce((least, space) => Math.min(least, space.length), Infinity)

    return body.replace(new RegExp(`^ {0,${indent}}`, "gm"), "")
  }
}


/* ========================= RULES =========================
  { not | yes: "feature | *", ifIs: "outer, inner" } // longest ifIs wins, then the later rule
*/
MD.exceptions = [
  { yes: "link", ifIs: "inlineCode" },
  { not: "link", ifIs: "link"       }, // No links inside links
  { not: "list", ifIs: "list"       }  // List items don't start another list
]

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => MD.init(), { once: true })
  } else {
    MD.init()
  }
}