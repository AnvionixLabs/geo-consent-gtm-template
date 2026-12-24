/**
 * Runs the template's own scenarios (src/tests.yaml, the "Tests" tab in Tag Manager) in the stand-in.
 *   node scripts/scenarios.mjs [template.tpl]
 * Test APIs as Google documents them (https://developers.google.com/tag-platform/tag-manager/templates/api#test_apis).
 * An unknown API or matcher fails, and so does a scenario that asserts nothing.
 */
import { isDeepStrictEqual as same } from "node:util"
import { pathToFileURL } from "node:url"
import { parse } from "yaml"
import { APIS, copy, makeRequire, readTemplate } from "./sandbox.mjs"
import { TEMPLATE_GLOBALS, TEST_GLOBALS, syntaxProblems } from "./syntax.mjs"

const isList = (value) => Array.isArray(value) || typeof value === "string"
const has = (list, item) => (typeof list === "string" ? list.includes(item) : list.some((entry) => same(entry, item)))
/** The same values in any order, each as often. */
function sameItems(list, expected) {
  const left = [...list]
  for (const item of expected) {
    const at = left.findIndex((entry) => same(entry, item))
    if (at < 0) return false
    left.splice(at, 1)
  }
  return left.length === 0
}

const MATCHERS = {
  isUndefined: (a) => a === undefined,
  isDefined: (a) => a !== undefined,
  isNull: (a) => a === null,
  isNotNull: (a) => a !== null,
  isFalse: (a) => a === false,
  isTrue: (a) => a === true,
  isFalsy: (a) => !a,
  isTruthy: (a) => Boolean(a),
  isNaN: (a) => Number.isNaN(a),
  isNotNaN: (a) => !Number.isNaN(a),
  isInfinity: (a) => a === Infinity || a === -Infinity,
  isNotInfinity: (a) => a !== Infinity && a !== -Infinity,
  isEqualTo: (a, b) => same(a, b),
  isNotEqualTo: (a, b) => !same(a, b),
  isAnyOf: (a, ...b) => has(b, a),
  isNoneOf: (a, ...b) => !has(b, a),
  isStrictlyEqualTo: (a, b) => a === b,
  isNotStrictlyEqualTo: (a, b) => a !== b,
  isGreaterThan: (a, b) => a > b,
  isGreaterThanOrEqualTo: (a, b) => a >= b,
  isLessThan: (a, b) => a < b,
  isLessThanOrEqualTo: (a, b) => a <= b,
  contains: (a, ...b) => isList(a) && b.every((item) => has(a, item)),
  doesNotContain: (a, ...b) => isList(a) && !b.some((item) => has(a, item)),
  containsExactly: (a, ...b) => Array.isArray(a) && sameItems(a, b),
  doesNotContainExactly: (a, ...b) => Array.isArray(a) && !sameItems(a, b),
  hasLength: (a, b) => isList(a) && a.length === b,
  isEmpty: (a) => isList(a) && a.length === 0,
  isNotEmpty: (a) => isList(a) && a.length > 0,
  isArray: (a) => Array.isArray(a),
  isBoolean: (a) => typeof a === "boolean",
  isFunction: (a) => typeof a === "function",
  isNumber: (a) => typeof a === "number",
  isObject: (a) => typeof a === "object" && a !== null && !Array.isArray(a),
  isString: (a) => typeof a === "string",
}
const CALL_MATCHERS = {
  wasCalled: (calls) => calls.length > 0,
  wasNotCalled: (calls) => calls.length === 0,
  wasCalledWith: (calls, ...args) => calls.some((call) => same(call, args)),
  wasNotCalledWith: (calls, ...args) => !calls.some((call) => same(call, args)),
}

const show = (value) => JSON.stringify(value) ?? String(value)

/** Throws unless the scenario passes. */
export function runScenario(template, { setup = "", code }) {
  const source = `${setup}\n${code}`
  const problems = syntaxProblems(source, TEST_GLOBALS)
  if (problems.length) throw new Error(problems.join("; "))

  const calls = new Map()
  const mocks = new Map()
  const callbacks = ["gtmOnSuccess", "gtmOnFailure"]
  const known = (name, more = []) => {
    if (!Object.hasOwn(APIS, name) && !more.includes(name)) throw new Error(`'${name}' is not an API scripts/sandbox.mjs knows`)
  }
  const require = makeRequire({ permissions: template.permissions, page: { cookies: {}, defaults: [], updates: [] }, calls, mocks })
  let asserted = 0
  const subject = (matchers, value, label) =>
    new Proxy({}, {
      get: (_, name) => (...expected) => {
        if (!Object.hasOwn(matchers, name)) throw new Error(`Unknown matcher .${String(name)}()`)
        asserted++
        if (!matchers[name](value, ...expected)) throw new Error(`${label}: ${show(value)} ${String(name)} ${expected.map(show).join(", ")}`)
      },
    })
  const api = {
    require,
    runCode: (data) => {
      const done = Object.fromEntries(callbacks.map((name) => [name, () => void calls.set(name, [...(calls.get(name) ?? []), []])]))
      return new Function("require", "data", `"use strict";${template.code}`)(require, { ...copy(data ?? {}), ...done })
    },
    mock: (name, value) => (known(name), void mocks.set(name, value)),
    mockObject: (name, value) => (known(name), void mocks.set(name, value)),
    assertThat: (value, message) => subject(MATCHERS, value, message ?? "assertThat"),
    assertApi: (name) => (known(name, callbacks), subject(CALL_MATCHERS, calls.get(name) ?? [], name)),
    fail: (message) => {
      throw new Error(message ?? "fail()")
    },
  }
  new Function(...Object.keys(api), `"use strict";${source}`)(...Object.values(api))
  if (!asserted) throw new Error("The scenario asserts nothing")
}

/** Every scenario's result, plus what the sandbox would refuse in the template's code. */
export function runAll(template) {
  const failures = syntaxProblems(template.code, TEMPLATE_GLOBALS).map((problem) => `template code, ${problem}`)
  const { scenarios, setup, ...rest } = parse(template.tests)
  if (Object.keys(rest).length) failures.push(`tests: unknown keys ${Object.keys(rest).join(", ")}`)
  if (!scenarios?.length) failures.push("tests: no scenarios")
  for (const { name, code } of scenarios ?? []) {
    try {
      runScenario(template, { setup, code })
    } catch (error) {
      failures.push(`"${name}": ${error.message}`)
    }
  }
  return { count: scenarios?.length ?? 0, failures }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { count, failures } = runAll(readTemplate(process.argv[2] ?? "template.tpl"))
  for (const failure of failures) console.log(`FAIL ${failure}`)
  console.log(`${count} scenarios, ${failures.length} problems`)
  if (failures.length) process.exitCode = 1
}
