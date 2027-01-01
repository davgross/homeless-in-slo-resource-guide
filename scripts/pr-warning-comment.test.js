import test from 'node:test';
import assert from 'node:assert/strict';
import { MARKER, buildComment, parseWarnings, syncComment } from './pr-warning-comment.js';

const at = { sha: 'abcdef1234567', runUrl: 'https://example.com/run' };
const check = (warnings, result = 'success') => [{ title: 'Translation sync', result, warnings }];
const WARNING = '⚠ Resource guide_es.md:2451: Section "x" changed here [translation-sync]';

/** A stand-in for the GitHub API that records writes. */
function fakeApi(comments, headSha = at.sha) {
  const writes = [];
  const api = async (method, path, data) => {
    if (method !== 'GET') { writes.push([method, path, data.body]); return {}; }
    if (path.includes('/pulls/')) return { head: { sha: headSha } };
    const page = Number(path.match(/&page=(\d+)/)[1]);
    return comments.slice((page - 1) * 100, page * 100);
  };
  return { api, writes };
}
const run = (checks, fake) => syncComment(checks, { ...at, api: fake.api, repo: 'o/r', pr: 5 });
const mine = { id: 9, user: { login: 'github-actions[bot]' }, body: `${MARKER}\n\nold` };
const other = { id: 1, user: { login: 'someone' }, body: `${MARKER} copied` };

test('lists warnings as literal text', () => {
  const { body, hasWarnings } = buildComment(check(`${WARNING}\n⚠ a.md:1: <b> @someone`), at);
  assert.ok(hasWarnings);
  assert.ok(body.startsWith(MARKER));
  assert.match(body, /- Resource guide\\_es\.md:2451: Section "x"/);
  assert.ok(!body.includes('@someone') && !body.includes('- <b>') && !body.includes(' <b>'));
});

test('shortens long lists', () => {
  assert.match(buildComment(check(Array(40).fill(WARNING).join('\n')), at).body, /and 10 more/);
});

test('an unfinished check is not reported as clean', () => {
  assert.match(buildComment(check('', 'failure'), at).body, /did not finish/);
});

test('posts only when there is something to say', async () => {
  const quiet = fakeApi([other]);
  assert.equal(await run(check(''), quiet), 'nothing to report');
  assert.equal(quiet.writes.length, 0);

  const loud = fakeApi([other]);
  assert.equal(await run(check(WARNING), loud), 'created');
  assert.equal(loud.writes[0][0], 'POST');
});

test('updates its own comment, even on a later page', async () => {
  const fake = fakeApi([...Array(100).fill(other), mine]);
  assert.equal(await run(check(''), fake), 'updated');
  assert.equal(fake.writes.length, 1);
  assert.match(fake.writes[0][1], /comments\/9$/);
  assert.match(fake.writes[0][2], /No warnings/);
});

test('does not overwrite results for a newer commit', async () => {
  const fake = fakeApi([mine], 'newer');
  assert.match(await run(check(WARNING), fake), /skipped/);
  assert.equal(fake.writes.length, 0);
});

test('reads the saved warnings', () => {
  const ok = { result: 'success', warnings: '' };
  const { pr, checks } = parseWarnings(JSON.stringify({
    pr: 5, checks: { sync: { result: 'success', warnings: WARNING }, anchors: ok, suggestions: ok },
  }));
  assert.equal(pr, 5);
  assert.equal(checks.length, 3);
  assert.match(buildComment(checks, at).body, /English\/Spanish sync/);
});

test('does not trust the saved warnings', () => {
  for (const pr of ['5', '5/../6', 0, -1, 1.5, null, undefined]) {
    assert.throws(() => parseWarnings(JSON.stringify({ pr, checks: {} })), /PR number/);
  }
  assert.throws(() => parseWarnings('null'), /PR number/);

  // Unknown checks are dropped, and missing or malformed ones are not "clean".
  const { checks } = parseWarnings(JSON.stringify({
    pr: 5, checks: { evil: { result: 'success', warnings: 'x' }, sync: { result: 'success', warnings: ['x'] } },
  }));
  assert.deepEqual(checks.map(c => c.result), ['success', undefined, undefined]);
  assert.ok(checks.every(c => c.warnings === ''));
  assert.match(buildComment(checks, at).body, /did not finish/);
});

test('makes links and hidden characters harmless', () => {
  const { body } = buildComment(check('a https://evil.example www.evil.example #12 &lt; \u202Eb'), at);
  assert.ok(!body.includes('https://evil') && !body.includes('www.evil'));
  assert.ok(!body.includes('#12') && !body.includes(' &lt;') && !body.includes('\u202E'));
});

test('stays under the size limit for a GitHub comment', () => {
  const huge = Array(100).fill('#1'.repeat(5000)).join('\n');
  const checks = ['a', 'b', 'c'].map(title => ({ title, result: 'success', warnings: huge }));
  assert.ok(buildComment(checks, at).body.length < 65536);
});
