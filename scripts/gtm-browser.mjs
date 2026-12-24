/**
 * Opens a page with the real gtm.js of the test container and checks the consent Google Tag Manager applied.
 *   PUBLIC_ID=GTM-… VERSION=12 node scripts/gtm-browser.mjs     (after gtm-publish.mjs, whose SETTINGS it expects)
 *
 * What it proves about regions: GitHub's runners are in the United States, so Google picks the default for US.
 * That a visitor whom Google itself places in the EEA, the UK, Switzerland or Quebec is denied can't be seen from
 * there; compare.mjs covers it with a model of Google's rule. The location cookie (`ci_geo`) works anywhere.
 */
import { createServer } from "node:http"
import { pathToFileURL } from "node:url"
import { chromium } from "playwright"

const LIMIT = 20 * 60_000 // gtm.js is cached for 15 minutes
const choice = (analytics, ads, pv) => encodeURIComponent(JSON.stringify({ v: 1, analytics, ads, gpc: false, pv, ts: 1 }))
const [on, off] = ["granted", "denied"]

export const VISITORS = [
  { name: "no cookies, in the US", cookies: {}, analytics: on, ads: on },
  { name: "location cookie DE", cookies: { ci_geo: "DE" }, analytics: off, ads: off },
  { name: "location cookie US", cookies: { ci_geo: "US" }, analytics: on, ads: on },
  { name: "a stored refusal", cookies: { ci_consent: choice(false, false, "2") }, analytics: off, ads: off },
  { name: "a stored grant, location cookie DE", cookies: { ci_geo: "DE", ci_consent: choice(true, true, "2") }, analytics: on, ads: on },
  { name: "a grant under an older policy, location cookie DE", cookies: { ci_geo: "DE", ci_consent: choice(true, true, "1") }, analytics: off, ads: off },
  { name: "ads refused under an older policy, in the US", cookies: { ci_consent: choice(true, false, "1") }, analytics: on, ads: off },
  { name: "Global Privacy Control, in the US", cookies: {}, gpc: true, analytics: on, ads: off },
]

/** The container version a gtm.js file holds. */
export const versionOf = (script) => /"resource":\s*\{\s*"version":\s*"(\d+)"/.exec(script)?.[1]

/** The consent state in the page, from the store Google's own tags read: an update, else the default it picked. */
export function readConsent() {
  const entries = globalThis.google_tag_data?.ics?.entries ?? {}
  const read = (signal) => {
    const { update, default: fallback } = entries[signal] ?? {}
    const value = update ?? fallback
    return value === undefined ? "unset" : value ? "granted" : "denied"
  }
  return Object.fromEntries(["analytics_storage", "ad_storage", "ad_user_data", "ad_personalization"].map((signal) => [signal, read(signal)]))
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms))

async function untilServed(url, version) {
  for (const start = Date.now(); ; await wait(20_000)) {
    const response = await fetch(url, { cache: "no-store" })
    const served = response.ok ? versionOf(await response.text()) : `HTTP ${response.status}`
    if (served === version) return
    if (Date.now() - start > LIMIT) throw new Error(`After ${LIMIT / 60_000} minutes gtm.js still serves ${served}, not version ${version}`)
    console.log(`gtm.js serves ${served}, waiting for version ${version}`)
  }
}

async function visit(browser, address, gtm, version, visitor) {
  // Another of Google's servers may still answer with the version before.
  for (const start = Date.now(); ; await wait(20_000)) {
    const context = await browser.newContext()
    try {
      await context.addCookies(Object.entries(visitor.cookies).map(([name, value]) => ({ name, value, url: address })))
      if (visitor.gpc) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true }))
      const page = await context.newPage()
      const script = page.waitForResponse((response) => response.url() === gtm)
      await page.goto(address, { waitUntil: "load" })
      const served = versionOf(await (await script).text())
      if (served === version) {
        await page.waitForFunction(() => globalThis.dataLayer?.some((entry) => entry.event === "gtm.load"))
        await wait(1000)
        return await page.evaluate(readConsent)
      }
      if (Date.now() - start > LIMIT) throw new Error(`The browser still gets version ${served}, not ${version}`)
    } finally {
      await context.close()
    }
  }
}

export async function run({ publicId, version }) {
  const gtm = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(publicId)}`
  const html = `<!doctype html><title>Template test</title><script>window.dataLayer=[{"gtm.start":Date.now(),event:"gtm.js"}]</script><script async src="${gtm}"></script>`
  const server = createServer((_, response) => response.setHeader("Content-Type", "text/html").end(html))
  await new Promise((done) => server.listen(0, "127.0.0.1", done))
  const address = `http://localhost:${server.address().port}/`
  const browser = await chromium.launch()
  let failed = 0
  try {
    await untilServed(gtm, version)
    for (const visitor of VISITORS) {
      const state = await visit(browser, address, gtm, version, visitor)
      const { analytics, ads } = visitor
      const expected = { analytics_storage: analytics, ad_storage: ads, ad_user_data: ads, ad_personalization: ads }
      const ok = Object.keys(expected).every((signal) => state[signal] === expected[signal])
      if (!ok) failed++
      console.log(`${ok ? "ok  " : "FAIL"} ${visitor.name}: ${JSON.stringify(state)}${ok ? "" : `, expected ${JSON.stringify(expected)}`}`)
    }
  } finally {
    await browser.close()
    server.close()
  }
  return failed
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const failed = await run({ publicId: process.env.PUBLIC_ID, version: process.env.VERSION })
  if (failed) process.exitCode = 1
}
