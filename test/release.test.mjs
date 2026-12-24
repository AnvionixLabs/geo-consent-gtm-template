import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { TITLE, differences, report } from "../scripts/check-releases.mjs"
import { CONTAINER_NAME, client, publish } from "../scripts/gtm-publish.mjs"
import { addVersion, metadataProblems, parseMetadata, templateProblems } from "../scripts/metadata.mjs"

const template = readFileSync("template.tpl", "utf8")
const [a, b, c] = ["a", "b", "c"].map((letter) => letter.repeat(40))
const metadata = `homepage: "https://example.com"\ndocumentation: "https://example.com/docs"\nversions:\n  # Latest version\n  - sha: ${b}\n    changeNotes: Two.\n  # Older versions\n  - sha: ${a}\n    changeNotes: One.\n`
const order = [a, b, c, "HEAD"]
const repo = { show: () => template, isAncestor: (older, newer) => order.includes(older) && order.indexOf(older) <= order.indexOf(newer) }

test("metadata.yaml's mistakes are named", () => {
  assert.deepEqual(metadataProblems(metadata, repo), [])
  const wrong = (from, to, message, git = repo) => assert.match(metadataProblems(metadata.replace(from, to), git).join("\n"), message)
  wrong(b, "abc123", /40 hex/)
  wrong(b, "d".repeat(40), /not a commit/)
  wrong(b, a, /older than the version above/)
  wrong("    changeNotes: Two.\n", "", /no changeNotes/)
  wrong("versions:", "versions: [", /not valid YAML/)
  wrong("", "", /no template.tpl/, { ...repo, show: () => null })
  wrong("", "", /no ___INFO___/, { ...repo, show: () => template.replace("___INFO___", "") })
  assert.match(templateProblems(template.replace('"UTILITY"', '"UTILITIES"')).join(), /no category UTILITIES/)
})

test("a release goes on top of metadata.yaml", () => {
  const next = addVersion(metadata, c, '## Features\n\n- feat: "x": y # z (#3)\r\n- $& `b`\n')
  assert.deepEqual(parseMetadata(next).versions.map((version) => version.sha), [c, b, a])
  assert.equal(parseMetadata(next).versions[0].changeNotes, '- feat: "x": y # z (#3)\n- $& `b`')
  assert.equal(next.match(/# Older versions/g).length, 1)
  assert.deepEqual(metadataProblems(next, repo), [])
  assert.throws(() => addVersion(metadata, c, "## Nothing\n"), /no notes/)
})

/** A Tag Manager that remembers what it was asked. */
function fakeTagManager({ name = CONTAINER_NAME, tags = [], preview = {} } = {}) {
  const asked = []
  const api = async (method, path, body) => {
    asked.push(`${method} ${path.replace("accounts/1/containers/2", "")}`)
    if (path.endsWith("containers/2")) return { name, publicId: "GTM-TEST" }
    if (method === "POST" && path.endsWith("/workspaces")) return { workspaceId: "7" }
    if (path.endsWith("/tags") && method === "GET") return { tag: tags }
    if (path.endsWith("/templates") && method === "POST") return { templateId: "9", ...body }
    if (path.endsWith(":quick_preview")) return preview
    if (path.endsWith(":create_version")) return { containerVersion: { containerVersionId: "12" } }
    if (path.endsWith("/tags") && method === "POST") assert.equal(body.type, "cvt_2_9")
    return {}
  }
  return { asked, go: () => publish({ api, account: "1", container: "2", publicId: "GTM-TEST", template, label: "x" }) }
}

test("the template is published in the test container only", async () => {
  const good = fakeTagManager()
  assert.equal(await good.go(), "12")
  assert.equal(good.asked.at(-1), "POST /versions/12:publish")

  for (const wrong of [{ name: "example.com" }, { tags: [{ name: "GA4" }] }, { preview: { compilerError: true } }]) {
    const manager = fakeTagManager(wrong)
    await assert.rejects(manager.go())
    assert.ok(!manager.asked.some((call) => call.includes("version")), "nothing published")
  }
  const other = fakeTagManager({ name: "example.com" })
  await assert.rejects(other.go(), /Refusing to run/)
  assert.deepEqual(other.asked, ["GET "], "nothing written")
})

test("Tag Manager's rate limit is waited out, other errors stop", async () => {
  const answers = [[403, "rateLimitExceeded"], [429, ""], [200, '{"ok":1}'], [403, "forbidden"], [500, ""]]
  const waits = []
  const fetch = async () => {
    const [status, text] = answers.shift()
    return new Response(text, { status })
  }
  const api = client({ token: "t", fetch, pause: async (ms) => waits.push(ms) })
  assert.deepEqual(await api("GET", "x"), { ok: 1 })
  assert.deepEqual(waits, [25_000, 4500, 50_000, 4500])
  await assert.rejects(api("GET", "x"), /403/)
  await assert.rejects(api("POST", "x"), /500/)
})

test("the weekly check names what differs and keeps one issue", async () => {
  const releases = { "/repos/AnvionixLabs/geo-consent/releases/latest": { tag_name: "v1.0.0" }, "/repos/x/y/releases/latest": { tag_name: "v2.0.0" } }
  const check = (npm, show) => differences({ github: async (_, path) => releases[path], npmLatest: async () => npm, metadata, repo: "x/y", show })
  assert.deepEqual(await check("1.0.0", () => template), [])
  assert.equal((await check("0.9.0", (ref) => ref)).length, 2)

  const sent = []
  const github = (issues) => async (method, path) => (method === "GET" ? issues : sent.push(`${method} ${path}`))
  await report({ github: github([]), repo: "x/y", problems: ["p"] })
  await report({ github: github([{ title: TITLE, number: 4 }]), repo: "x/y", problems: ["p"] })
  assert.deepEqual(sent, ["POST /repos/x/y/issues", "PATCH /repos/x/y/issues/4"])
})
