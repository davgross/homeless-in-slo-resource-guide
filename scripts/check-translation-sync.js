#!/usr/bin/env node
/**
 * Warn when a section changed in one language but not in the other.
 *
 * Sections are matched by heading anchor, which is the same in both languages
 * (or by position, on pages without anchors).
 * HTML comments and spacing are ignored. A correction that applies to only one
 * language (a typo, say) also triggers this, so it only warns: it exits 0 even
 * when it finds something, unless --strict is given.
 *
 * Usage: node scripts/check-translation-sync.js [--base=REF | --staged] [--strict]
 */

import { pathToFileURL } from 'node:url';
import { PAIRS, FILES, splitSections, stripComments } from './content-rules.js';
import { loadVersions, warn } from './git-content.js';

const plain = text => text.replace(/-{3,}/g, '-').replace(/\s+/g, ' ').trim();

/**
 * Sections by anchor. Headings without one have translated names, so they are
 * matched by position if the page has no anchors at all (About), and otherwise
 * compared as one group (the "See …" entries in the Directory, whose order
 * differs between languages).
 */
function sectionsById(text) {
  const sections = splitSections(stripComments(text));
  const hasAnchors = sections.some(s => s.id);
  const byKey = new Map();
  sections.forEach((s, i) => {
    const key = s.id ? `"${s.id}"` : hasAnchors ? '(headings with no anchor)' : `number ${i}`;
    const prev = byKey.get(key);
    byKey.set(key, prev ? { ...prev, text: `${prev.text} ${plain(s.text)}` } : { line: s.line, text: plain(s.text) });
  });
  return byKey;
}

/** Keys of sections that were added, removed, or edited, with a line number in the new text. */
export function changedSections(before, after) {
  const a = sectionsById(before), b = sectionsById(after);
  const changed = new Map();
  for (const [id, s] of b) if (a.get(id)?.text !== s.text) changed.set(id, s.line);
  for (const id of a.keys()) if (!b.has(id)) changed.set(id, 1);
  return changed;
}

export function findUnsynced(versions) {
  const issues = [];
  for (const [en, es] of PAIRS) {
    const x = changedSections(versions[en].before, versions[en].after);
    const y = changedSections(versions[es].before, versions[es].after);
    for (const [file, other, mine, theirs] of [[en, es, x, y], [es, en, y, x]]) {
      for (const [id, line] of mine) {
        if (!theirs.has(id)) issues.push({ file, line, rule: 'translation-sync', message: `Section ${id} changed here but not in ${other}` });
      }
    }
  }
  return issues;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const issues = findUnsynced(loadVersions(FILES, args));
  issues.forEach(warn);
  console.log(issues.length
    ? `⚠ Translation sync: ${issues.length} section(s) changed in only one language`
    : '✓ Translation sync: every changed section changed in both languages');
  process.exit(issues.length && args.includes('--strict') ? 1 : 0);
}
