const webhookInput = document.getElementById("webhook-url")
const threadInput  = document.getElementById("thread-id")
const messageInput = document.getElementById("message-id")
const fileInput    = document.getElementById("html-file")
const uploadButton = document.getElementById("upload-button")
const updateButton = document.getElementById("update-button")
const buildButton  = document.getElementById("build-button")
const statusBox    = document.getElementById("status")
const dataOutput   = document.getElementById("data-url")
const curlOutput   = document.getElementById("curl-command")
const copyData     = document.getElementById("copy-data")
const copyCurl     = document.getElementById("copy-curl")

function setStatus(message) {
  statusBox.textContent = message
}

function parseWebhook(raw) {
  const match = raw.trim().match(/discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(\d+)\/([^/?#\s]+)(?:\/messages\/(\d+))?/i)
  if (!match) return null

  const threadMatch = raw.match(/[?&]thread_id=(\d+)/)
  return {
    id:        match[1],
    token:     match[2],
    messageId: match[3]                    || "",
    threadId:  threadMatch ? threadMatch[1] : ""
  }
}

function getConfig() {
  const parsed = parseWebhook(webhookInput.value)
  if (!parsed) {
    setStatus("Enter a valid Discord webhook URL.")
    return null
  }

  const threadId  = threadInput.value.trim()
  const messageId = messageInput.value.trim()

  if (threadId && !/^\d+$/.test(threadId)) {
    setStatus("Thread ID must contain only digits.")
    return null
  }

  if (messageId && !/^\d+$/.test(messageId)) {
    setStatus("Message ID must contain only digits.")
    return null
  }

  const base   = `https://discord.com/api/webhooks/${parsed.id}/${parsed.token}`
  const suffix = threadId ? `?thread_id=${threadId}` : ""

  return { base, threadId, messageId, suffix }
}

function buildOutputs() {
  const config = getConfig()
  if (!config) return false

  if (!config.messageId) {
    setStatus("Add a Message ID first (or click Upload New to create one).")
    return false
  }

  const messageUrl = `${config.base}/messages/${config.messageId}${config.suffix}`
  const fileName   = fileInput.files[0] ? fileInput.files[0].name : "dist.html"

  dataOutput.value = `data:text/html,<svg onload="(async f=>document.write(await(await f((await(await f('${messageUrl}')).json()).attachments[0].url)).text()))(fetch)">`
  curlOutput.value = `curl -X PATCH -F 'payload_json={"attachments":[]}' -F "files[0]=@${fileName}" "${messageUrl}"`
  return true
}

function setBusy(busy) {
  uploadButton.disabled = busy
  updateButton.disabled = busy
  buildButton.disabled  = busy
}

async function sendFile(mode) {
  const config = getConfig()
  if (!config) return

  const file = fileInput.files[0]
  if (!file) {
    setStatus("Pick an HTML file first.")
    return
  }

  if (mode === "update" && !config.messageId) {
    setStatus("Message ID is required to update an existing message.")
    return
  }

  const isUpdate = mode === "update"
  const query    = isUpdate
    ? config.suffix
    : `?wait=true${config.threadId ? `&thread_id=${config.threadId}` : ""}`
  const url      = isUpdate
    ? `${config.base}/messages/${config.messageId}${query}`
    : `${config.base}${query}`

  const form = new FormData()
  if (isUpdate) form.append("payload_json", JSON.stringify({ attachments: [] }))
  form.append("files[0]", file, file.name)

  setBusy(true)
  setStatus(isUpdate ? "Updating attachment..." : "Uploading file...")

  try {
    const response = await fetch(url, {
      method: isUpdate ? "PATCH" : "POST",
      body:   form
    })
    const payload = await response.json().catch(() => null)

    if (!response.ok) {
      const detail = payload && payload.message ? payload.message : response.statusText
      setStatus(`Error ${response.status}: ${detail}`)
      return
    }

    if (payload && payload.id) messageInput.value = payload.id
    buildOutputs()
    setStatus(isUpdate ? `Updated message ${messageInput.value}.` : `Uploaded! Message ID: ${messageInput.value}`)
  } catch (error) {
    setStatus(`Request failed: ${error && error.message ? error.message : String(error)}`)
  } finally {
    setBusy(false)
  }
}

async function copyText(button, source) {
  if (!source.value) return
  try {
    await navigator.clipboard.writeText(source.value)
    const original     = button.textContent
    button.textContent = "Copied!"
    setTimeout(() => { button.textContent = original }, 1200)
  } catch {
    source.select()
    setStatus("Clipboard blocked — text selected so you can copy manually.")
  }
}

webhookInput.addEventListener("input", () => {
  const parsed = parseWebhook(webhookInput.value)
  if (!parsed) return
  if (parsed.threadId  && !threadInput.value.trim())  threadInput.value  = parsed.threadId
  if (parsed.messageId && !messageInput.value.trim()) messageInput.value = parsed.messageId
})

uploadButton.addEventListener("click", () => sendFile("upload"))
updateButton.addEventListener("click", () => sendFile("update"))
buildButton.addEventListener("click",  () => {
  if (buildOutputs()) setStatus("Built data URL and curl command.")
})

copyData.addEventListener("click", () => copyText(copyData, dataOutput))
copyCurl.addEventListener("click", () => copyText(copyCurl, curlOutput))