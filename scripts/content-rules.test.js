import test from 'node:test';
import assert from 'node:assert/strict';
import * as rules from './content-rules.js';
import { findUnsynced } from './check-translation-sync.js';

const names = issues => issues.map(i => i.rule);
const links = (text, allow) => names(rules.checkLinks('Directory.md', text, allow));

test('accepts every link form in CONTRIBUTING.md', () => {
  for (const ok of [
    '[website.com/page](https://www.website.com/page/)',
    '[joe@schmoe.com](mailto:joe@schmoe.com)',
    '[123-456-7890](tel:+1-123-456-7890)',
    '[211](tel:+1-211)',
    '[800-RUN-AWAY](tel:+1-800-786-2929)',
    '[123-456-7890&#xA0;x246](tel:+1-123-456-7890;ext=246)',
    '[123-456-7890](sms:+1-123-456-7890)',
    '[text “HEY” to 987-654-3210](sms:+1-987-654-3210?&body=HEY)',
    '<a href="sms:741741?&amp;body=HOME">741741</a>',
  ]) assert.deepEqual(links(ok), [], ok);
});

test('rejects malformed or mismatched links, in markdown and HTML', () => {
  for (const [bad, rule] of [
    ['[805-555-0123](tel.:+1-805-555-0123)', 'link-scheme'],
    ['[805-555-0123](tel:805-555-0123)', 'phone-link'],
    ['<a href="sms:1-805-555-0123">805-555-0123</a>', 'phone-link'],
    ['[(805) 555-0123](tel:+1-805-555-0123)', 'phone-display'],
    ['[1-805-555-0123](tel:+1-805-555-0123)', 'phone-display'],
    ['<a href="tel:+1-805-555-0123">800-555-0123</a>', 'phone-mismatch'],
    ['[800-RUN-AWAY](tel:+1-800-786-2920)', 'phone-mismatch'],
    ['[805-555-0123&#xA0;x2](tel:+1-805-555-0123;ext=3)', 'phone-mismatch'],
    ['[805-555-0123&#xA0;x2](tel:+1-805-555-0123)', 'phone-mismatch'],
    ['[a@b.org](mailto:c@b.org)', 'email-mismatch'],
    ['[x](http://example.org/)', 'https'],
  ]) assert.ok(links(bad).includes(rule), `${bad} should trigger ${rule}`);
});

test('http is accepted for allowlisted hosts', () => {
  assert.deepEqual(links('[x](http://example.org/)', { httpHosts: [{ host: 'example.org' }] }), []);
});

test('finds unlinked phone numbers and emails but not linked ones', () => {
  assert.deepEqual(names(rules.checkUnlinked('f', 'Call 805-555-0123 or (805) 555-0123, or write a@b.org')),
    ['unlinked-phone', 'unlinked-phone', 'unlinked-email']);
  assert.deepEqual(rules.checkUnlinked('f', '[805-555-0123](tel:+1-805-555-0123) <a href="x">805-555-0123</a> https://x.org/805-555-0123'), []);
});

test('unbalanced <a> tags', () => {
  assert.deepEqual(rules.checkAnchorTags('f', '<a href="x">y</a>\n<a id="z">w</a>'), []);
  const [issue] = rules.checkAnchorTags('f', 'ok\n<a href="x">y\n<a href="z">w</a>');
  assert.equal(issue.line, 2);
  assert.equal(rules.checkAnchorTags('f', 'x</a>').length, 1);
});

test('map links', () => {
  const link = (lat, label) => `<a href="#" class="map-link" data-lat="${lat}" data-lon="-120.66" data-zoom="17" data-label="${label}">x</a>`;
  const check = (t, allow) => rules.checkMapLinks('Directory.md', t, allow).map(i => i.level);
  assert.deepEqual(check(link('35.28', 'Here')), []);
  assert.deepEqual(check(link('', 'Here')), ['error']);
  assert.deepEqual(check(link('35.28', '')), ['error']);
  assert.deepEqual(check(link('38.6', 'Far')), ['warning']);
  assert.deepEqual(check(link('38.6', 'Far'), { distantPlaces: [{ label: 'Far' }] }), []);
});

test('day ranges need an en-dash', () => {
  assert.equal(rules.checkDayRanges('f', 'M-F 9am, Monday-Friday').length, 2);
  assert.deepEqual(rules.checkDayRanges('f', 'M–F; W-2 form; suite M-F2; [x](y/M-F)'), []);
});

test('anchors: duplicates, dead links, and Spanish pages resolving to Spanish files', () => {
  const run = texts => names(rules.checkAnchors(texts).issues);
  assert.deepEqual(run({ 'Directory.md': '<a id="a">A</a>\n<a id="a">A</a>' }), ['duplicate-anchor']);
  assert.deepEqual(run({ 'Directory.md': '[x](#nope)' }), ['dead-link']);
  const es = { 'Directory_es.md': '<a id="a">A</a>', 'Resource guide_es.md': '[x](Directory.md#a) [y](Directory.md#b)' };
  assert.deepEqual(run(es), ['dead-link']);
});

test('parity compares sections, whatever their order', () => {
  const s = (id, n) => `## <a id="${id}">${id}</a>\n[${n}](tel:+1-${n})\n`;
  const pair = ['Directory.md', 'Directory_es.md'];
  const en = s('a', '805-555-0001') + s('b', '805-555-0002');
  assert.deepEqual(rules.checkParity(pair, en, s('b', '805-555-0002') + s('a', '805-555-0001')), []);
  const swapped = s('a', '805-555-0002') + s('b', '805-555-0001');
  assert.equal(rules.checkParity(pair, en, swapped).length, 4);
  const es = s('a', '805-555-0001') + s('b', '805-555-0003');
  assert.deepEqual(names(rules.checkParity(pair, en, es)), ['parity-phone', 'parity-phone']);
  const allow = { parity: [['Directory.md', '8055550002'], ['Directory_es.md', '8055550003']].map(([file, value]) => ({ file, value, section: 'b', kind: 'phone' })) };
  assert.deepEqual(rules.checkParity(pair, en, es, allow), []);
  assert.deepEqual(names(rules.checkParity(pair, en, s('a', '805-555-0001'))), ['parity-anchor']);
});

test('a suggested exception silences its issue', () => {
  const phone = n => `## <a id="a">A</a>\n[${n}](tel:+1-${n}) [x](http://example.org/)\n` +
    '<a href="#" class="map-link" data-lat="38.6" data-lon="-121.5" data-zoom="17" data-label="Far">x</a>';
  const texts = { 'Directory.md': phone('805-555-0001'), 'Directory_es.md': phone('805-555-0002') };
  const { issues } = rules.checkAll(texts);
  assert.deepEqual([...new Set(names(issues))].sort(), ['https', 'map-link', 'parity-phone']);
  const allow = {};
  for (const { allow: { list, entry } } of issues) (allow[list] ??= []).push(entry);
  assert.deepEqual(rules.checkAll(texts, allow).issues, []);
});

test('comments are ignored, and line numbers stay right', () => {
  const texts = { 'Directory.md': '<!-- call 805-555-0123\n -->\n805-555-0123' };
  const { issues } = rules.checkAll(texts);
  assert.deepEqual(issues.map(i => [i.rule, i.line]), [['unlinked-phone', 3]]);
});

test('translation sync reports sections changed in one language only', () => {
  const versions = Object.fromEntries(rules.FILES.map(f => [f, { before: '', after: '' }]));
  const s = (id, t) => `## <a id="${id}">x</a>\n${t}\n`;
  versions['Directory.md'] = { before: s('a', 'one') + s('b', 'two'), after: s('a', 'ONE') + s('b', 'TWO') };
  versions['Directory_es.md'] = { before: s('a', 'uno') + s('b', 'dos'), after: s('a', 'UNO') + s('b', 'dos <!-- new -->') };
  const issues = findUnsynced(versions);
  assert.deepEqual(issues.map(i => [i.file, i.line]), [['Directory.md', 3]]);
  assert.match(issues[0].message, /"b"/);
});

test('translation sync covers headings without anchors', () => {
  const run = (file, before, after) => {
    const versions = Object.fromEntries(rules.FILES.map(f => [f, { before: '', after: '' }]));
    versions[file] = { before, after };
    return findUnsynced(versions).map(i => [i.file, i.line]);
  };
  // About has no anchors: sections are matched by position.
  assert.deepEqual(run('About.md', '# A\none\n## B\ntwo', '# A\none\n## B\nTWO'), [['About.md', 3]]);
  // Directory cross-reference entries have none either.
  const entry = '## <a id="x">X</a>\ntext\n';
  assert.equal(run('Directory.md', entry, `${entry}## Y\n> *See X*`).length, 1);
  assert.deepEqual(run('Directory.md', entry, entry), []);
});
