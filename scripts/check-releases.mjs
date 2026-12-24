/**
 * Weekly (.github/workflows/weekly.yml): npm serves the package's latest release, and the gallery's metadata.yaml
 * serves this template's latest release. Opens one issue when they differ, or updates the one already open.
 */
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { git, parseMetadata } from "./metadata.mjs"

const PACKAGE = "@anvionixlabs/geo-consent"
export const TITLE = "The published versions differ"

export async function differences({ github, npmLatest, metadata, repo, show = git.show }) {
  const problems = []
  const packageRelease = (await github("GET", "/repos/AnvionixLabs/geo-consent/releases/latest"))?.tag_name
  const onNpm = await npmLatest()
  if (packageRelease !== `v${onNpm}`) problems.push(`npm's latest ${PACKAGE} is ${onNpm}; the package's latest release is ${packageRelease}.`)

  const release = (await github("GET", `/repos/${repo}/releases/latest`))?.tag_name
  const top = parseMetadata(metadata).versions[0].sha
  if (!release) console.log("This template has no release yet: metadata.yaml not compared")
  else if (show(top, "template.tpl") !== show(release, "template.tpl")) {
    problems.push(`metadata.yaml's newest version (${top}) has another template.tpl than the latest release, ${release}. See the Release workflow's last run.`)
  }
  return problems
}

export async function report({ github, repo, problems }) {
  const body = `${problems.map((problem) => `- ${problem}`).join("\n")}\n\nWritten by the weekly check (.github/workflows/weekly.yml). Close it once they agree.`
  const open = await github("GET", `/repos/${repo}/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100`)
  const issue = open.find((item) => item.title === TITLE && !item.pull_request)
  return issue ? github("PATCH", `/repos/${repo}/issues/${issue.number}`, { body }) : github("POST", `/repos/${repo}/issues`, { title: TITLE, body })
}

async function json(url, options) {
  const response = await fetch(url, options)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`${options?.method ?? "GET"} ${url}: ${response.status} ${await response.text()}`)
  return response.json()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GH_TOKEN, GITHUB_REPOSITORY: repo } = process.env
  const headers = { Authorization: `Bearer ${GH_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }
  const github = (method, path, body) => json(`https://api.github.com${path}`, { method, headers, body: body && JSON.stringify(body) })
  const npmLatest = async () => (await json(`https://registry.npmjs.org/${PACKAGE}/latest`)).version
  const problems = await differences({ github, npmLatest, repo, metadata: readFileSync("metadata.yaml", "utf8") })
  for (const problem of problems) console.log(`::warning::${problem}`)
  if (problems.length) await report({ github, repo, problems })
  else console.log("npm, the releases and metadata.yaml agree")
}
