// Minimal GitHub Actions workflow reader (no dependencies), used by the CI policy contracts.
// Supports the YAML subset the workflows use: block maps, block/flow sequences, quoted and plain
// scalars, block scalars (| and >) and trailing comments. Not a general YAML parser.
import { readFileSync } from "node:fs";

const KEY = /^([^:]+?):(?:\s+(.*))?$/;

const indentOf = line => line.match(/^\s*/)[0].length;

export function stripComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"') { quote = char; continue; }
    if (char === "#" && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i).trimEnd();
  }
  return line.trimEnd();
}

function unquote(text) {
  const trimmed = text.trim();
  if (trimmed.length >= 2 && ((trimmed[0] === '"' && trimmed.at(-1) === '"') || (trimmed[0] === "'" && trimmed.at(-1) === "'"))) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

function scalarValue(text) {
  const value = text.trim();
  if (value === "{}") return {};
  if (value === "[]") return [];
  if (value.startsWith("[") && value.endsWith("]")) {
    return value.slice(1, -1).split(",").map(part => scalarValue(part)).filter(part => part !== "");
  }
  return unquote(value);
}

function readBlock(entries, start, parentIndent, style) {
  const body = [];
  let i = start;
  while (i < entries.length && entries[i].ind > parentIndent) body.push(entries[i++].raw);
  const filled = body.filter(line => line.trim() !== "");
  const cut = filled.length ? Math.min(...filled.map(indentOf)) : 0;
  const lines = body.map(line => line.slice(cut));
  return [style === ">" ? lines.join(" ").trim() : lines.join("\n"), i];
}

function parseMap(entries, start, indent) {
  const map = {};
  let i = start;
  while (i < entries.length) {
    const entry = entries[i];
    if (entry.ind < indent) break;
    if (entry.ind > indent) throw new Error(`unexpected indent at: ${entry.raw}`);
    if (entry.isSeq) break;
    const match = KEY.exec(entry.text);
    if (!match) throw new Error(`not a mapping line: ${entry.raw}`);
    const key = unquote(match[1]);
    const rest = (match[2] ?? "").trim();
    i++;
    if (/^[|>][+-]?$/.test(rest)) {
      const [value, next] = readBlock(entries, i, indent, rest[0]);
      map[key] = value;
      i = next;
    } else if (rest === "") {
      if (i < entries.length && entries[i].ind > indent) {
        const [value, next] = parseBlock(entries, i);
        map[key] = value;
        i = next;
      } else {
        map[key] = null;
      }
    } else {
      map[key] = scalarValue(rest);
    }
  }
  return [map, i];
}

function parseSeq(entries, start, indent) {
  const list = [];
  let i = start;
  while (i < entries.length && entries[i].ind === indent && entries[i].isSeq) {
    const entry = entries[i];
    const rest = entry.text.replace(/^-\s*/, "");
    if (KEY.test(rest)) {
      entries[i] = { ...entry, ind: indent + 2, text: rest, raw: " ".repeat(indent + 2) + rest, isSeq: false };
      const [value, next] = parseMap(entries, i, indent + 2);
      list.push(value);
      i = next;
    } else {
      list.push(scalarValue(rest));
      i++;
    }
  }
  return [list, i];
}

function parseBlock(entries, start) {
  return entries[start].isSeq ? parseSeq(entries, start, entries[start].ind) : parseMap(entries, start, entries[start].ind);
}

export function parseYaml(source) {
  const raw = source.replace(/\r\n/g, "\n").split("\n");
  const inBlock = new Set();
  let blockIndent = -1;
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i];
    if (blockIndent >= 0) {
      if (line.trim() === "" || indentOf(line) > blockIndent) { inBlock.add(i); continue; }
      blockIndent = -1;
    }
    const header = /^(\s*)[^:#]+:\s*[|>][+-]?\s*$/.exec(line);
    if (header) blockIndent = header[1].length;
  }
  const entries = [];
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i];
    if (line.trim() === "") continue;
    if (inBlock.has(i)) { entries.push({ ind: indentOf(line), raw: line, text: line.trim(), isSeq: false }); continue; }
    const text = stripComment(line).trim();
    if (text === "") continue;
    entries.push({ ind: indentOf(line), raw: line, text, isSeq: /^-(\s|$)/.test(text) });
  }
  if (!entries.length) return {};
  const [doc] = parseBlock(entries, 0);
  return doc;
}

export function readWorkflow(path) {
  return parseYaml(readFileSync(path, "utf8"));
}

const TOKEN = /\s*(&&|\|\||==|!=|!|\(|\)|,|'(?:[^']|'')*'|[A-Za-z_][\w-]*(?:\.[\w*-]+)*|\d+|true|false|null)/y;

function tokenize(expression) {
  const tokens = [];
  let index = 0;
  while (index < expression.length) {
    TOKEN.lastIndex = index;
    const match = TOKEN.exec(expression);
    if (!match) {
      if (expression.slice(index).trim() === "") break;
      throw new Error(`cannot tokenize: ${expression.slice(index)}`);
    }
    tokens.push(match[1]);
    index = TOKEN.lastIndex;
  }
  return tokens;
}

function lookup(path, context) {
  const walk = (node, parts, at) => {
    if (at === parts.length) return node;
    if (node === null || node === undefined) return null;
    if (parts[at] === "*") return Array.isArray(node) ? node.flatMap(item => walk(item, parts, at + 1)) : null;
    return walk(node[parts[at]], parts, at + 1);
  };
  return walk(context, path.split("."), 0);
}

const truthy = value => Boolean(value) && !(typeof value === "string" && value === "") && !(Array.isArray(value) && value.length === 0);

export function evaluateIf(expression, context) {
  if (expression === undefined || expression === null || String(expression).trim() === "") return true;
  const tokens = tokenize(String(expression));
  let at = 0;
  const peek = () => tokens[at];
  const eat = token => (tokens[at] === token ? (at++, true) : false);
  const call = (name, args) => {
    switch (name) {
      case "always": return true;
      case "success": return Object.values(context.needs ?? {}).every(n => n.result === "success" || n.result === "skipped");
      case "failure": return Object.values(context.needs ?? {}).some(n => n.result === "failure");
      case "cancelled": return Object.values(context.needs ?? {}).some(n => n.result === "cancelled");
      case "contains": return Array.isArray(args[0]) ? args[0].map(String).includes(String(args[1])) : String(args[0] ?? "").includes(String(args[1]));
      default: throw new Error(`unknown function in if: ${name}`);
    }
  };
  const primary = () => {
    if (eat("(")) { const value = or(); eat(")"); return value; }
    const token = tokens[at++];
    if (token === undefined) throw new Error(`unexpected end of if: ${expression}`);
    if (/^'.*'$/s.test(token)) return token.slice(1, -1).replace(/''/g, "'");
    if (token === "true") return true;
    if (token === "false") return false;
    if (token === "null") return null;
    if (/^\d+$/.test(token)) return Number(token);
    if (peek() === "(") {
      at++;
      const args = [];
      if (!eat(")")) {
        do { args.push(or()); } while (eat(","));
        eat(")");
      }
      return call(token, args);
    }
    return lookup(token, context);
  };
  const comparison = () => {
    const left = primary();
    if (eat("==")) return String(left) === String(primary());
    if (eat("!=")) return String(left) !== String(primary());
    return truthy(left);
  };
  const not = () => (eat("!") ? !not() : comparison());
  const and = () => {
    let value = not();
    while (eat("&&")) {
      const right = not();
      value = truthy(value) && truthy(right);
    }
    return value;
  };
  const or = () => {
    let value = and();
    while (eat("||")) {
      const right = and();
      value = truthy(value) || truthy(right);
    }
    return value;
  };
  const result = or();
  if (at !== tokens.length) throw new Error(`trailing tokens in if: ${expression}`);
  return truthy(result);
}

export function eventContext(name, options = {}) {
  const { labels = [], count = "4", results = {} } = options;
  return {
    github: {
      event_name: name,
      event: { pull_request: { labels: labels.map(label => ({ name: label })), base: { sha: "0123456789abcdef" } } },
    },
    needs: {
      server: { result: "success" },
      "mutation-plan": { result: "success", outputs: { count } },
      mutation: { result: "success" },
      "mutation-final": { result: "success" },
      ...results,
    },
  };
}
