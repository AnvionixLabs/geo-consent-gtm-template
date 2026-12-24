/** Needs the package: `pnpm check:package` installs it in .package/ and runs this file too. */
import assert from "node:assert/strict"
import { test } from "node:test"
import { compare, loadPackage } from "../scripts/compare.mjs"
import { readTemplate } from "../scripts/sandbox.mjs"

const template = readTemplate("template.tpl")
const pkg = await loadPackage(".package/node_modules/@anvionixlabs/geo-consent")
const found = (mine, theirs = pkg) => [...compare(mine, theirs).differences.keys()].join("\n")

const inCode = (from, to) => {
  assert.ok(template.code.includes(from), `src/code.js no longer has: ${from}`)
  return { ...template, code: template.code.replace(from, to) }
}

test("a mistake in the template is named", () => {
  const mistakes = [
    ["'SE', 'IS'", "'IS'", /the template doesn't: SE/],
    ["if (appSaysAskFirst() === true)", "if (false)", /granted while the banner has to ask/],
    ["if (!ads) {", "if (false) {", /a refusal is switched on/],
    ["(!gpc || stored.gpc === true)", "true", /against Global Privacy Control/],
    ["stored.analytics === true", "false", /analytics_storage: the template says denied, the package granted/],
    ["country !== 'XX'", "true", /only one side can read/],
  ]
  for (const [from, to, message] of mistakes) assert.match(found(inCode(from, to)), message, from)
})

test("a change in the package is named", () => {
  assert.match(found(template, { ...pkg, CONSENT_REQUIRED_REGIONS: [...pkg.CONSENT_REQUIRED_REGIONS, "IN"] }), /the package asks first in and the template doesn't: IN/)
  const consentValue = (consent) => encodeURIComponent(JSON.stringify({ ...JSON.parse(decodeURIComponent(pkg.consentValue(consent))), v: 2 }))
  assert.match(found(template, { ...pkg, consentValue }), /another format/)
  const checkPolicyVersion = (text) => {
    if (!/^[a-z]+$/.test(text)) throw new Error("no")
  }
  assert.match(found(template, { ...pkg, checkPolicyVersion }), /policyVersion: only one side/)
})
