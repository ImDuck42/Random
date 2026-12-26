class MD {
  static initialized = false

  static ansiColors = {
    30: "#4f545c",
    31: "#dc322f",
    32: "#859900",
    33: "#b58900",
    34: "#268bd2",
    35: "#d33682",
    36: "#2aa198",
    37: "#ffffff",
    40: "#002b36",
    41: "#cb4b16",
    42: "#586e75",
    43: "#657b83",
    44: "#839496",
    45: "#6c71c4",
    46: "#93a1a1",
    47: "#fdf6e3"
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

  static init(selector = ".md") {
    if (!this.initialized) {
      this.initialized = true
      document.addEventListener("click", event => {
        const spoiler = event.target.closest(".spoiler")
        if (spoiler) spoiler.classList.toggle("revealed")
      })
    }

    this.render(selector)
  }

  static render(selector = ".md") {
    document.querySelectorAll(selector).forEach(element => {
      if ("md" in element.dataset) return
      const parsed = this.parse(this.dedent(element.textContent))

      if (element.tagName === "SCRIPT") {
        const container      = document.createElement("div")
        container.className  = element.className
        container.dataset.md = ""
        container.innerHTML  = parsed
        element.replaceWith(container)
        return
      }

      element.innerHTML  = parsed
      element.dataset.md = ""
    })
  }

  static dedent(text) {
    const lines  = text.replace(/^ *\n|\s+$/g, "").split("\n")
    const filled = lines.filter(Boolean)
    const indent = filled.length
      ? Math.min(...filled.map(line => line.match(/^ */)[0].length))
      : 0

    return lines.map(line => line.slice(indent)).join("\n")
  }

  static escape(text) {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
  }

  static linkTag(url) {
    const isWeb = /^https?:\/\//i.test(url)
    const attrs = isWeb ? ' target="_blank" rel="noopener noreferrer"' : ""
    return `<a href="${url}"${attrs}>`
  }

  static parseAnsi(code) {
    const state = { bold: false, underline: false, color: "", background: "" }
    let open    = false
    let style   = ""
    let output  = ""

    for (const part of code.split(/(<[^>]+>|(?:\u001b|\\(?:u001b|x1b|e))\[[\d;]*m)/i)) {
      if (!part) continue

      if (part[0] === "<") {
        if (open) { output += "</span>"; open = false }
        output += part
      } else if (/^(?:\u001b|\\)/i.test(part)) {
        if (open) { output += "</span>"; open = false }

        for (const value of (part.match(/\[([\d;]*)/)[1] || "0").split(";").map(Number)) {
          if (value === 0) {
            state.bold  = state.underline = false
            state.color = state.background = ""
          } else if (value === 1) {
            state.bold = true
          } else if (value === 4) {
            state.underline = true
          } else if (value >= 30 && value <= 37) {
            state.color = this.ansiColors[value]
          } else if (value >= 40 && value <= 47) {
            state.background = this.ansiColors[value]
          }
        }

        const styles = []
        if (state.bold)       styles.push("font-weight:bold")
        if (state.underline)  styles.push("text-decoration:underline")
        if (state.color)      styles.push(`color:${state.color}`)
        if (state.background) styles.push(`background:${state.background}`)
        style = styles.join(";")
      } else {
        if (style && !open) { output += `<span style="${style}">`; open = true }
        output += part
      }
    }

    if (open) output += "</span>"
    return output
  }

  static formatTimestamp(unix, style = "f") {
    const date = new Date(unix * 1000)
    if (Number.isNaN(date.getTime())) return ""

    const full = new Intl.DateTimeFormat(undefined, this.timestampStyles.F).format(date)
    let text   = ""

    if (style === "R") {
      const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })
      const diff     = unix - Math.floor(Date.now() / 1000)
      const match    = this.relativeUnits.find(([unit, seconds]) => Math.abs(diff) >= seconds)
      const unit     = match ? match[0] : "second"
      const seconds  = match ? match[1] : 1
      text           = relative.format(Math.round(diff / seconds), unit)
    } else {
      const options = this.timestampStyles[style] || this.timestampStyles.f
      text          = new Intl.DateTimeFormat(undefined, options).format(date)
    }

    return `<time class="timestamp" datetime="${date.toISOString()}" title="${full}">${text}</time>`
  }

  static parseList(block) {
    const lines  = block.trimEnd().split("\n")
    const levels = []
    let html     = ""

    for (const line of lines) {
      const match  = line.match(/^([ \t]*)(?:([-*])|(\d+)\.) (.+)$/)
      const indent = match[1].replace(/\t/g, "  ").length
      const tag    = match[2]                     ? "ul"                           : "ol"
      const start  = match[3] && match[3] !== "1" ? ` start="${Number(match[3])}"` : ""
      const item   = this.formatBlocks(match[4], false).trimEnd()

      if (!levels.length || indent > levels[levels.length - 1].indent) {
        html += `<${tag}${start}><li>${item}`
        levels.push({ tag, indent })
      } else {
        while (levels.length > 1 && indent < levels[levels.length - 1].indent) {
          const closed = levels.pop()
          html += `</li></${closed.tag}>`
        }

        const current = levels[levels.length - 1]
        if (current.tag !== tag) {
          html       += `</li></${current.tag}><${tag}${start}><li>${item}`
          current.tag = tag
        } else {
          html += `</li><li>${item}`
        }
      }
    }

    while (levels.length) {
      const closed = levels.pop()
      html += `</li></${closed.tag}>`
    }

    return `${html}\n`
  }

  static formatBlocks(text, allowList = true) {
    const ansi        = "(?:(?:\\u001b|\\\\(?:u001b|x1b|e))\\[[\\d;]*m)*"
    const blockPrefix = allowList
      ? "(?:[-*]|\\d+\\.) |(?:-# &gt; |#{1,3} |-# |&gt; )"
      : "(?:-# &gt; |#{1,3} |-# |&gt; )"

    text = text
      .replace(
        new RegExp(`^([ \\t]*)(${ansi})((?:\\*\\*\\*|\\*\\*|__|~~|\\|\\||\\*|_)*)(${blockPrefix})(.+)$`, "gm"),
        (match, indent, codes, ops, prefix, body) => {
          if (indent && !/^(?:[-*]|\d+\.) $/.test(prefix)) return match
          if (ops && !ops.match(/\*\*\*|\*\*|__|~~|\|\||\*|_/g).every(op => body.includes(op))) return match
          return `${indent}${prefix.replace(/^-# (&gt; )$/, "$1-# ")}${codes}${ops}${body}`
        }
      )
      .replace(new RegExp(`^(${ansi})(&gt;&gt;&gt; ?\\n?)`, "gm"), "$2$1")

    const multiIndex = text.search(/^&gt;&gt;&gt; ?\n?[\s\S]+/m)
    if (multiIndex !== -1) {
      const before = text.slice(0, multiIndex)
      const rest   = text.slice(multiIndex).replace(/^&gt;&gt;&gt; ?\n?/, "")
      return `${this.formatBlocks(before, allowList)}<blockquote>${this.formatBlocks(rest, allowList)}</blockquote>\n`
    }

    text = text.replace(/(?:^&gt;(?: .*)?(?:\n|$))+/gm, block =>
      `<blockquote>${this.formatBlocks(block.replace(/^&gt; ?/gm, "").trimEnd(), allowList)}</blockquote>\n`
    )

    if (allowList) {
      text = text.replace(/(?:^[ \t]*(?:[-*]|\d+\.) .+(?:\n|$))+/gm, block => this.parseList(block))
    }

    return text
      .replace(/^(#{1,3}) (.+)$/gm, (match, hashes, content) =>
        `<h${hashes.length}>${content}</h${hashes.length}>`
      )
      .replace(/^-# (.+)$/gm, "<small>$1</small>")
  }

  static parse(input) {
    const tokens     = []
    const stash      = html => `\0${tokens.push(html) - 1}\0`
    const anyScheme  = "(?!(?:javascript|data|vbscript):)[a-z][a-z\\d+.-]*:"
    const autoScheme = "(?<![a-z\\d+.-])(?!(?:javascript|data|vbscript):)(?:[a-z][a-z\\d+.-]*:\\/\\/|mailto:|tel:|sms:)"

    const inlineLink = new RegExp(`^${autoScheme}[^\\s<>"']+$`,                            "i")
    const angleLink  = new RegExp(`&lt;(${anyScheme}[^\\s"]+?)&gt;`,                       "gi")
    const maskedWrap = new RegExp(`\\[([^\\]]+)\\]\\(&lt;(${anyScheme}[^\\s)"]+?)&gt;\\)`, "gi")
    const maskedLink = new RegExp(`\\[([^\\]]+)\\]\\((${anyScheme}[^\\s)"]+)\\)`,          "gi")
    const bareLink   = new RegExp(`(${autoScheme}[^\\s<>"'\\])\\\\\\u001b]+)`,             "gi")

    let text = this.escape(input.replace(/\r\n?/g, "\n").replace(/\0/g, ""))

    text = text
      .replace(/\n?```(?:([\w-]+)\n)?([\s\S]*?)```/g, (match, lang, code) => {
        const clean     = code.replace(/\n$/, "")
        const isAnsi    = lang   && lang.toLowerCase() === "ansi"
        const content   = isAnsi  ? this.parseAnsi(clean)   : clean
        const langClass = lang    ? ` class="lang-${lang}"` : ""
        return stash(`<pre><code${langClass}>${content}</code></pre>`)
      })
      .replace(/(`+)(?!`)([\s\S]*?)(?<!`)\1(?!`)/g, (match, ticks, code) => {
        const trimmed = ticks.length > 1 && code.startsWith(" ") && code.endsWith(" ") && code.trim()
          ? code.slice(1, -1)
          : code
        const content = inlineLink.test(trimmed)
          ? `${this.linkTag(trimmed)}${trimmed}</a>`
          : trimmed
        return stash(`<code>${content}</code>`)
      })
      .replace(/\\(&lt;|&gt;|&amp;|[\\*_~|`#>[\]()!:\-.])/g, (match, char)        => stash(char))
      .replace(/&lt;t:(-?\d+)(?::([tTdDfFsSR]))?&gt;/g,      (match, unix, style) => {
        const rendered = this.formatTimestamp(Number(unix), style || "f")
        return rendered ? stash(rendered) : match
      })
      .replace(maskedWrap, (match, label, url) => `${stash(this.linkTag(url))}${label}</a>`)
      .replace(maskedLink, (match, label, url) => `${stash(this.linkTag(url))}${label}</a>`)
      .replace(angleLink,  (match,        url) => stash(`${this.linkTag(url)}${url}</a>`))
      .replace(bareLink,                  url  => {
        const clean = url.replace(/[.,!?;:]+$/, "")
        const tail  = url.slice(clean.length)
        return stash(`${this.linkTag(clean)}${clean}</a>`) + tail
      })

    text = this.formatBlocks(text)
      .replace(/\*\*\*(.+?)\*\*\*/g,                                                    "<strong><em>$1</em></strong>")
      .replace(/\*\*(.+?)\*\*/g,                                                        "<strong>$1</strong>")
      .replace(/__(.+?)__/g,                                                            "<u>$1</u>")
      .replace(/~~(.+?)~~/g,                                                            "<s>$1</s>")
      .replace(/\|\|([\s\S]+?)\|\|/g,                                                   '<span class="spoiler">$1</span>')
      .replace(/\*(\S(?:.*?\S)?)\*/g,                                                   "<em>$1</em>")
      .replace(/(?:(?<!\w)|(?<=(?:\u001b|\\(?:u001b|x1b|e))\[[\d;]*m))_(.+?)_(?!\w)/gi, "<em>$1</em>")
      .replace(/\n/g,                                                                   "<br>")

    return this.parseAnsi(text)
      .replace(/\0(\d+)\0/g,                                     (match, index) => tokens[index])
      .replace(/<br>(?=<span class="spoiler"><(?:pre|blockquote|ul|ol|h[1-3]|small)\b)/g,     "")
      .replace(/(<span class="spoiler">)<br>(?=<(?:pre|blockquote|ul|ol|h[1-3]|small)\b)/g, "$1")
      .replace(/(<\/(?:h[1-3]|small|blockquote|pre|ul|ol)>(?:<\/span>)?)<br>/g,             "$1")
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => MD.init(), { once: true })
} else {
  MD.init()
}