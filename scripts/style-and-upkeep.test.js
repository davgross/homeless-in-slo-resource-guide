import test from 'node:test';
import assert from 'node:assert/strict';
import { changedLines, checkStyle, hasSeveralSentences, sortKey } from './check-style.js';
import { checkDocs } from './check-docs-sync.js';
import { FILES } from './content-rules.js';
import * as upkeep from './upkeep-report.js';

const run = (file, before, after, directory = '') => {
  const versions = Object.fromEntries(FILES.map(f => [f, { before: '', after: '' }]));
  versions['Directory.md'] = { before: directory, after: directory };
  versions[file] = { before, after };
  return checkStyle(versions).map(i => i.rule);
};

test('only changed lines are checked', () => {
  assert.deepEqual(changedLines('a\nb\nb', 'b\na\nb\nb').map(c => c.line), [4]);
  const old = 'One thing. Another thing.';
  assert.deepEqual(run('Resource guide.md', old, old), []);
  assert.deepEqual(run('Resource guide.md', '', old), ['one-sentence-per-line']);
});

test('sentence detection', () => {
  for (const s of ['Go to 5 Main St. It is open.', 'Is it open? Yes.', 'Abre a las 9am. ¿Necesita ayuda?']) {
    assert.equal(hasSeveralSentences(s.replace('St. It', 'Street. It')), true, s);
  }
  for (const s of ['1. Open the app', '- 5 E. Grand Ave. Arroyo Grande', 'Ask Dr. Smith.', '| A. B | C |', 'See [A. Text](x).', 'Go (if you can. Or not) there.']) {
    assert.equal(hasSeveralSentences(s), false, s);
  }
});

test('North County is allowed only in names', () => {
  assert.deepEqual(run('Resource guide.md', '', 'It serves North County residents.'), ['north-county']);
  assert.deepEqual(run('Resource guide.md', '', '[**North County Paws Cause**](Directory.md#x) helps.'), []);
  assert.deepEqual(run('Directory_es.md', '', 'Campus North County'), []);
});

test('zip codes', () => {
  assert.deepEqual(run('Directory.md', '', '5 Main St., SLO, CA 93401'), ['zip-code']);
  assert.deepEqual(run('Directory.md', '', '**Mailing address:** P.O. Box 5, SLO, CA 93401'), []);
  assert.deepEqual(run('Directory.md', '', '5 Main St., Sacramento, CA 95811'), []);
});

test('new facts need a source; existing ones and commented ones do not', () => {
  assert.deepEqual(run('Directory.md', '', 'Open 9am–5pm'), ['source']);
  assert.deepEqual(run('Directory.md', '', 'Open 9am–5pm <!-- Source: x -->'), []);
  assert.deepEqual(run('Directory.md', 'Open 9am–5pm', 'It is open 9am–5pm'), []);
  assert.deepEqual(run('Directory_es.md', '', 'Abierto 9am–5pm'), []);
});

test('guide phone numbers that repeat the Directory', () => {
  const phone = '[805-555-0123](tel:+1-805-555-0123)';
  assert.deepEqual(run('Resource guide.md', '', `Call ${phone} <!-- Source: x -->`, phone), ['directory-duplicate']);
});

test('Directory order is letter by letter', () => {
  assert.ok(sortKey('CalJOBS') < sortKey('Cal Poly'));
  assert.ok(sortKey('St. James') < sortKey('Salvation Army'));
  assert.equal(sortKey('The Center'), 'center');
  const before = '## Alpha\n## Gamma';
  assert.deepEqual(run('Directory.md', before, '## Alpha\n## Gamma\n## Beta'), ['alphabetical']);
  assert.deepEqual(run('Directory.md', before, '## Alpha\n## Beta\n## Gamma'), []);
});

test('docs sync', () => {
  assert.equal(checkDocs(['web-app/src/main.js']).length, 1);
  assert.equal(checkDocs(['web-app/src/main.js', 'web-app/ARCHITECTURE.md'], '+*Last updated: 2026-12-18*').length, 0);
  assert.equal(checkDocs(['web-app/ARCHITECTURE.md'], '+text').length, 1);
  assert.equal(checkDocs(['web-app/public/naloxone-locations-data-es.js', 'web-app/package.json', 'About.md']).length, 0);
});

test('dates in source comments', () => {
  const iso = s => { const d = upkeep.latestDate(s); return d && new Date(d).toISOString().slice(0, 10); };
  assert.equal(iso('email from X, 5 Jan. 2026'), '2026-01-05');
  assert.equal(iso('August 3, 2025 and 1 Aug 2024'), '2025-08-03');
  assert.equal(iso('flyer, July 2025'), '2025-07-01');
  assert.equal(iso('checked 2026-02-03'), '2026-02-03');
  assert.equal(iso('https://x.org/2024-01-01/'), null);
  assert.equal(iso('room 2024'), null);
});

test('Directory subentries are checked for sources separately', () => {
  const found = text => upkeep.entriesWithoutSource(text).map(s => `${s.line} ${s.heading}`);
  const parent = '## <a id="a">A</a>\n\n';
  const sourced = '### North\n\nx <!-- Source: y -->\n\n';
  assert.deepEqual(found(`${parent}${sourced}${sourced}`), []);
  assert.deepEqual(found(`${parent}${sourced}### South\n\nx\n`), ['7 A: South']);
  assert.deepEqual(found(`${parent}x\n\n${sourced}`), ['1 A']);
  assert.deepEqual(found(`<!--\n${parent}### North\n\nx\n-->\n`), []);
  assert.deepEqual(found(parent), ['1 A']);
});

test('upkeep findings', () => {
  const today = Date.parse('2026-12-18');
  const old = upkeep.oldSources({ 'Directory.md': 'a <!-- Source: call, 1 Dec. 2025 -->\nb <!-- Source: call, 1 Dec. 2026 -->' }, today);
  assert.deepEqual(old.map(o => o.line), [1]);
  const study = { 'Directory.md': '<!-- Source: A study (May 2022) -->\n<!--\n## Hidden\nverified 1 May 2022\n-->' };
  assert.equal(upkeep.oldSources(study, today).length, 1);
  assert.equal(upkeep.oldSources(study, today, [{ file: 'Directory.md', contains: 'A study' }]).length, 0);
  assert.deepEqual(upkeep.entriesWithoutSource('<!--\n## <a id="h">H</a>\nx\n-->\n'), []);
  const dir = '## <a id="a">A</a>\n[B](#b)\n## <a id="b">B</a>\nx <!-- y -->\n## <a id="c">C</a>\n> *See [A](#a)*';
  assert.deepEqual(upkeep.entriesWithoutSource(dir).map(s => s.id), ['a']);
  assert.deepEqual(upkeep.oneWayReferences(dir), [{ from: 'a', to: 'b' }]);
  assert.deepEqual(upkeep.oneWayReferences(dir, [{ from: 'a', to: 'b' }]), []);
  const texts = { 'Directory.md': '<!-- Source: https://www.x.org/a/ --> <!-- Source: https://y.org/ --> <!-- Source: https://www.facebook.com/z --> <!-- Source: https://w.org/%28q%29 -->' };
  assert.deepEqual(upkeep.unmonitoredSources(texts, ['http://x.org/a', 'https://w.org/(q)']).map(u => u.url), ['https://y.org/']);
  const due = upkeep.dueIssues([{ number: 1, title: '[2027-01-01] x' }, { number: 2, title: '[2027-03-01] x' }, { number: 3, title: 'x' }, { number: 4, title: '[2026-12-01] x' }], today);
  assert.deepEqual(due.map(i => [i.number, i.past]), [[4, true], [1, false]]);
});
