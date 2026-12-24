/**
 * Puts template.tpl in the Tag Manager TEST container and publishes it there (.github/workflows/gtm-test.yml).
 * It touches no other container: it stops unless the container has the expected public id and exactly the name
 * below, and holds no tag but the test's own.
 * API: https://www.googleapis.com/discovery/v1/apis/tagmanager/v2/rest
 */
import { appendFileSync, readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { parseTemplate } from "./sandbox.mjs"

export const CONTAINER_NAME = "geo-consent template CI test"
const WORKSPACE = "template test"
const TAG = "Geo Consent (test)"
const GPC = "GPC"
// The API refuses names with a colon ("displayName: This field is invalid"), which Tag Manager's own import and the
// gallery accept. The test's copy gets a plain name; nothing else in it differs from template.tpl.
const TEMPLATE_NAME = "Geo Consent CI"
export function plainName(template) {
  const name = JSON.stringify(parseTemplate(template).info.displayName)
  const parts = template.split(`"displayName": ${name}`)
  if (parts.length !== 2) throw new Error("template.tpl: its display name should be there once")
  return parts.join(`"displayName": ${JSON.stringify(TEMPLATE_NAME)}`)
}
// "Consent Initialization - All Pages", built into every web container.
const CONSENT_INITIALIZATION = "2147479572"
/** The settings gtm-browser.mjs expects. */
export const SETTINGS = {
  useDefaultRegions: true,
  askWhenUnknown: true,
  honourGpc: true,
  gpcSignal: `{{${GPC}}}`,
  cookieName: "ci_consent",
  policyVersion: "2",
  geoCookieName: "ci_geo",
  waitForUpdate: "500",
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms))

/** One request at a time, 4.5 s apart (Google allows 25 in 100 seconds), waiting longer when told to slow down. */
export function client({ token, fetch = globalThis.fetch, pause = wait }) {
  let first = true
  return async function api(method, path, body) {
    for (let attempt = 1; ; attempt++) {
      if (!first) await pause(4500)
      first = false
      const response = await fetch(`https://tagmanager.googleapis.com/tagmanager/v2/${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
      })
      const text = await response.text()
      if (response.ok) return text ? JSON.parse(text) : {}
      const slowDown = response.status === 429 || (response.status === 403 && /rateLimit|quota/i.test(text))
      // A failed write may still have happened: only reads are repeated after a server error.
      const flaky = response.status >= 500 && method === "GET"
      if (attempt === 5 || !(slowDown || flaky)) throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 600)}`)
      await pause(25_000 * attempt)
    }
  }
}

export async function publish({ api, account, container, publicId, template, label }) {
  const root = `accounts/${account}/containers/${container}`
  const found = await api("GET", root)
  if (found.name !== CONTAINER_NAME || found.publicId !== publicId) {
    throw new Error(`Refusing to run: the container is "${found.name}" (${found.publicId}), not "${CONTAINER_NAME}" (${publicId})`)
  }

  const list = async (path, key) => {
    const all = []
    let page = ""
    do {
      const answer = await api("GET", `${path}${page && `?pageToken=${encodeURIComponent(page)}`}`)
      all.push(...(answer[key] ?? []))
      page = answer.nextPageToken ?? ""
    } while (page)
    return all
  }

  // One workspace, always the same: creating a version removes it, and one left by a failed run is used again.
  // (Deleting a workspace would need the permission to delete containers.)
  let workspace = (await list(`${root}/workspaces`, "workspace")).find((item) => item.name === WORKSPACE)
  if (workspace) {
    const { syncStatus } = await api("POST", `${root}/workspaces/${workspace.workspaceId}:sync`)
    if (syncStatus?.mergeConflict || syncStatus?.syncError) throw new Error(`The workspace "${WORKSPACE}" conflicts with the published version: delete it in Tag Manager and run this again`)
  } else {
    workspace = await api("POST", `${root}/workspaces`, { name: WORKSPACE, description: "Written by GitHub Actions" })
  }
  const inside = `${root}/workspaces/${workspace.workspaceId}`

  const tags = await list(`${inside}/tags`, "tag")
  const others = tags.filter((item) => item.name !== TAG)
  if (others.length) throw new Error(`Refusing to run: the container has other tags (${others.map((item) => item.name).join(", ")})`)
  const put = async (kind, items, id, body) => {
    const old = items.find((item) => item.name === body.name)
    return old ? api("PUT", `${inside}/${kind}/${old[id]}`, body) : api("POST", `${inside}/${kind}`, body)
  }

  const text = (key, value) => ({ type: "template", key, value })
  const saved = await put("templates", await list(`${inside}/templates`, "template"), "templateId", {
    name: TEMPLATE_NAME,
    templateData: plainName(template),
  })
  await put("variables", await list(`${inside}/variables`, "variable"), "variableId", {
    name: GPC,
    type: "j", // JavaScript Variable
    parameter: [text("name", "navigator.globalPrivacyControl")],
  })
  await put("tags", tags, "tagId", {
    name: TAG,
    type: `cvt_${container}_${saved.templateId}`,
    parameter: Object.entries(SETTINGS).map(([key, value]) => (typeof value === "boolean" ? { type: "boolean", key, value: String(value) } : text(key, value))),
    firingTriggerId: [CONSENT_INITIALIZATION],
    tagFiringOption: "oncePerEvent",
    notes: label, // differs in every run, so there is always something to publish
  })

  const check = (step, { compilerError, syncStatus }) => {
    if (compilerError) throw new Error(`${step}: Tag Manager can't compile the template`)
    if (syncStatus?.mergeConflict || syncStatus?.syncError) throw new Error(`${step}: the workspace is out of date`)
  }
  check("Preview", await api("POST", `${inside}:quick_preview`))
  const created = await api("POST", `${inside}:create_version`, { name: label, notes: "Written by GitHub Actions" })
  check("New version", created)
  const version = created.containerVersion?.containerVersionId
  if (!version) throw new Error("New version: Tag Manager returned none")
  check("Publishing", await api("POST", `${root}/versions/${version}:publish`))
  return version
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { ACCESS_TOKEN, ACCOUNT_ID, CONTAINER_ID, PUBLIC_ID, LABEL, GITHUB_OUTPUT } = process.env
  const version = await publish({
    api: client({ token: ACCESS_TOKEN }),
    account: ACCOUNT_ID,
    container: CONTAINER_ID,
    publicId: PUBLIC_ID,
    template: readFileSync("template.tpl", "utf8"),
    label: LABEL,
  })
  console.log(`Published version ${version} of the test container`)
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `version=${version}\n`)
}
