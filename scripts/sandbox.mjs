/**
 * A small stand-in for Google Tag Manager: reads template.tpl and runs its code with the sandboxed APIs it uses.
 * Only the APIs below exist, each checked against the template's own permissions; anything else throws, so a new
 * API must be added here, with the permission Google's docs name for it, before a check can pass:
 * https://developers.google.com/tag-platform/tag-manager/templates/api
 * Node built-ins only: the geo-consent repository runs compare.mjs from a plain checkout.
 */
import { readFileSync } from "node:fs"

/** template.tpl's sections by name (`INFO`, `TEMPLATE_PARAMETERS`, `TESTS`…). */
export function sections(text) {
  const parts = text.split(/^___([A-Z_]+)___$/m)
  const found = {}
  for (let i = 1; i < parts.length; i += 2) found[parts[i]] = parts[i + 1].trim()
  return found
}

export function parseTemplate(text) {
  const part = sections(text)
  return {
    info: JSON.parse(part.INFO),
    fields: JSON.parse(part.TEMPLATE_PARAMETERS),
    code: part.SANDBOXED_JS_FOR_WEB_TEMPLATE,
    permissions: permissionsOf(JSON.parse(part.WEB_PERMISSIONS)),
    tests: part.TESTS,
  }
}

export const readTemplate = (path) => parseTemplate(readFileSync(path, "utf8"))

/** Tag Manager's typed values (`{type: 1, string}`, `{type: 2, listItem}`, `{type: 3, mapKey, mapValue}`, `{type: 8, boolean}`) as plain ones. */
function plain(value) {
  if (value.type === 1) return value.string
  if (value.type === 8) return value.boolean
  if (value.type === 2) return value.listItem.map(plain)
  if (value.type === 3) return Object.fromEntries(value.mapKey.map((key, i) => [plain(key), plain(value.mapValue[i])]))
  throw new Error(`Permission value of unknown type ${value.type}`)
}

/** `{ access_consent: { consentTypes: […] }, … }` */
function permissionsOf(list) {
  return Object.fromEntries(list.map(({ instance }) => [instance.key.publicId, Object.fromEntries(instance.param.map((p) => [p.key, plain(p.value)]))]))
}

const refuse = (api, what) => {
  throw new Error(`${api}: the template has no permission for ${what}`)
}

function mayWriteConsent(api) {
  return (permissions, [state]) => {
    const writable = (permissions.access_consent?.consentTypes ?? []).filter((type) => type.write).map((type) => type.consentType)
    for (const type of Object.keys(state)) {
      if (type !== "region" && type !== "wait_for_update" && !writable.includes(type)) refuse(api, `writing ${type}`)
    }
  }
}

function mayReadCookie(permissions, [name]) {
  const allowed = permissions.get_cookies
  if (!allowed || (allowed.cookieAccess !== "any" && !(allowed.cookieNames ?? []).includes(name))) refuse("getCookieValues", `the cookie ${name}`)
}

function mayWriteDataLayer(permissions, [key]) {
  const allowed = permissions.write_data_layer?.keyPatterns ?? []
  for (const name of typeof key === "string" ? [key] : Object.keys(key)) if (!allowed.includes(name)) refuse("gtagSet", `the data layer key ${name}`)
}

const attempt = (work) => {
  try {
    return work()
  } catch {
    return undefined
  }
}

/** Every API the stand-in knows: whether the arguments are permitted, and what it does. `page` is the visitor's side. */
export const APIS = {
  setDefaultConsentState: { allowed: mayWriteConsent("setDefaultConsentState"), run: (page, state) => void page.defaults.push(state) },
  updateConsentState: { allowed: mayWriteConsent("updateConsentState"), run: (page, state) => void page.updates.push(state) },
  getCookieValues: {
    allowed: mayReadCookie,
    run: (page, name, decode = true) => {
      if (!(name in page.cookies)) return []
      const raw = page.cookies[name]
      return [decode ? (attempt(() => decodeURIComponent(raw)) ?? raw) : raw]
    },
  },
  gtagSet: { allowed: mayWriteDataLayer, run: () => undefined },
  makeNumber: { run: (page, value) => Number(value) },
  makeString: { run: (page, value) => String(value) },
  JSON: { object: { parse: (text) => attempt(() => JSON.parse(String(text))), stringify: (value) => attempt(() => JSON.stringify(value)) } },
}

/** What crosses the sandbox's border is copied. */
export function copy(value) {
  if (Array.isArray(value)) return value.map(copy)
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copy(item)]))
  return value
}

/** `require` for one run. `calls` (name → arguments) records every call; `mocks` (name → value or function) replace behaviour, never permissions. */
export function makeRequire({ permissions, page, calls = new Map(), mocks = new Map() }) {
  return (name) => {
    const api = Object.hasOwn(APIS, name) ? APIS[name] : undefined
    if (!api) throw new Error(`require('${name}'): not an API scripts/sandbox.mjs knows`)
    if (api.object) return mocks.has(name) ? mocks.get(name) : api.object
    return (...args) => {
      const given = args.map(copy)
      calls.set(name, [...(calls.get(name) ?? []), given])
      api.allowed?.(permissions, given)
      if (!mocks.has(name)) return copy(api.run(page, ...given))
      const mock = mocks.get(name)
      return typeof mock === "function" ? mock(...given) : mock
    }
  }
}

/** The template's code, ready to run many times: `run(data, cookies)` → the defaults and updates it sent. */
export function compile(template) {
  const code = new Function("require", "data", `"use strict";${template.code}`)
  return (data, cookies = {}) => {
    const page = { cookies, defaults: [], updates: [], done: false }
    code(makeRequire({ permissions: template.permissions, page }), { gtmOnSuccess: () => void (page.done = true), gtmOnFailure() {}, ...data })
    if (!page.done) throw new Error("The template never called gtmOnSuccess")
    return page
  }
}

/**
 * One signal as Google applies it to a visitor it places at `at` (`CA-QC`, `US`, or null when it can't): an update,
 * else the default of the most specific matching region, the last one sent when two match equally.
 */
export function applied({ defaults, updates }, signal, at) {
  const update = updates.findLast((state) => signal in state)
  if (update) return update[signal]
  const from = (region) => defaults.findLast((state) => signal in state && (region ? state.region?.includes(region) : !state.region))
  const match = (at && from(at)) || (at && from(at.split("-")[0])) || from(null)
  return match?.[signal]
}
