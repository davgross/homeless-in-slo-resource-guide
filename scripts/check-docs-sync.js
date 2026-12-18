#!/usr/bin/env node
/**
 * Warn when the web app's code changed but ARCHITECTURE.md did not, or when
 * ARCHITECTURE.md changed but its "Last updated" date did not. Warnings only.
 *
 * Usage: node scripts/check-docs-sync.js [--base=REF]
 */

import { pathToFileURL } from 'node:url';
import { git, warn } from './git-content.js';

const DOC = 'web-app/ARCHITECTURE.md';
// package.json is left out because most of its changes are version bumps, and
// the map data files because they are generated.
const CODE = /^web-app\/(?:(?:src|scripts|functions)\/|index\.html$|vite[^/]*\.js$|public\/(?!.*-data(?:-es)?\.js$)[^/]+\.(?:js|html)$)/;

export function checkDocs(changedFiles, docDiff = '') {
  const issues = [];
  const code = changedFiles.filter(f => CODE.test(f));
  if (code.length && !changedFiles.includes(DOC)) {
    issues.push({ file: code[0], line: 1, rule: 'docs', message: `Web app code changed (${code.length} file(s)) but ${DOC} did not. Update it if this changes a module, the build, or core behavior` });
  }
  if (changedFiles.includes(DOC) && !/^\+.*Last updated:/m.test(docDiff)) {
    issues.push({ file: DOC, line: 1, rule: 'docs', message: 'Update the "Last updated" date at the end of this file' });
  }
  return issues;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ref = process.argv.find(a => a.startsWith('--base='))?.slice(7) ?? 'origin/main';
  const base = git('merge-base', ref, 'HEAD').trim();
  const issues = checkDocs(git('diff', '--name-only', base).split('\n').filter(Boolean), git('diff', base, '--', DOC));
  issues.forEach(warn);
  if (!issues.length) console.log('✓ Documentation: nothing to flag');
}
