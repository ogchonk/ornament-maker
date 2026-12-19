// Makes a visitor's SVG safe to keep and hand on: nothing in it runs, and nothing in it reaches outside the file.
// The string helpers are plain functions so they can be tested without a browser; the two functions at the end walk a parsed SVG.

const SVG_NS = 'http://www.w3.org/2000/svg', XHTML_NS = 'http://www.w3.org/1999/xhtml';
const SAFE = /^(#|data:image\/)/i;

/** CSS with its comments gone and letters written as escapes (u\72l) written as letters, so no spelling hides a url or an import. */
export function plainCss(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\\([0-9a-f]{1,6})\s?|\\([^\n0-9a-f])/gi, (all, hex, other) => {
      const ch = hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : other;
      return /^[a-z]$/i.test(ch) ? ch : all;
    });
}

/** Index just after the closing quote of the string that opens at `i`, or -1 when it never closes. */
function endOfString(css, i) {
  for (let j = i + 1; j < css.length; j++) {
    if (css[j] === '\\') j++; else if (css[j] === css[i]) return j + 1;
  }
  return -1;
}
/** Index just after the parenthesis that closes the one at `open`, counting nested ones and skipping strings; -1 when it never closes. */
function endOfCall(css, open) {
  let depth = 0;
  for (let j = open; j < css.length; j++) {
    const c = css[j];
    if (c === '"' || c === "'") { const e = endOfString(css, j); if (e < 0) return -1; j = e - 1; } else if (c === '\\') j++; else if (c === '(') depth++; else if (c === ')' && --depth === 0) return j + 1;
  }
  return -1;
}

/**
 * CSS with every reference that leaves the file taken out: { css, removed }. Pictures kept as data: and ids in this file stay.
 * Strings and brackets are read as whole units, so a semicolon inside a quoted address does not end an @import, and a call
 * left open at the end of the value is dropped with everything after it.
 */
export function cleanCss(css) {
  const text = plainCss(css), found = /@import\b|(?:-webkit-)?image-set\(|\bsrc\(|\burl\(/gi;
  let out = '', removed = 0, at = 0;
  for (let m; (m = found.exec(text));) {
    out += text.slice(at, m.index);
    const kind = m[0].toLowerCase();
    if (kind === '@import') {
      let j = m.index + kind.length;
      for (; j < text.length; j++) {
        const c = text[j];
        if (c === '"' || c === "'") { const e = endOfString(text, j); if (e < 0) { j = text.length; break; } j = e - 1; } else if (c === '(') { const e = endOfCall(text, j); if (e < 0) { j = text.length; break; } j = e - 1; } else if (c === ';') { j++; break; }
      }
      removed++; at = j; found.lastIndex = j; continue;
    }
    const open = m.index + m[0].length - 1, end = endOfCall(text, open);
    if (end < 0) { removed++; out += 'none'; at = text.length; break; }
    const arg = text.slice(open + 1, end - 1).trim().replace(/^(["'])(.*)\1$/s, '$2').trim();
    if (kind === 'url(' && SAFE.test(arg)) out += text.slice(m.index, end); else { removed++; out += 'none'; }
    at = end; found.lastIndex = end;
  }
  return { css: out + text.slice(at), removed };
}

/** `url(#id)` written as `url(#prefix-id)` for every id in `ids`. */
export const mapRefs = (text, ids, prefix) => text.replace(/url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/g, (all, q, id) => (ids.has(id) ? `url(${q}#${prefix}${id}${q})` : all));

const splitList = (text) => {
  const parts = []; let depth = 0, from = 0;
  for (let i = 0; i < text.length; i++) {
    if ('([' .includes(text[i])) depth++; else if (')]'.includes(text[i])) depth--; else if (text[i] === ',' && !depth) { parts.push(text.slice(from, i)); from = i + 1; }
  }
  return [...parts, text.slice(from)];
};

function scopeSelector(selector, root, ids, prefix) {
  const s = selector.trim().replace(/#([A-Za-z_][\w-]*)/g, (all, id) => (ids.has(id) ? `#${prefix}${id}` : all));
  const top = /^(:root|html|body)(?![\w-])/i.exec(s);
  return top ? root + s.slice(top[0].length) : `${root} ${s}`;
}

/**
 * The same CSS with every rule limited to what is inside `root` (a selector), ids renamed to `prefix` + id, and `url(#id)` following them.
 * Rules aimed at the page itself (:root, html, body) aim at `root`. Keyframes and font rules are kept as they are.
 */
export function scopeCss(css, root, ids, prefix) {
  const text = mapRefs(css, ids, prefix);
  const rules = (src) => {
    let out = '', i = 0;
    while (i < src.length) {
      const open = src.indexOf('{', i), semi = src.indexOf(';', i);
      if (open < 0 || (semi >= 0 && semi < open)) {
        const end = semi >= 0 ? semi + 1 : src.length;
        out += src.slice(i, end); i = end; continue;
      }
      let depth = 1, j = open + 1;
      while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
      const head = src.slice(i, open).trim(), body = src.slice(open + 1, j - 1);
      if (head.startsWith('@')) out += /^@(media|supports|layer|container|document)\b/i.test(head) ? `${head}{${rules(body)}}` : `${head}{${body}}`;
      else out += `${splitList(head).map((p) => scopeSelector(p, root, ids, prefix)).join(',')}{${body}}`;
      i = j;
    }
    return out;
  };
  return rules(text);
}

const ARIA_IDS = ['aria-labelledby', 'aria-describedby', 'aria-owns', 'aria-controls', 'aria-flowto', 'aria-activedescendant', 'aria-details', 'aria-errormessage'];

/**
 * Cleans a parsed SVG in place so nothing in it runs and nothing in it reaches outside the file. Returns how many visible things
 * had to go: pictures and web pages that were linked, and colours or filters taken from other files.
 */
export function cleanDocument(doc) {
  let visible = 0;
  for (const el of [...doc.getElementsByTagName('*')]) {
    if (!doc.documentElement.contains(el)) continue;
    // Only SVG belongs here: an HTML frame, picture, object or page-level tag from another namespace goes. Editor metadata goes quietly.
    if (el.namespaceURI !== SVG_NS) { if (el.namespaceURI === XHTML_NS) visible++; el.remove(); continue; }
    const name = el.localName.toLowerCase();
    if (name === 'script' || name === 'foreignobject') { if (name !== 'script') visible++; el.remove(); continue; }
    if (/^(animate|set|animatemotion|animatetransform)$/.test(name)) {
      const target = el.getAttribute('attributeName') ?? '';
      const away = ['to', 'from', 'by', 'values'].some((a) => { const v = el.getAttribute(a); return v && cleanCss(v).removed; });
      if (/href|^on/i.test(target) || away) { el.remove(); continue; }
    }
    if (name === 'style') {
      const { css, removed } = cleanCss(el.textContent);
      el.textContent = css; visible += removed; continue;
    }
    for (const attr of [...el.attributes]) {
      const key = attr.name.toLowerCase(), value = attr.value;
      if (key.startsWith('on')) el.removeAttributeNode(attr);
      else if (attr.localName.toLowerCase() === 'href') {
        if (!SAFE.test(value.trim())) { el.removeAttributeNode(attr); if (/^(image|feimage|use)$/.test(name)) visible++; }
      } else if (/url\(|@import|image-set|src\(|\\/i.test(value)) {
        const { css, removed } = cleanCss(value);
        if (css !== value) { el.setAttributeNS(attr.namespaceURI, attr.name, css); visible += removed; }
      }
    }
  }
  return { visible };
}

/**
 * Renames every id in a cleaned SVG element (and everything that points at one) to `prefix` + id, and limits its style rules
 * to what is inside `root`, so it can sit inside another SVG without touching it or being touched.
 */
export function namespace(svg, prefix, root) {
  const all = [svg, ...svg.getElementsByTagName('*')], ids = new Set(all.filter((e) => e.id).map((e) => e.id));
  for (const el of all) {
    for (const attr of [...el.attributes]) {
      const key = attr.name.toLowerCase();
      let value = attr.value;
      if (key === 'id') value = prefix + value;
      else if (attr.localName.toLowerCase() === 'href') value = /^#/.test(value.trim()) && ids.has(value.trim().slice(1)) ? `#${prefix}${value.trim().slice(1)}` : value;
      else if (ARIA_IDS.includes(key)) value = value.split(/\s+/).map((id) => (ids.has(id) ? prefix + id : id)).join(' ');
      else value = mapRefs(value, ids, prefix);
      if (value !== attr.value) el.setAttributeNS(attr.namespaceURI, attr.name, value);
    }
    if (el.localName.toLowerCase() === 'style') el.textContent = scopeCss(el.textContent, root, ids, prefix);
  }
}
