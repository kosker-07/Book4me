// Safe markdown for model answers (#830 F3). Builds DOM nodes with createElement/textContent only: the model's text is never
// parsed as HTML, links are not created, nothing is executed. Supported: headings, bold, italic, inline code, bullet and
// numbered lists, tables, paragraphs with line breaks.
const make = (tag, text) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; return node; };

function inline(parent, text) {
  // **bold**, *italic* / _italic_, `code`; everything else stays plain text
  const pattern = /(\*\*([^*]+)\*\*|`([^`]+)`|\*([^*\s][^*]*)\*|_([^_\s][^_]*)_)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parent.append(text.slice(last, match.index));
    if (match[2] !== undefined) parent.append(make("strong", match[2]));
    else if (match[3] !== undefined) parent.append(make("code", match[3]));
    else parent.append(make("em", match[4] ?? match[5]));
    last = match.index + match[0].length;
  }
  if (last < text.length) parent.append(text.slice(last));
}

const cells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
const isSeparator = (line) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line);
const isRow = (line) => /^\s*\|.*\|\s*$/.test(line);

export function renderMarkdown(source) {
  const fragment = document.createDocumentFragment();
  const lines = String(source ?? "").replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (/^\s*#{1,6}\s*$/.test(line)) { i++; continue; } // #807 REJ-FIX: an empty heading ("## ", "#") is skipped, never a stuck loop
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      const node = make(heading[1].length <= 2 ? "h3" : "h4");
      inline(node, heading[2]);
      fragment.append(node);
      i++;
      continue;
    }
    if (isRow(line) && i + 1 < lines.length && isSeparator(lines[i + 1])) {
      const wrap = make("div"); wrap.className = "md-table-wrap";
      const table = make("table"); const head = make("tr");
      for (const text of cells(line)) { const th = make("th"); inline(th, text); head.append(th); }
      table.append(make("thead")); table.firstChild.append(head);
      const body = make("tbody");
      i += 2;
      while (i < lines.length && isRow(lines[i])) {
        const row = make("tr");
        for (const text of cells(lines[i])) { const td = make("td"); inline(td, text); row.append(td); }
        body.append(row);
        i++;
      }
      table.append(body); wrap.append(table); fragment.append(wrap);
      continue;
    }
    const bullet = /^\s*[-*•]\s+/, numbered = /^\s*\d+[.)]\s+/;
    if (bullet.test(line) || numbered.test(line)) {
      const ordered = numbered.test(line);
      const list = make(ordered ? "ol" : "ul");
      const marker = ordered ? numbered : bullet;
      while (i < lines.length && marker.test(lines[i])) {
        const item = make("li"); inline(item, lines[i].replace(marker, "")); list.append(item); i++;
      }
      fragment.append(list);
      continue;
    }
    const paragraph = make("p");
    let first = true;
    // #807 REJ-FIX: the paragraph always takes its first line, so every pass of the outer loop consumes at least one line (no infinite loop)
    while (i < lines.length && lines[i].trim() && (first || (!/^(#{1,6})\s+/.test(lines[i]) && !bullet.test(lines[i]) && !numbered.test(lines[i])
      && !(isRow(lines[i]) && i + 1 < lines.length && isSeparator(lines[i + 1]))))) {
      if (!first) paragraph.append(make("br"), document.createTextNode("\n")); // the line break stays in the text too (copy / paste, line counts)
      inline(paragraph, lines[i].trim());
      first = false;
      i++;
    }
    fragment.append(paragraph);
  }
  return fragment;
}
