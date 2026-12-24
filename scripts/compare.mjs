/**
 * Runs the template and the npm package it mirrors through the same visitors and names what differs.
 *   node scripts/compare.mjs <folder of @anvionixlabs/geo-consent, with its dist/>
 * Node built-ins only: the geo-consent repository runs it from a checkout of this one, against its own build.
 */
import { resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { isDeepStrictEqual as same } from "node:util"
import { applied, compile, readTemplate } from "./sandbox.mjs"

const SIGNALS = ["analytics_storage", "ad_storage", "ad_user_data", "ad_personalization", "functionality_storage", "security_storage"]
const [CONSENT, GEO] = ["xy_consent", "xy_geo"]
const EXTRA = ["IN", "US-CA"]
// The app's location cookie (some unreadable; null = none), and where Google places the visitor (null = it can't).
// Not tried: Google knowing the country but not the province. For "CA" alone the template sends Google "granted",
// where the package, told only "CA", asks first.
const APP_PLACES = ["DE", "US", "US-CA", "IN", "CA", "CA-QC", "CA-ON", "GB", "GB-ENG", "XX", "de", "T", null]
const GOOGLE_PLACES = ["DE", "US-CA", "US-NY", "IN", "CA-QC", "CA-ON", null]

export async function loadPackage(folder) {
  const load = (file) => import(pathToFileURL(resolve(folder, "dist", file)).href)
  return { ...(await load("index.js")), ...(await load("geo/index.js")) }
}

/** Every stored choice worth trying, as cookie values the package itself writes, plus old and broken ones. */
function storedCookies(pkg) {
  const values = [null, "not json", "%", encodeURIComponent('{"v":2,"analytics":true,"ads":true,"gpc":true,"ts":1}')]
  for (const analytics of [true, false]) for (const ads of [true, false]) for (const policyVersion of ["1", "2", undefined]) {
    for (const gpc of [true, false]) values.push(pkg.consentValue({ choice: { analytics, ads }, gpc, ts: 1, policyVersion }))
    // Before 0.3.0 the cookie had no `gpc`.
    values.push(encodeURIComponent(JSON.stringify({ v: 1, analytics, ads, ...(policyVersion && { pv: policyVersion }), ts: 1 })))
  }
  return values
}

/** What the package sends for a visitor: its head defaults, then its controller's updates. */
function runPackage(pkg, { policy, policyVersion, geo, cookies, gpc }) {
  const cookie = Object.entries(cookies).map((pair) => pair.join("=")).join("; ")
  const navigator = { globalPrivacyControl: gpc }
  globalThis.dataLayer = []
  pkg.applyConsentDefaults(policy, { geoCookie: GEO in cookies ? GEO : undefined }, { cookie, navigator })
  const page = { document: { cookie }, location: { hostname: "example.com", protocol: "https:", reload() {} }, navigator }
  pkg.createConsentController({ ...policy, domain: "", cookies: pkg.cookieNames("xy"), policyVersion }, () => page).setGeo(geo)
  const sent = globalThis.dataLayer.map((entry) => Array.from(entry)).filter(([command]) => command === "consent")
  const of = (kind) => sent.filter((entry) => entry[1] === kind).map((entry) => entry[2])
  return { defaults: of("default"), updates: of("update") }
}

/** Compares, and returns the number of visitors tried and what differs: `Map(what → { count, example })`. */
export function compare(template, pkg) {
  const differences = new Map()
  const say = (what, example) => {
    const seen = differences.get(what)
    if (seen) seen.count++
    else differences.set(what, { count: 1, example })
  }
  const run = compile(template)
  const data = { useDefaultRegions: true, extraRegions: [], askWhenUnknown: true, honourGpc: true, gpcSignal: false, cookieName: CONSENT, policyVersion: "", geoCookieName: GEO, waitForUpdate: 500 }

  fixedParts({ template, pkg, run, data, say })

  let visitors = 0
  for (const extra of [[], EXTRA]) for (const ask of [true, false]) for (const policyVersion of [undefined, "2"]) {
    const policy = { extraRegions: extra, requireConsentWhenUnknown: ask }
    const settings = { ...data, extraRegions: extra.map((region) => ({ region })), askWhenUnknown: ask, policyVersion: policyVersion ?? "" }
    for (const app of APP_PLACES) for (const google of GOOGLE_PLACES) for (const value of storedCookies(pkg)) for (const gpc of [true, false]) {
      visitors++
      const cookies = { ...(app && { [GEO]: app }), ...(value && { [CONSENT]: value }) }
      // Without the app's own reading, the package is told what Google sees.
      const geo = pkg.parseGeoValue(app ?? google)
      const sent = run({ ...settings, gpcSignal: gpc }, cookies)
      const state = Object.fromEntries(SIGNALS.map((signal) => [signal, applied(sent, signal, google)]))
      const example = { app, google, stored: value && value !== "%" ? decodeURIComponent(value) : value, gpc, ask, policyVersion, extra, template: state }

      const stored = pkg.parseConsent(value)
      const current = stored && pkg.isCurrentConsent(stored, policyVersion) ? stored : null
      const analytics = state.analytics_storage === "granted"
      const ads = ["ad_storage", "ad_user_data", "ad_personalization"].some((signal) => state[signal] === "granted")
      if (!current && pkg.consentRequired(geo, policy) && (analytics || ads)) say("granted while the banner has to ask", example)
      if (stored && ((!stored.choice.analytics && analytics) || (!stored.choice.ads && ads))) say("a refusal is switched on", example)
      if (gpc && ads && !(current?.choice.ads && current.gpc)) say("ads on against Global Privacy Control, without a choice made under it", example)

      // The template may be stricter in two documented cases: Google can't place the visitor (its default without a
      // region asks first), and a grant given under another policy version (the package keeps it outside the regions).
      const mayBeStricter = (google === null && ask) || (stored && !current)
      const theirs = runPackage(pkg, { policy, policyVersion, geo, cookies, gpc })
      for (const signal of SIGNALS) {
        const expected = applied(theirs, signal, google)
        if (state[signal] === expected || (mayBeStricter && state[signal] === "denied")) continue
        say(`${signal}: the template says ${state[signal]}, the package ${expected}`, example)
      }
    }
  }
  return { visitors, differences }
}

/** The region list, the cookie's format, the wait and the accepted values. */
function fixedParts({ template, pkg, run, data, say }) {
  const regions = run({ ...data, askWhenUnknown: false }).defaults.find((state) => state.region)?.region ?? []
  const missing = pkg.CONSENT_REQUIRED_REGIONS.filter((region) => !regions.includes(region))
  const added = regions.filter((region) => !pkg.CONSENT_REQUIRED_REGIONS.includes(region))
  if (missing.length) say(`regions the package asks first in and the template doesn't: ${missing.join(", ")}`)
  if (added.length) say(`regions the template asks first in and the package doesn't: ${added.join(", ")}`)

  const written = JSON.parse(decodeURIComponent(pkg.consentValue({ choice: { analytics: true, ads: false }, gpc: true, ts: 5, policyVersion: "2" })))
  if (!same(written, { v: 1, analytics: true, ads: false, gpc: true, pv: "2", ts: 5 })) say(`the package's consent cookie has another format: ${JSON.stringify(written)}`)

  const field = (name) => template.fields.find((item) => item.name === name)
  const wait = pkg.consentDefaults(false)[0].wait_for_update
  if (field("waitForUpdate").defaultValue !== wait) say(`wait_for_update: the template's default is ${field("waitForUpdate").defaultValue}, the package's ${wait}`)

  // The package's patterns aren't exported: try every ASCII character and length on both sides. Empty means "not set" in the template.
  const probes = ["XX", "T1", "de"]
  for (let i = 0; i < 128; i++) probes.push(String.fromCharCode(i), `A${String.fromCharCode(i)}`, `DE-${String.fromCharCode(i)}`)
  for (let length = 1; length <= 40; length++) probes.push("a".repeat(length), `DE-${"A".repeat(length)}`)
  const takes = (work) => {
    try {
      work()
      return true
    } catch {
      return false
    }
  }
  const pairs = [
    ["policyVersion", (text) => takes(() => pkg.checkPolicyVersion(text))],
    ["geoCookieName", (text) => takes(() => pkg.consentDefaultsScript(undefined, { geoCookie: text }))],
  ]
  for (const [name, packageTakes] of pairs) {
    const pattern = new RegExp(field(name).valueValidators.find((rule) => rule.type === "REGEX").args[0])
    for (const text of probes) if (pattern.test(text) !== packageTakes(text)) say(`${name}: only one side accepts some values`, text)
  }
  for (const text of probes) {
    // With no regions at all, a readable location gets region defaults, and an unreadable one is denied everywhere.
    const readable = run({ ...data, useDefaultRegions: false }, { [GEO]: text }).defaults.length > 1
    if (readable !== (pkg.parseGeoValue(text) !== null)) say("location cookie: only one side can read some values", text)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const template = readTemplate(fileURLToPath(new URL("../template.tpl", import.meta.url)))
  const { visitors, differences } = compare(template, await loadPackage(process.argv[2]))
  for (const [what, { count, example }] of differences) {
    console.log(`DIFFERS ${what}${example === undefined ? "" : ` (${count} times, first: ${JSON.stringify(example)})`}`)
  }
  console.log(`${visitors} visitors compared, ${differences.size} differences`)
  if (differences.size) process.exitCode = 1
}
