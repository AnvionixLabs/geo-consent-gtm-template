/**
 * metadata.yaml, the list of versions the Community Template Gallery serves:
 * https://developers.google.com/tag-platform/tag-manager/templates/gallery
 *   node scripts/metadata.mjs check       every version is real and complete (needs the whole git history)
 *   node scripts/metadata.mjs add <sha>   puts <sha> on top, with the change notes in $NOTES (release.yml runs it)
 */
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { parse } from "yaml"
import { sections } from "./sandbox.mjs"

const FILE = "metadata.yaml"
const CATEGORIES = new Set(
  ("ADVERTISING AFFILIATE_MARKETING ANALYTICS ATTRIBUTION CHAT CONVERSIONS DATA_WAREHOUSING EMAIL_MARKETING " +
    "EXPERIMENTATION HEAT_MAP LEAD_GENERATION MARKETING PERSONALIZATION REMARKETING SALES SESSION_RECORDING SOCIAL " +
    "SURVEY TAG_MANAGEMENT UTILITY").split(" "),
)

const gitOutput = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
/** Git, as the checks need it; tests pass a fake. */
export const git = {
  show: (sha, path) => {
    try {
      return gitOutput("show", `${sha}:${path}`)
    } catch {
      return null
    }
  },
  isAncestor: (older, newer) => {
    try {
      gitOutput("merge-base", "--is-ancestor", older, newer)
      return true
    } catch {
      return false
    }
  },
}

/** Every value as text: a sha of digits only must not become a number. */
export const parseMetadata = (text) => parse(text, { schema: "failsafe" })

/** What the gallery would miss in a template.tpl. */
export function templateProblems(text) {
  const part = sections(text)
  const problems = ["TERMS_OF_SERVICE", "INFO", "TEMPLATE_PARAMETERS", "SANDBOXED_JS_FOR_WEB_TEMPLATE", "WEB_PERMISSIONS"].filter((name) => !part[name]).map((name) => `no ___${name}___ section`)
  let info = {}
  try {
    info = JSON.parse(part.INFO ?? "{}")
  } catch {
    problems.push("___INFO___ is not JSON")
  }
  for (const key of ["displayName", "description"]) if (!info[key]) problems.push(`___INFO___ has no ${key}`)
  const categories = info.categories ?? []
  if (categories.length < 1 || categories.length > 3) problems.push("___INFO___ needs one to three categories")
  for (const category of categories) if (!CATEGORIES.has(category)) problems.push(`the gallery has no category ${category}`)
  return problems
}

export function metadataProblems(text, repo = git) {
  let metadata
  try {
    metadata = parseMetadata(text)
  } catch (error) {
    return [`not valid YAML: ${error.message}`]
  }
  const problems = []
  for (const key of ["homepage", "documentation"]) if (!/^https:\/\/\S+$/.test(metadata?.[key] ?? "")) problems.push(`${key} must be an https address`)
  const versions = Array.isArray(metadata?.versions) ? metadata.versions : []
  if (!versions.length) problems.push("no versions")
  versions.forEach(({ sha, changeNotes }, i) => {
    const name = `version ${i + 1} (${sha})`
    if (typeof changeNotes !== "string" || !changeNotes.trim()) problems.push(`${name}: no changeNotes`)
    if (!/^[0-9a-f]{40}$/.test(sha ?? "")) return problems.push(`${name}: the sha must be 40 hex characters`)
    if (!repo.isAncestor(sha, "HEAD")) return problems.push(`${name}: not a commit in this branch's history`)
    const newer = versions[i - 1]?.sha
    if (newer && (newer === sha || !repo.isAncestor(sha, newer))) problems.push(`${name}: must be older than the version above it`)
    const template = repo.show(sha, "template.tpl")
    if (template === null) problems.push(`${name}: no template.tpl at that commit`)
    else problems.push(...templateProblems(template).map((problem) => `${name}: ${problem}`))
    if (repo.show(sha, "LICENSE") === null) problems.push(`${name}: no LICENSE at that commit`)
  })
  return problems
}

/** Release notes as plain lines: no headings, no blank lines, no control characters. */
export function changeNotes(body) {
  const lines = body.split(/\r?\n/).map((line) => line.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\ufeff]/g, " ").trim())
  return lines.filter((line) => line && !line.startsWith("#") && !line.startsWith("<!--"))
}

/** metadata.yaml with one more version on top; the comments and the older versions stay as they are. */
export function addVersion(text, sha, body) {
  const notes = changeNotes(body)
  if (!notes.length) throw new Error("The release has no notes: the gallery shows them as the version's change notes")
  const head = /^versions:\n(?: *#.*\n)*/m
  if (!head.test(text)) throw new Error("metadata.yaml has no versions list")
  const entry = `  - sha: ${sha}\n    changeNotes: |-\n${notes.map((line) => `      ${line}\n`).join("")}`
  const older = text.replace(/^ *# Older versions\n/m, "")
  const next = older.replace(head, () => `versions:\n  # Latest version\n${entry}  # Older versions\n`)
  // What Google will read: the new version, then exactly the versions there were.
  const expected = [{ sha, changeNotes: notes.join("\n") }, ...parseMetadata(text).versions]
  if (JSON.stringify(parseMetadata(next).versions) !== JSON.stringify(expected)) throw new Error("metadata.yaml would not read back as written")
  return next
}

function main([command, sha]) {
  const text = readFileSync(FILE, "utf8")
  if (command === "check") {
    const problems = [...metadataProblems(text), ...templateProblems(readFileSync("template.tpl", "utf8")).map((problem) => `template.tpl: ${problem}`)]
    for (const problem of problems) console.log(`FAIL ${problem}`)
    console.log(`${FILE}: ${problems.length} problems`)
    if (problems.length) process.exitCode = 1
  } else if (command === "add") {
    const top = parseMetadata(text).versions[0].sha
    if (git.show(sha, "template.tpl") === git.show(top, "template.tpl")) return console.log(`The gallery's version ${top} already has this template.tpl: nothing to add`)
    const next = addVersion(text, sha, process.env.NOTES ?? "")
    const problems = metadataProblems(next)
    if (problems.length) throw new Error(problems.join("; "))
    writeFileSync(FILE, next)
    console.log(`Added ${sha}`)
  } else throw new Error("Usage: metadata.mjs check | add <sha>")
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2))
