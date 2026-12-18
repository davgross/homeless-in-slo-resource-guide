/** Load the content files as they were before a change and as they are after it. */

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname;

export const git = (...args) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });

/** A file at a git revision ('' means the index), or '' if it does not exist there. */
function show(rev, file) {
  if (!git('ls-files', '--cached', '--', file) && rev === '') return '';
  if (rev !== '' && !git('ls-tree', rev, '--', file)) return '';
  return git('show', `${rev}:${file}`);
}

/**
 * Options: --staged compares the index with HEAD (for the pre-commit hook);
 * --base=REF compares the working tree with the point where it left REF.
 * Default: --base=origin/main.
 */
export function loadVersions(files, args) {
  const staged = args.includes('--staged');
  const ref = args.find(a => a.startsWith('--base='))?.slice(7) ?? 'origin/main';
  const base = staged ? 'HEAD' : git('merge-base', ref, 'HEAD').trim();
  return Object.fromEntries(files.map(file => [file, {
    before: show(base, file),
    after: staged ? show('', file) : fs.readFileSync(ROOT + file, 'utf8'),
  }]));
}

/** Print a warning, and in GitHub Actions also attach it to the line in the PR. */
export function warn({ file, line, rule, message }) {
  console.log(`⚠ ${file}:${line}: ${message} [${rule}]`);
  if (process.env.GITHUB_ACTIONS === 'true') {
    console.log(`::warning file=${file},line=${line},title=${rule}::${message.replace(/%/g, '%25')}`);
  }
}
