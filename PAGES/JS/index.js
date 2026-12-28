const list     = document.querySelector("main section")
const tooltip  = document.querySelector(".tooltip")
const cacheKey = "pages-index"
let active     = null

tooltip.style.background = `color-mix(in srgb, ${getComputedStyle(document.body).backgroundColor} 95%, currentColor)`

function hideTooltip() {
  active         = null
  tooltip.hidden = true
}

async function buildIndex() {
  let cached = JSON.parse(localStorage.getItem(cacheKey))

  if (!cached || Date.now() - cached.time >= 90000) {
    const items = await (await fetch("https://api.github.com/repos/ImDuck42/Random/contents/PAGES", { cache: "no-store" })).json()
    const files = items
      .filter(item          => item.type === "file" && /\.html$/i.test(item.name))
      .map(item             => item.name)
      .sort((first, second) => first.localeCompare(second))

    cached = { time: Date.now(), files }
    localStorage.setItem(cacheKey, JSON.stringify(cached))
  }

  const nodes = await Promise.all(cached.files.map(async name => {
    const url            = `https://imduck42.github.io/Random/PAGES/${encodeURIComponent(name)}`
    const response       = await fetch(url)
    const doc            = response.ok ? new DOMParser().parseFromString(await response.text(), "text/html") : null
    const source         = doc && doc.querySelector(".md")
    const link           = document.createElement("a")
    link.href            = url
    link.dataset.preview = source ? MD.parse(MD.dedent(source.textContent).split("\n").slice(0, 5).join("\n")) : ""
    link.textContent     = name
    return link
  }))

  list.replaceChildren(...nodes)
}

list.addEventListener("pointermove", event => {
  const link = event.target.closest("a")
  if (!link || !link.dataset.preview) return hideTooltip()

  if (link !== active) {
    active            = link
    tooltip.hidden    = false
    tooltip.innerHTML = link.dataset.preview
  }

  const offset = 8
  const rect   = tooltip.getBoundingClientRect()
  const x      = Math.max(12, event.clientX + offset + rect.width  + 12 > innerWidth  ? event.clientX - rect.width  - offset : event.clientX + offset)
  const y      = Math.max(12, event.clientY + offset + rect.height + 12 > innerHeight ? event.clientY - rect.height - offset : event.clientY + offset)

  tooltip.style.transform = `translate3d(${x}px, ${y}px, 0)`
})

list.addEventListener("pointerleave", hideTooltip)
window.addEventListener("scroll",     hideTooltip, { passive: true })

buildIndex()