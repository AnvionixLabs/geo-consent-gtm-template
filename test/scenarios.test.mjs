import assert from "node:assert/strict"
import { test } from "node:test"
import { applied, readTemplate } from "../scripts/sandbox.mjs"
import { runAll, runScenario } from "../scripts/scenarios.mjs"
import { TEMPLATE_GLOBALS, syntaxProblems } from "../scripts/syntax.mjs"

const template = readTemplate("template.tpl")
const broken = (from, to) => {
  assert.ok(template.code.includes(from), `src/code.js no longer has: ${from}`)
  return { ...template, code: template.code.replace(from, to) }
}

test("the scenarios catch a mistake in the template", () => {
  assert.deepEqual(runAll(template).failures, [])
  const mistakes = [
    ["'NO'];", "];"], // a region lost
    ["(!gpc || stored.gpc === true)", "true"], // GPC ignored for a stored choice
    ["if (!ads) {", "if (false) {"], // an old refusal forgotten
    ["return data.askWhenUnknown === true;", "return false;"], // an unreadable location treated as known
    ["data.gtmOnSuccess();", ""],
  ]
  for (const [from, to] of mistakes) assert.notDeepEqual(runAll(broken(from, to)).failures, [], from)
})

test("a scenario never passes silently", () => {
  const run = (code) => () => runScenario(template, { code })
  assert.throws(run("assertThat(1).isEqual(1);"), /Unknown matcher/)
  assert.throws(run("assertApi('gtagSet').wasCalledTwice();"), /Unknown matcher/)
  assert.throws(run("mock('sendPixel', 1); assertThat(1).isDefined();"), /not an API/)
  assert.throws(run("assertApi('sendPixel').wasNotCalled();"), /not an API/)
  assert.throws(run("runCode({});"), /asserts nothing/)
  assert.throws(run("fail('no');"), /no/)
  assert.throws(run("assertThat([1, 2]).containsExactly(1);"))
  assert.throws(run("runCode({}); assertApi('updateConsentState').wasCalled();"))
})

test("an API needs its permission, mocked or not", () => {
  const without = (name) => ({ ...template, permissions: { ...template.permissions, [name]: undefined } })
  for (const name of Object.keys(template.permissions)) assert.match(runAll(without(name)).failures.join("\n"), /no permission/, name)
})

test("JavaScript the sandbox lacks is refused", () => {
  assert.deepEqual(syntaxProblems(template.code, TEMPLATE_GLOBALS), [])
  const refused = [
    "const a = /x/;", "const a = new Date();", "class A {}", "const f = async () => 1;", "function* g() {}", "const a = window;",
    "const a = document.cookie;", "const a = Object.keys(data);", "const a = `x`;", "const { a } = data;", "const a = [...data.b];",
    "const a = data?.b;", "const a = data.b ?? 1;", "const f = (a = 1) => a;", "for (const a of data.b) {}", "const a = data.b.includes('x');",
    "const a = 'x'.startsWith('x');", "const a = this;", "try { data.b(); } catch (e) {}", "const sendPixel = require('sendPixel');",
    "const JSON = require('JSON'); JSON.rawJSON('1');", "const a = JSON.parse('1');", "const a = data.b.constructor;", "const a = { data };",
    "const a = 2 ** 2;", "const a = 1n;", "const a = data.b['trim']();", "const a = Math.max(1, 2);",
  ]
  for (const code of refused) assert.notDeepEqual(syntaxProblems(code, TEMPLATE_GLOBALS), [], code)
})

test("Google's rule: the most specific region, then an update", () => {
  const defaults = [{ s: "a" }, { s: "b", region: ["CA"] }, { s: "c", region: ["CA-QC"] }]
  const at = (place, updates = []) => applied({ defaults, updates }, "s", place)
  assert.deepEqual([at("US"), at("CA"), at("CA-ON"), at("CA-QC"), at(null), at("CA-QC", [{ s: "d" }])], ["a", "b", "b", "c", "a", "d"])
})
