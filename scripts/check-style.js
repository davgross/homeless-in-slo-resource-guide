#!/usr/bin/env node
/**
 * Style suggestions for lines that a change adds or edits. Warnings only:
 * these rules need judgment, so this never fails.
 *
 * Usage: node scripts/check-style.js [--base=REF | --staged]
 */

import { pathToFileURL } from 'node:url';
import { FILES, findLinks, stripComments } from './content-rules.js';
import { loadVersions, warn } from './git-content.js';

/** Lines of `after` that `before` does not have: [{ raw, text, line }]. text has comments blanked. */
export function changedLines(before, after) {
  const old = new Map();
  for (const l of before.split('\n')) old.set(l.trim(), (old.get(l.trim()) ?? 0) + 1);
  const text = stripComments(after).split('\n');
  return after.split('\n').flatMap((raw, i) => {
    const left = old.get(raw.trim()) ?? 0;
    if (left) { old.set(raw.trim(), left - 1); return []; }
    return raw.trim() ? [{ raw, text: text[i], line: i + 1 }] : [];
  });
}

/** The line as a reader sees it: link text without targets, no tags. */
const visible = s => s.replace(/<[^>]*>/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim();

const ABBREVIATION = /(?:^|[\s(“.])(?:[A-Z]|St|Ste|Dr|Mr|Mrs|Ms|Jr|Sr|Sra|Ave|Blvd|Rd|Ln|Ct|Hwy|Apt|Inc|No|Lic|vs|EE|UU|p\.ej|a\.k\.a|e\.g|i\.e|etc|Jan|Feb|Mar|Apr|Aug|Sept?|Oct|Nov|Dec)$/;

export function hasSeveralSentences(line) {
  if (/^\s*(#|\||<(?!a\b))/.test(line)) return false; // headings, tables, HTML blocks
  const s = visible(line).replace(/^(?:>|\s|[-*] |\d+\. )+/, '').replace(/\([^()]*\)/g, '');
  return [...s.matchAll(/[.!?][”’*]*\s+(?=[“*¿¡]*[A-ZÁÉÍÓÚÑ])/g)].some(m => !ABBREVIATION.test(s.slice(0, m.index)));
}

const phones = s => findLinks(s).filter(l => /^(tel|sms):/.test(l.url)).map(l => l.url.match(/\d{3}-\d{3}-\d{4}/)?.[0]).filter(Boolean);

/** Details that go out of date, and so need a source. */
const facts = s => [
  ...phones(s),
  ...(s.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? []),
  ...(visible(s).match(/\$\d[\d,.]*|\b\d{1,2}(?::\d{2})?(?:am|pm)\b/g) ?? []),
];

// SLO County only: addresses outside the county should keep their state and zip code.
const COUNTY_ZIP = /,? CA,? (?:934(?:0\d|1[0-2]|2[0-48]|3[0235]|4[2-9]|5[1-3]|61|65|83))\b/;

/**
 * Directory order is letter by letter: spaces and punctuation do not count,
 * nor does a leading article, and "St." sorts as "Saint".
 */
export const sortKey = name => name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/^(?:the|el|la|los|las) /, '').replace(/\bst\. /g, 'saint ').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');

export function checkStyle(versions) {
  const issues = [];
  const directoryPhones = new Set(phones(stripComments(versions['Directory.md'].after)));
  for (const [file, { before, after }] of Object.entries(versions)) {
    const es = /_es\.md$/.test(file);
    const changed = changedLines(before, after);
    const add = (line, rule, message) => issues.push({ file, line, rule, message });
    const allLines = after.split('\n');
    for (const { raw, text, line } of changed) {
      if (hasSeveralSentences(text)) add(line, 'one-sentence-per-line', 'Put each sentence on its own line');
      if (/\bNorth County\b/.test(visible(text).replace(/[“*]?North County (?:[A-Z][\w’]+)|(?:Campus|Campus de) North County/g, ''))) {
        add(line, 'north-county', `Use “${es ? 'el norte del Condado de SLO' : 'northern SLO County'}” unless “North County” is part of a name`);
      }
      if (COUNTY_ZIP.test(visible(text)) && !/mailing address|dirección postal|P\.\s?O\. Box/i.test(text)) {
        add(line, 'zip-code', 'Leave out the state and zip code, unless this is mainly a mailing address');
      }
      // The Spanish pages carry copies of the English comments, so these two
      // are reported once, for the English page.
      if (!es && !file.startsWith('About')) {
        const commented = raw.includes('<!--') || allLines[line]?.trim().startsWith('<!--');
        const fresh = commented ? [] : [...new Set(facts(text))].filter(f => !before.includes(f));
        if (fresh.length) add(line, 'source', `Add a <!-- Source: … --> comment for ${fresh.join(', ')}`);
      }
      if (file === 'Resource guide.md') {
        for (const p of new Set(phones(text))) {
          if (directoryPhones.has(p) && !before.includes(p)) add(line, 'directory-duplicate', `${p} is already in the Directory; link to that entry instead, unless this is special contact information`);
        }
      }
    }
    if (file.startsWith('Directory')) {
      const changedLineNumbers = new Set(changed.map(c => c.line));
      const headings = stripComments(after).split('\n')
        .map((l, i) => ({ name: visible(l.slice(3)), line: i + 1, heading: l.startsWith('## ') })).filter(h => h.heading);
      for (let i = 1; i < headings.length; i++) {
        const [a, b] = [headings[i - 1], headings[i]];
        if (sortKey(b.name) < sortKey(a.name) && [a, b].some(h => changedLineNumbers.has(h.line))) {
          add(changedLineNumbers.has(b.line) ? b.line : a.line, 'alphabetical', `“${b.name}” should come before “${a.name}” (letter by letter, ignoring spaces)`);
        }
      }
    }
  }
  return issues;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const issues = checkStyle(loadVersions(FILES, process.argv.slice(2)));
  issues.forEach(warn);
  console.log(issues.length ? `⚠ Style: ${issues.length} suggestion(s)` : '✓ Style: no suggestions for the changed lines');
}
