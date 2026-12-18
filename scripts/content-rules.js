/**
 * Content rules for the guide's public markdown files.
 *
 * Pure functions: each takes text and returns a list of issues, so that
 * validate-markdown.js, the pre-commit hook, and the tests can share them.
 * An issue is { level: 'error' | 'warning', rule, file, line, message }.
 *
 * Exceptions live in content-allowlist.json, each with a reason. An issue that
 * can be excepted also has allow: { list, entry }, the entry to add there.
 */

export const PAIRS = [
  ['About.md', 'About_es.md'],
  ['Directory.md', 'Directory_es.md'],
  ['Resource guide.md', 'Resource guide_es.md'],
];
export const FILES = PAIRS.flat();

/** Replace text with spaces, keeping newlines so that line numbers still match. */
const blank = s => s.replace(/[^\n]/g, ' ');

/** Blank out HTML comments, which readers never see. */
export const stripComments = text => text.replace(/<!--[\s\S]*?-->/g, blank);

/** Return a function that converts a character offset to a line number. */
function lineFinder(text) {
  const starts = [0];
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return offset => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
  };
}

const decode = s => s.replace(/&#xA0;|&nbsp;/gi, ' ').replace(/&amp;/g, '&');

/** Every link in the text, in markdown or HTML form: { label, url, index }. */
export function findLinks(text) {
  const links = [];
  for (const m of text.matchAll(/\[([^\]]*)\]\(([^)\s]+)\)/g)) {
    links.push({ label: decode(m[1]), url: decode(m[2]), index: m.index });
  }
  for (const m of text.matchAll(/<a\b[^>]*?\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)) {
    links.push({ label: decode(m[2]), url: decode(m[1]), index: m.index });
  }
  return links.sort((a, b) => a.index - b.index);
}

/** Split a page at its headings: [{ id, heading, line, text }]. id is null if the heading has none. */
export function splitSections(text) {
  const sections = [{ id: null, heading: '', line: 1, lines: [] }];
  text.split('\n').forEach((line, i) => {
    if (/^#{1,6} /.test(line)) {
      sections.push({
        id: line.match(/<a\s+id="([^"]+)"/)?.[1] ?? null,
        heading: line.replace(/^#+ |<[^>]*>/g, '').trim(),
        line: i + 1,
        lines: [],
      });
    }
    sections.at(-1).lines.push(line);
  });
  return sections.map(({ lines, ...s }) => ({ ...s, text: lines.join('\n') }));
}

const TEL = /^tel:\+1-(?:\d{3}-\d{3}-\d{4}|\d{3})(?:;ext=\d+)?$/;
const SMS = /^sms:(?:\+1-\d{3}-\d{3}-\d{4}|\d{3,6})(?:\?&body=.+)?$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KNOWN_SCHEMES = new Set(['http', 'https', 'tel', 'sms', 'mailto']);

const KEYPAD = Object.fromEntries(
  ['ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ']
    .flatMap((letters, i) => [...letters].map(c => [c, String(i + 2)])));

/** The ten digits a displayed phone number (perhaps a mnemonic like 800-RUN-AWAY) stands for, or null. */
export function displayedDigits(label) {
  const m = label.match(/(?<![\w-])\d{3}-[A-Z\d][A-Z\d-]{6,}/);
  if (!m) return null;
  const digits = [...m[0].replace(/-/g, '')].map(c => KEYPAD[c] ?? c).join('');
  return digits.length >= 10 ? digits.slice(0, 10) : null;
}

/** Phone, text, email, and web links: correct form, and the text shown matches the target. */
export function checkLinks(file, text, allow = {}) {
  const issues = [];
  const at = lineFinder(text);
  const add = (index, rule, message, extra = {}) =>
    issues.push({ level: 'error', rule, file, line: at(index), message, ...extra });

  for (const { label, url, index } of findLinks(text)) {
    const scheme = url.match(/^([a-z][a-z.+-]*):/i)?.[1];
    if (!scheme) continue;
    if (!KNOWN_SCHEMES.has(scheme)) {
      add(index, 'link-scheme', `Unknown link type "${scheme}:" in ${url}`);
      continue;
    }
    if (scheme === 'tel' || scheme === 'sms') {
      if (scheme === 'tel' && !TEL.test(url)) {
        add(index, 'phone-link', `Write phone links like tel:+1-805-555-0123 or tel:+1-805-555-0123;ext=4 (found ${url})`);
      }
      if (scheme === 'sms' && !SMS.test(url)) {
        add(index, 'phone-link', `Write text-message links like sms:+1-805-555-0123, sms:12345, or sms:12345?&body=HELLO (found ${url})`);
      }
      if (/\(\d{3}\)|(?<![\d-])\+?1-\d{3}-|\d{3}\.\d{3}\.\d{4}/.test(label)) {
        add(index, 'phone-display', `Show phone numbers as 123-456-7890 (found "${label}")`);
      }
      const shown = displayedDigits(label);
      const dialed = url.replace(/[;?].*$/, '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
      if (shown && dialed.length === 10 && shown !== dialed) {
        add(index, 'phone-mismatch', `Shows "${label}" but the link goes to ${url}`);
      }
      const shownExt = label.match(/\sx(\d+)\b/)?.[1];
      const dialedExt = url.match(/;ext=(\d+)/)?.[1];
      if (scheme === 'tel' && shownExt !== dialedExt && (shownExt || /\d{3}-\d{4}$/.test(label.trim()))) {
        add(index, 'phone-mismatch', `Extension shown (${shownExt ?? 'none'}) does not match the link (${dialedExt ?? 'none'}): ${url}`);
      }
    }
    if (scheme === 'mailto') {
      const address = url.slice(7).split('?')[0];
      if (!EMAIL.test(address)) add(index, 'email-link', `Not a valid email address: ${url}`);
      if (EMAIL.test(label) && label.toLowerCase() !== address.toLowerCase()) {
        add(index, 'email-mismatch', `Shows "${label}" but the link goes to ${address}`);
      }
    }
    if (scheme === 'http' && !(allow.httpHosts ?? []).some(h => h.host === new URL(url).host)) {
      add(index, 'https', `Use https, or add the site to httpHosts in content-allowlist.json if it has no https version: ${url}`,
        { allow: { list: 'httpHosts', entry: { host: new URL(url).host } } });
    }
  }
  return issues;
}

/** Phone numbers and email addresses that are visible but not linked. */
export function checkUnlinked(file, text) {
  const issues = [];
  const at = lineFinder(text);
  const bare = text
    .replace(/<a\b[^>]*>[\s\S]*?<\/a>/g, blank)
    .replace(/\[[^\]]*\]\([^)]*\)/g, blank)
    .replace(/<[^>]*>/g, blank)
    .replace(/https?:\/\/\S+/g, blank);
  for (const m of bare.matchAll(/(?<![\d-])\(?\d{3}\)?[-. ]\d{3}[-.]\d{4}(?![\d-])/g)) {
    issues.push({ level: 'error', rule: 'unlinked-phone', file, line: at(m.index), message: `Link this phone number with tel: or sms: (${m[0]})` });
  }
  for (const m of bare.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) {
    issues.push({ level: 'error', rule: 'unlinked-email', file, line: at(m.index), message: `Link this email address with mailto: (${m[0]})` });
  }
  return issues;
}

/** Every <a> is closed, and none is opened inside another. */
export function checkAnchorTags(file, text) {
  const issues = [];
  const at = lineFinder(text);
  let open = null;
  const unclosed = index => issues.push({ level: 'error', rule: 'html-a', file, line: at(index), message: 'This <a> tag has no closing </a>' });
  for (const m of text.matchAll(/<a\b[^>]*>|<\/a>/g)) {
    if (m[0] === '</a>') {
      if (open === null) issues.push({ level: 'error', rule: 'html-a', file, line: at(m.index), message: 'This </a> has no matching <a>' });
      open = null;
    } else {
      if (open !== null) unclosed(open);
      open = m.index;
    }
  }
  if (open !== null) unclosed(open);
  return issues;
}

// A generous box around SLO County, northern Santa Barbara County included.
const AREA = { lat: [34.8, 35.85], lon: [-121.4, -119.4] };

/** Map links have usable coordinates and a label; far-away places only warn. */
export function checkMapLinks(file, text, allow = {}) {
  const issues = [];
  const at = lineFinder(text);
  for (const m of text.matchAll(/<a\b[^>]*class="map-link"[^>]*>/g)) {
    // About.md shows a sample map link that goes nowhere.
    if (/^About/.test(file) && /href=""/.test(m[0])) continue;
    const data = Object.fromEntries([...m[0].matchAll(/data-([a-z]+)="([^"]*)"/g)].map(a => [a[1], a[2]]));
    const add = (message, extra = {}) => issues.push({ level: 'error', rule: 'map-link', file, line: at(m.index), message, ...extra });
    const missing = ['lat', 'lon', 'zoom'].filter(k => !/^-?\d+(\.\d+)?$/.test(data[k] ?? ''));
    if (!data.label?.trim()) missing.push('label');
    if (missing.length) {
      add(`Map link is missing a valid ${missing.map(k => `data-${k}`).join(', ')}`);
      continue;
    }
    const inside = (v, [min, max]) => v >= min && v <= max;
    if (!(inside(+data.lat, AREA.lat) && inside(+data.lon, AREA.lon)) &&
        !(allow.distantPlaces ?? []).some(p => p.label === data.label)) {
      add(`"${data.label}" is far outside SLO County (${data.lat}, ${data.lon}). If that is right, add it to distantPlaces in content-allowlist.json`,
        { level: 'warning', allow: { list: 'distantPlaces', entry: { label: data.label } } });
    }
  }
  return issues;
}

const FACTS = {
  phone: s => findLinks(s).filter(l => /^(tel|sms):/.test(l.url))
    // Compare the number only: Spanish pages may use another extension or
    // message text to reach Spanish-language help.
    .map(l => l.url.replace(/^\w+:/, '').replace(/[;?].*$/, '').replace(/\D/g, '').replace(/^1(?=\d{3}$|\d{10}$)/, '')),
  email: s => findLinks(s).filter(l => l.url.startsWith('mailto:')).map(l => l.url.slice(7).split('?')[0].toLowerCase()),
  location: s => [...s.matchAll(/data-lat="([^"]*)" data-lon="([^"]*)"/g)].map(m => `${m[1]}, ${m[2]}`),
};

/** Items in a that are not matched one-for-one in b. */
function difference(a, b) {
  const rest = [...b];
  return a.filter(x => {
    const i = rest.indexOf(x);
    if (i === -1) return true;
    rest.splice(i, 1);
    return false;
  });
}

/**
 * The English and Spanish versions of a page must have the same anchors and,
 * section by section, the same phone numbers, emails, and map coordinates.
 */
export function checkParity([enFile, esFile], enText, esText, allow = {}) {
  const issues = [];
  const index = text => {
    const byId = new Map();
    for (const s of splitSections(text)) {
      // Headings without an anchor cannot be matched by name across languages
      // (they are translated), so their content is compared as one group.
      const key = s.id ?? '(no anchor)';
      const prev = byId.get(key);
      byId.set(key, prev ? { ...prev, text: `${prev.text}\n${s.text}` } : s);
    }
    return byId;
  };
  const en = index(enText), es = index(esText);

  // Anchors can also be placed outside headings.
  const ids = text => [...text.matchAll(/<a\s+id="([^"]+)"/g)].map(m => m[1]);
  for (const [from, to, here, there] of [[enText, esText, enFile, esFile], [esText, enText, esFile, enFile]]) {
    const at = lineFinder(from);
    for (const id of difference(ids(from), ids(to))) {
      issues.push({ level: 'error', rule: 'parity-anchor', file: here, line: at(from.indexOf(`id="${id}"`)), message: `Anchor "${id}" is missing from ${there}` });
    }
  }

  const allowed = (kind, file, id, value) => (allow.parity ?? []).some(a =>
    a.kind === kind && a.file === file && a.section === id && a.value === value);

  for (const [id, a] of en) {
    const b = es.get(id);
    if (!b) continue;
    for (const [kind, extract] of Object.entries(FACTS)) {
      const x = extract(a.text), y = extract(b.text);
      for (const [file, other, section, values] of [[enFile, esFile, a, difference(x, y)], [esFile, enFile, b, difference(y, x)]]) {
        for (const value of values) {
          if (allowed(kind, file, id, value)) continue;
          issues.push({
            level: 'error', rule: `parity-${kind}`, file, line: section.line,
            message: `Section "${id}": ${kind} ${value} is not in the same section of ${other}. Fix it, or explain the difference under parity in content-allowlist.json`,
            allow: { list: 'parity', entry: { file, section: id, kind, value } },
          });
        }
      }
    }
  }
  return issues;
}

/** Anchors are unique, and every internal link points at one that exists. */
export function checkAnchors(texts) {
  const issues = [];
  const anchors = new Map();
  for (const [file, text] of Object.entries(texts)) {
    const at = lineFinder(text);
    const seen = new Map();
    for (const m of text.matchAll(/<a\s+id="([^"]+)"/g)) {
      if (seen.has(m[1])) issues.push({ level: 'error', rule: 'duplicate-anchor', file, line: at(m.index), message: `Anchor "${m[1]}" is already used on line ${seen.get(m[1])}` });
      else seen.set(m[1], at(m.index));
    }
    anchors.set(file, seen);
  }
  const referenced = new Map([...anchors.keys()].map(f => [f, new Set()]));
  for (const [file, text] of Object.entries(texts)) {
    const at = lineFinder(text);
    const es = /_es\.md$/.test(file);
    const check = (index, target, id) => {
      // The app opens the page in the reader's language, so a Spanish page's
      // link to Directory.md is really a link to Directory_es.md.
      const actual = es ? target.replace(/(?<!_es)\.md$/, '_es.md') : target;
      if (!anchors.has(actual)) {
        if (FILES.includes(actual)) return; // known page, not part of this run
        issues.push({ level: 'error', rule: 'dead-link', file, line: at(index), message: `Link to unknown page "${target}"` });
      } else {
        referenced.get(actual).add(id);
        if (!anchors.get(actual).has(id)) {
          issues.push({ level: 'error', rule: 'dead-link', file, line: at(index), message: `No anchor "${id}" in ${actual}` });
        }
      }
    };
    for (const { url, index } of findLinks(text)) {
      if (/^[a-z][a-z.+-]*:/i.test(url)) continue;
      const m = url.match(/^([^#?]*)#(.+)$/);
      if (m) check(index, m[1] ? decodeURIComponent(m[1]) : file, m[2]);
    }
    for (const m of text.matchAll(/data-directory-link="([^"]+)"/g)) {
      if (m[1] !== 'example') check(m.index, 'Directory.md', m[1]); // About.md's sample link
    }
  }
  const orphans = [...anchors].flatMap(([file, ids]) =>
    [...ids].filter(([id]) => !referenced.get(file).has(id)).map(([id, line]) => ({ file, id, line })));
  return { issues, orphans };
}

/** Hyphens in day ranges. (The remark rules already catch number ranges.) */
export function checkDayRanges(file, text) {
  const at = lineFinder(text);
  const DAY = '(?:(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|lunes|martes|miércoles|jueves|viernes|sábado|domingo|M|Tu|W|Th|F|Sa|Su|L|Ma|Mi|J|V|S|D)';
  const bare = text.replace(/\]\([^)]*\)|<[^>]*>/g, blank);
  return [...bare.matchAll(new RegExp(`(?<![\\w#-])${DAY}-${DAY}(?![\\w-])`, 'g'))].map(m => ({
    level: 'error', rule: 'day-range', file, line: at(m.index), message: `Use an en-dash in day ranges: ${m[0]}`,
  }));
}

/** Run every rule. texts maps file names to raw markdown. Returns { issues, orphans }. */
export function checkAll(rawTexts, allow = {}) {
  const texts = Object.fromEntries(Object.entries(rawTexts).map(([f, t]) => [f, stripComments(t)]));
  const { issues, orphans } = checkAnchors(texts);
  for (const [file, text] of Object.entries(texts)) {
    issues.push(
      ...checkLinks(file, text, allow),
      ...checkUnlinked(file, text),
      ...checkAnchorTags(file, text),
      ...checkMapLinks(file, text, allow),
      ...checkDayRanges(file, text),
    );
  }
  for (const pair of PAIRS) {
    if (pair.every(f => f in texts)) issues.push(...checkParity(pair, texts[pair[0]], texts[pair[1]], allow));
  }
  return { issues, orphans };
}
