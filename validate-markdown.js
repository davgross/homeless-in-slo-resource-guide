#!/usr/bin/env node

/**
 * Markdown Validation Tool for Resource Guide
 *
 * Checks the six public content files against the rules in
 * scripts/content-rules.js (links, phone numbers, anchors, map links,
 * English/Spanish agreement), then runs markdownlint and the spell checker.
 *
 * Exits 1 if there are errors. Warnings do not affect the exit status.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { FILES, checkAll } from './scripts/content-rules.js';

const ROOT = import.meta.dirname;
const args = process.argv.slice(2);
const has = (...names) => names.some(n => args.includes(n));

if (has('--help', '-h')) {
  console.log(`
Usage: node validate-markdown.js [options]

Options:
  --rules-only    Run only the content rules (skip markdownlint and spelling)
  --dir=PATH      Read the content files from PATH instead of the repo root
  -o, --orphans   List anchors that nothing links to
  -h, --help      Show this help message

Exceptions to the rules are listed in scripts/content-allowlist.json.
`);
  process.exit(0);
}

const dir = path.resolve(args.find(a => a.startsWith('--dir='))?.slice(6) ?? ROOT);
const missing = FILES.filter(f => !fs.existsSync(path.join(dir, f)));
if (missing.length) {
  console.error(`✗ File not found in ${dir}: ${missing.join(', ')}`);
  process.exit(1);
}

const texts = Object.fromEntries(FILES.map(f => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
const allow = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/content-allowlist.json'), 'utf8'));
const { issues, orphans } = checkAll(texts, allow);

// In GitHub Actions, also show each issue on the changed line in the PR.
const annotate = process.env.GITHUB_ACTIONS === 'true';
for (const { level, rule, file, line, message } of issues) {
  console.log(`${level === 'error' ? '✗' : '⚠'} ${file}:${line}: ${message} [${rule}]`);
  if (annotate) console.log(`::${level} file=${file},line=${line},title=${rule}::${message.replace(/%/g, '%25')}`);
}

const errors = issues.filter(i => i.level === 'error').length;
console.log(`${errors ? '✗' : '✓'} Content rules: ${errors} error(s), ${issues.length - errors} warning(s)`);

// Show how to accept the issues that can be exceptions.
const exceptions = new Map();
for (const { allow: exception } of issues) {
  if (!exception) continue;
  const entry = JSON.stringify({ ...exception.entry, reason: 'WHY THIS IS CORRECT' });
  exceptions.set(exception.list, (exceptions.get(exception.list) ?? new Set()).add(entry));
}
if (exceptions.size) {
  console.log('\nIf any of these are correct as they are, add an exception to scripts/content-allowlist.json:');
  for (const [list, entries] of exceptions) {
    console.log(`  in "${list}":`);
    for (const entry of entries) console.log(`    ${entry}`);
  }
}

if (has('--orphans', '-o')) {
  console.log(`\n${orphans.length} anchor(s) that nothing links to:`);
  for (const { file, line, id } of orphans) console.log(`  ${file}:${line} #${id}`);
}

let failed = errors > 0;
if (!has('--rules-only')) {
  const paths = FILES.map(f => path.join(dir, f));
  for (const [name, command, commandArgs] of [
    ['markdownlint', path.join(ROOT, 'node_modules/.bin/markdownlint'), paths],
    ['Spell check', process.execPath, ['spell-check.cjs', ...paths]],
  ]) {
    const result = spawnSync(command, commandArgs, { cwd: ROOT, encoding: 'utf8' });
    if (result.error) {
      console.log(`✗ ${name} could not run (${result.error.message}). Run "npm install" in the repo root.`);
      failed = true;
    } else if (result.status !== 0) {
      console.log(`✗ ${name} found problems:\n${result.stdout}${result.stderr}`);
      failed = true;
    } else {
      console.log(`✓ ${name}: no problems`);
    }
  }
}
process.exit(failed ? 1 : 0);
