/**
 * Refuses JavaScript that Tag Manager's sandbox doesn't have, which plain Node would run without complaint.
 * The sandbox is "based on ECMAScript 5.1" plus arrow functions and const/let; no `new`, no `this`, no global
 * objects, and only some methods of the built-in types:
 * https://developers.google.com/tag-platform/tag-manager/templates/sandboxed-javascript
 * https://developers.google.com/tag-platform/tag-manager/templates/standard-library
 * A list of what is allowed, so syntax Google doesn't document is refused too, even if the sandbox may take it.
 */
import { parse } from "acorn"
import { APIS } from "./sandbox.mjs"

const ALLOWED = new Set(
  ("Program VariableDeclaration VariableDeclarator FunctionDeclaration FunctionExpression ArrowFunctionExpression " +
    "BlockStatement ExpressionStatement EmptyStatement IfStatement ForStatement ForInStatement WhileStatement " +
    "DoWhileStatement SwitchStatement SwitchCase BreakStatement ContinueStatement ReturnStatement Identifier Literal " +
    "ArrayExpression ObjectExpression Property MemberExpression CallExpression UnaryExpression BinaryExpression " +
    "LogicalExpression AssignmentExpression UpdateExpression ConditionalExpression SequenceExpression").split(" "),
)
const REFUSED_OPERATORS = new Set(["**", "**=", "??", "??=", "||=", "&&=", "instanceof"])
const METHODS = new Set(
  ("concat every filter forEach indexOf join lastIndexOf map pop push reduce reduceRight reverse shift slice some sort " +
    "splice toString unshift charAt match replace search split substring toLowerCase toLocaleLowerCase toUpperCase " +
    "toLocaleUpperCase trim").split(" "),
)
const REFUSED_PROPERTIES = new Set(["constructor", "prototype", "__proto__"])

export const TEMPLATE_GLOBALS = ["require", "data", "undefined"]
export const TEST_GLOBALS = ["require", "undefined", "runCode", "mock", "mockObject", "assertThat", "assertApi", "fail"]

/** The problems in a piece of sandboxed JavaScript, as `line N: …`; empty = fine. */
export function syntaxProblems(code, globals) {
  let tree
  try {
    tree = parse(code, { ecmaVersion: "latest", allowReturnOutsideFunction: true, locations: true })
  } catch (error) {
    return [error.message]
  }
  const problems = []
  const declared = new Set(globals)
  const objects = new Map() // const JSON = require('JSON') → JSON: its API object
  const used = []
  const say = (node, text) => problems.push(`line ${node.loc.start.line}: ${text}`)
  const required = (node) => (node?.type === "CallExpression" && node.callee.name === "require" ? node.arguments[0]?.value : undefined)

  const declare = (pattern) => {
    if (pattern.type === "Identifier") declared.add(pattern.name)
    else say(pattern, `${pattern.type} where a plain name must be`)
  }

  function visit(node, parent, key) {
    if (!ALLOWED.has(node.type)) return say(node, `${node.type} is not in the sandbox`)
    if (REFUSED_OPERATORS.has(node.operator)) say(node, `the operator ${node.operator} is not in the sandbox`)
    if (node.async || node.generator) say(node, "async functions and generators are not in the sandbox")
    if (node.type === "Literal" && (node.regex || node.bigint)) say(node, `the literal ${node.raw} is not in the sandbox`)
    if (node.type === "Property" && (node.shorthand || node.method || node.computed || node.kind !== "init")) say(node, "only `key: value` properties are in the sandbox")
    if (node.type === "VariableDeclaration" && !["const", "let", "var"].includes(node.kind)) say(node, `${node.kind} is not in the sandbox`)
    if (node.type === "VariableDeclarator") {
      declare(node.id)
      if (APIS[required(node.init)]?.object) objects.set(node.id.name, APIS[required(node.init)].object)
    }
    if (node.params) {
      if (node.id) declare(node.id)
      node.params.forEach(declare)
    }
    if (node.type === "Identifier") {
      const isKey = (parent.type === "MemberExpression" && key === "property" && !parent.computed) || (parent.type === "Property" && key === "key")
      if (!isKey) used.push(node)
    }
    if (node.type === "MemberExpression") {
      const name = node.computed ? node.property.value : node.property.name
      if (REFUSED_PROPERTIES.has(name)) say(node, `.${name} is not in the sandbox`)
    }
    if (node.type === "CallExpression") call(node)
    for (const [name, child] of Object.entries(node)) {
      for (const item of Array.isArray(child) ? child : [child]) if (item && typeof item.type === "string") visit(item, node, name)
    }
  }

  function call(node) {
    const { callee } = node
    if (callee.name === "require") {
      const [api] = node.arguments
      if (api?.type !== "Literal" || !Object.hasOwn(APIS, api.value)) say(node, `require(${api?.raw ?? "…"}): not an API scripts/sandbox.mjs knows`)
    }
    if (callee.type !== "MemberExpression") return
    if (callee.computed) return say(node, "a method called by a computed name can't be checked")
    const { object, property } = callee
    if (object.type === "CallExpression" && ["assertThat", "assertApi"].includes(object.callee.name)) return // the matchers check themselves
    if (object.name === "data" && ["gtmOnSuccess", "gtmOnFailure"].includes(property.name)) return
    const api = objects.get(object.name)
    if (api ? !Object.hasOwn(api, property.name) : !METHODS.has(property.name)) say(node, `the method .${property.name}() is not in the sandbox`)
  }

  visit(tree, null, null)
  for (const node of used) if (!declared.has(node.name)) say(node, `${node.name} is not defined in the sandbox`)
  return problems
}
