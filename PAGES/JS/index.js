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
  let entries = JSON.parse(localStorage.getItem(cacheKey))

  if (!entries || Date.now() - entries.time >= 90000) {
    const items = await (await fetch("https://api.github.com/repos/ImDuck42/Random/contents/PAGES", { cache: "no-store" })).json()
    const files = items
      .filter(item          => item.type === "file" && /\.html$/i.test(item.name))
      .sort((first, second) => first.name.localeCompare(second.name))

    entries = {
      time:  Date.now(),
      items: await Promise.all(files.map(async ({ name, download_url }) => {
        const response = await fetch(download_url)
        if (!response.ok) return { name, preview: "" }
        const doc     = new DOMParser().parseFromString(await response.text(), "text/html")
        const source  = doc.querySelector(".md")
        const preview = source ? MD.parse(MD.dedent(source.textContent).split("\n").slice(0, 5).join("\n")) : ""
        return { name, preview }
      }))
    }

    localStorage.setItem(cacheKey, JSON.stringify(entries))
  }

  list.replaceChildren(...entries.items.map(({ name, preview }) => {
    const link           = document.createElement("a")
    link.href            = `https://imduck42.github.io/Random/PAGES/${encodeURIComponent(name)}`
    link.dataset.preview = preview
    link.textContent     = name
    return link
  }))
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