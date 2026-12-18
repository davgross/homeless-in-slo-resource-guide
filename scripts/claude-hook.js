#!/usr/bin/env node
/**
 * Claude Code PostToolUse hook (see .claude/settings.json). After Claude edits
 * a content file, report broken rules and style suggestions back to it.
 * It never blocks: the pre-commit hook and CI do that.
 */

import fs from 'node:fs';
import path from 'node:path';
import { FILES, checkAll } from './content-rules.js';
import { checkStyle } from './check-style.js';
import { git } from './git-content.js';

const ROOT = path.join(import.meta.dirname, '..');
const edited = JSON.parse(fs.readFileSync(0, 'utf8')).tool_input?.file_path;
const file = edited && path.relative(ROOT, path.resolve(edited));

if (FILES.includes(file)) {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const versions = Object.fromEntries(FILES.map(f => [f, { before: git('show', `HEAD:${f}`), after: read(f) }]));
  const texts = Object.fromEntries(FILES.map(f => [f, versions[f].after]));
  const issues = [
    ...checkAll(texts, JSON.parse(read('scripts/content-allowlist.json'))).issues,
    ...checkStyle(versions).map(i => ({ ...i, level: 'suggestion' })),
  ].filter(i => i.file === file || i.rule.startsWith('parity'));
  if (issues.length) {
    const list = issues.slice(0, 15).map(i => `- ${i.file}:${i.line}: ${i.level}: ${i.message} [${i.rule}]`).join('\n');
    const more = issues.length > 15 ? `\n- …and ${issues.length - 15} more` : '';
    console.log(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PostToolUse',
        additionalContext: `Content checks on the uncommitted changes:\n${list}${more}\nFix errors before you finish. Parity errors are expected until you make the same change in the other language. Suggestions need judgment.`,
      },
    }));
  }
}
