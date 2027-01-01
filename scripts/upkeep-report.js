#!/usr/bin/env node
/**
 * Write a markdown report of content that is due for review. The monthly
 * upkeep workflow posts it as a GitHub issue.
 *
 * Usage: node scripts/upkeep-report.js [--issues=FILE] [--today=YYYY-MM-DD]
 *   FILE is the output of: gh issue list --label on-hold --json number,title
 */

import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { splitSections, stripComments } from './content-rules.js';

const DAY = 86400e3;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The latest date written in a comment ("5 Jan. 2026", "July 2025", "2026-01-05"), or null. */
export function latestDate(comment) {
  const text = comment.replace(/https?:\/\/\S+/g, ' ');
  const dates = [...text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)].map(m => Date.UTC(m[1], m[2] - 1, m[3]));
  const month = '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?';
  for (const m of text.matchAll(new RegExp(`(?:\\b(\\d{1,2})(?:st|nd|rd|th)? )?\\b${month}(?: (\\d{1,2})(?:st|nd|rd|th)?,)?,? (20\\d{2})\\b`, 'gi'))) {
    dates.push(Date.UTC(m[4], MONTHS.indexOf(m[2].toLowerCase()), m[1] ?? m[3] ?? 1));
  }
  return dates.length ? Math.max(...dates) : null;
}

/** Comments that annotate the text. Leaves out whole sections that are commented out. */
const comments = text => [...text.matchAll(/<!--([\s\S]*?)-->/g)]
  .map(m => ({ body: m[1].trim(), line: text.slice(0, m.index).split('\n').length }))
  .filter(c => !/^#{1,6} /m.test(c.body));

export function oldSources(texts, today, accepted = []) {
  return Object.entries(texts).flatMap(([file, text]) => comments(text)
    .map(c => ({ file, ...c, date: latestDate(c.body) }))
    .filter(c => c.date !== null && today - c.date > 365 * DAY)
    .filter(c => !accepted.some(a => a.file === file && c.body.includes(a.contains))))
    .sort((a, b) => a.date - b.date);
}

const isRealEntry = s => s.id && /^#{2} /.test(s.text) && !/^> \*See \[/m.test(s.text);

/**
 * Some entries are divided into subentries (one for each office, for example).
 * Each subentry is checked separately, and a heading with only subentries under it is skipped.
 */
export function entriesWithoutSource(directory) {
  // Empty the comments, so that entries that are commented out are not found. Keep line numbers the same.
  const sections = splitSections(directory.replace(/<!--([\s\S]*?)-->/g, (_, body) => `<!--${body.replace(/[^\n]/g, '')}-->`));
  let entry = null;
  return sections.flatMap((s, i) => {
    const isSubentry = /^#{3,} /.test(s.text);
    if (!isSubentry) entry = isRealEntry(s) ? s : null;
    if (!entry || s.text.includes('<!--')) return [];
    const isEmpty = !s.text.split('\n').slice(1).join('').trim();
    if (isEmpty && /^#{3,} /.test(sections[i + 1]?.text ?? '')) return [];
    return [isSubentry ? { ...s, heading: `${entry.heading}: ${s.heading}` } : s];
  });
}

const decodeUrl = url => { try { return decodeURIComponent(url); } catch { return url; } };
// changedetection cannot read these sites.
const SOCIAL = /^https?:\/\/(?:[\w-]+\.)?(?:facebook|instagram)\.com\//i;
const normalize = url => decodeUrl(url).replace(/&amp;/g, '&').replace(/#.*$/, '').replace(/^https?:\/\/(www\.)?/, '').replace(/[.,;)]+$/, '').replace(/\/$/, '').toLowerCase();

export function unmonitoredSources(texts, watched) {
  const known = new Set(watched.map(normalize));
  const found = new Map();
  for (const [file, text] of Object.entries(texts)) {
    for (const { body, line } of comments(text)) {
      if (!/source/i.test(body)) continue;
      for (const [match] of body.matchAll(/https?:\/\/[^\s>]+/g)) {
        const url = match.replace(/[.,;]+$/, '');
        if (SOCIAL.test(url)) continue;
        if (!known.has(normalize(url)) && !found.has(normalize(url))) found.set(normalize(url), { url, file, line });
      }
    }
  }
  return [...found.values()];
}

export function oneWayReferences(directory, accepted = []) {
  const links = new Map(splitSections(stripComments(directory)).filter(isRealEntry)
    .map(s => [s.id, new Set([...s.text.matchAll(/\]\(#([^)]+)\)/g)].map(m => m[1]))]));
  return [...links].flatMap(([from, targets]) => [...targets]
    .filter(to => to !== from && links.has(to) && !links.get(to).has(from))
    .filter(to => !accepted.some(a => a.from === from && a.to === to))
    .map(to => ({ from, to })));
}

/** On-hold issues whose [YYYY-MM-DD] date has come, or comes before the next monthly report. */
export function dueIssues(issues, today) {
  return issues.flatMap(i => {
    const m = i.title.match(/^\[(\d{4}-\d{2}-\d{2})\]/);
    return m && Date.parse(m[1]) <= today + 31 * DAY ? [{ ...i, date: m[1], past: Date.parse(m[1]) <= today }] : [];
  }).sort((a, b) => a.date.localeCompare(b.date));
}

// Issue bodies are limited to 65,536 characters.
function section(title, intro, items, limit = 60) {
  if (!items.length) return `## ${title}\n\nNone. ✅\n`;
  const rest = items.length > limit ? `\n- …and ${items.length - limit} more` : '';
  return `## ${title} (${items.length})\n\n${intro}\n\n<details><summary>Show list</summary>\n\n${items.slice(0, limit).map(i => `- ${i}`).join('\n')}${rest}\n\n</details>\n`;
}

const code = s => `\`${s.replace(/\s+/g, ' ').replace(/`/g, "'").slice(0, 160)}\``;

export function buildReport({ texts, watched, issues, allow, today }) {
  const due = dueIssues(issues, today);
  const directory = texts['Directory.md'];
  return [
    `*Report for ${new Date(today).toISOString().slice(0, 10)}. Line numbers are from that day.*\n`,
    due.length
      ? `## On-hold issues that are due (${due.length})\n\n${due.map(i => `- #${i.number}: ${i.past ? '**date has passed**' : `due ${i.date}`}`).join('\n')}\n`
      : '## On-hold issues that are due\n\nNone. ✅\n',
    section('Sources more than 12 months old', 'Check that this information is still correct, and then update the date. If a source cannot go out of date (a published study, for example), add it to `oldSources` in `scripts/content-allowlist.json`. Oldest first.',
      oldSources(texts, today, allow.oldSources).map(s => `${s.file}:${s.line} ${code(s.body)}`)),
    section('Directory entries with no source comment', 'Verify these entries and add `<!-- Source: … -->` comments.',
      entriesWithoutSource(directory).map(s => `Directory.md:${s.line} ${s.heading}`)),
    section('Source pages that changedetection does not watch', 'Add these to changedetection, and then export its configuration again (see `monitoring/README-changedetection-config.md`).',
      unmonitoredSources(texts, watched).map(u => `${u.file}:${u.line} ${code(u.url)}`)),
    section('One-way Directory cross-references', 'The first entry links to the second, but not the reverse. Add a note to the second entry if that would help readers. Otherwise add the pair to `oneWayReferences` in `scripts/content-allowlist.json`.',
      oneWayReferences(directory, allow.oneWayReferences).map(r => `${code(r.from)} → ${code(r.to)}`), 100),
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const option = name => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const config = JSON.parse(read('monitoring/changedetection-config.json'));
  console.log(buildReport({
    texts: Object.fromEntries(['Directory.md', 'Resource guide.md'].map(f => [f, read(f)])),
    watched: Object.values(config.watching).map(w => w.url),
    issues: option('issues') ? JSON.parse(fs.readFileSync(option('issues'), 'utf8')) : [],
    allow: JSON.parse(read('scripts/content-allowlist.json')),
    today: option('today') ? Date.parse(option('today')) : Date.now(),
  }));
}
