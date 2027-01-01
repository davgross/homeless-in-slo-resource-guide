#!/usr/bin/env node
/**
 * Post the warnings from the warn-only PR checks as one comment on the PR.
 *
 * Those checks pass even when they find something, so GitHub shows a green
 * check mark and hides the warnings on the job's details page. This keeps a
 * single comment up to date instead, and posts nothing if there never was
 * anything to say.
 *
 * Run by .github/workflows/pr-warning-comment.yml. Environment:
 *   WARNINGS_FILE  JSON saved by pr-checks.yml: { "pr", "checks": { "sync",
 *                  "anchors", "suggestions" } }. Each check has a "result" (the
 *                  job's result) and "warnings" (one per line). Do not trust
 *                  it: whoever opens a pull request can change it.
 *   GITHUB_TOKEN, GITHUB_REPOSITORY, HEAD_SHA, RUN_URL  from GitHub itself
 */

import { readFileSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MARKER = '<!-- pr-check-warnings -->';
// GitHub rejects comments over 65,536 characters.
const MAX_PER_CHECK = 30;
const MAX_LINE = 300;
const MAX_FILE_BYTES = 1_000_000;

const TITLES = {
  sync: 'English/Spanish sync',
  anchors: 'Removed anchors',
  suggestions: 'Style and documentation suggestions',
};

const shorten = text => (text.length > MAX_LINE ? `${text.slice(0, MAX_LINE)}…` : text);

/** Show text literally: no Markdown, HTML, @mentions, links, or hidden characters. */
const escape = text => shorten(text.replace(/[\p{Cc}\p{Cf}]/gu, ''))
  .replace(/[\\`*_[\]<>#|~&]/g, '\\$&')
  .replace(/@|:(?=\/\/)|www(?=\.)|#(?=\d)/gi, '$&\u2060');

/** Check the saved file, and keep only the parts we expect. */
export function parseWarnings(json) {
  const data = JSON.parse(json);
  if (!Number.isSafeInteger(data?.pr) || data.pr < 1) throw new Error('The warnings file has no valid PR number');
  const checks = Object.entries(TITLES).map(([key, title]) => {
    const { result, warnings } = data.checks?.[key] ?? {};
    return { title, result, warnings: typeof warnings === 'string' ? warnings : '' };
  });
  return { pr: data.pr, checks };
}

const lines = text => (text ?? '').split('\n').map(l => l.replace(/^⚠\s*/, '').trim()).filter(Boolean);

/** The comment text, and whether it reports anything. */
export function buildComment(checks, { sha, runUrl }) {
  const parts = [];
  for (const { title, result, warnings } of checks) {
    const found = lines(warnings);
    if (result !== 'success') {
      parts.push(`**${title}**\n\n- This check did not finish, so it may have missed something.`);
    } else if (found.length) {
      const items = found.slice(0, MAX_PER_CHECK).map(l => `- ${escape(l)}`);
      if (found.length > MAX_PER_CHECK) items.push(`- … and ${found.length - MAX_PER_CHECK} more`);
      parts.push(`**${title}**\n\n${items.join('\n')}`);
    }
  }
  const footer = `<sub>Commit ${sha.slice(0, 7)} · [Details](${runUrl})</sub>`;
  const body = parts.length
    ? ['### ⚠️ Warnings to review', 'These do not block merging. Some may be intentional.', ...parts, footer]
    : ['### ✅ No warnings', 'The warnings reported earlier no longer apply.', footer];
  return { hasWarnings: parts.length > 0, body: [MARKER, ...body].join('\n\n') };
}

/** Create, update, or leave alone the comment. Returns what it did. */
export async function syncComment(checks, { api, repo, pr, sha, runUrl }) {
  // A slow run for an older commit must not overwrite a newer result. This also
  // stops a changed warnings file from commenting on some other pull request.
  const { head } = await api('GET', `/repos/${repo}/pulls/${pr}`);
  if (head.sha !== sha) return 'skipped: a newer commit was pushed';

  let existing;
  for (let page = 1; !existing; page++) {
    const batch = await api('GET', `/repos/${repo}/issues/${pr}/comments?per_page=100&page=${page}`);
    existing = batch.find(c => c.user?.login === 'github-actions[bot]' && c.body?.startsWith(MARKER));
    if (batch.length < 100) break;
  }

  const { hasWarnings, body } = buildComment(checks, { sha, runUrl });
  if (existing) {
    await api('PATCH', `/repos/${repo}/issues/comments/${existing.id}`, { body });
    return 'updated';
  }
  if (!hasWarnings) return 'nothing to report';
  await api('POST', `/repos/${repo}/issues/${pr}/comments`, { body });
  return 'created';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const api = async (method, path, data) => {
    const res = await fetch(`${env.GITHUB_API_URL ?? 'https://api.github.com'}${path}`, {
      method,
      headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json' },
      body: data && JSON.stringify(data),
    });
    if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${await res.text()}`);
    return res.json();
  };
  if (statSync(env.WARNINGS_FILE).size > MAX_FILE_BYTES) throw new Error('The warnings file is too big');
  const { pr, checks } = parseWarnings(readFileSync(env.WARNINGS_FILE, 'utf8'));
  const outcome = await syncComment(checks, {
    api, repo: env.GITHUB_REPOSITORY, pr, sha: env.HEAD_SHA, runUrl: env.RUN_URL,
  });
  console.log(`PR warning comment: ${outcome}`);
}
