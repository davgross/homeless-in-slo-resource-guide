/**
 * Accessibility smoke test
 *
 * Drives the built app in headless Chrome and asserts the behaviours that the
 * September 2026 audit fixed. These are things a static linter cannot see:
 * whether a widget can actually be operated by keyboard, whether focus goes
 * where it should, whether a dialog really contains focus.
 *
 * Usage:
 *   npm run build
 *   npm run preview -- --port 4317   (in another terminal)
 *   npm run test:a11y
 *
 * Requires Chrome at /usr/bin/google-chrome (override with CHROME_PATH) and
 * puppeteer-core. Run against a URL other than the default with A11Y_URL.
 */

import puppeteer from 'puppeteer-core';
import { readFile } from 'node:fs/promises';

const BASE_URL = process.env.A11Y_URL || 'http://localhost:4317/';

// The host the app is served from. Derived rather than hardcoded, so the
// "no third-party requests" checks work when the suite is pointed at a
// preview or production deployment, not just a local preview server.
const OWN_HOST = new URL(BASE_URL).hostname;

// Hosts injected by the hosting platform rather than by our code. Cloudflare
// adds its Web Analytics beacon at the edge, so it appears on the deployed
// site but not on a local preview, and no repo change can remove it. Blocking
// it is harmless; failing the run over it would be noise.
const PLATFORM_HOSTS = ['static.cloudflareinsights.com'];

/** Is this request going somewhere other than the site under test? */
function isThirdParty(url) {
  const u = new URL(url);
  // data: and blob: are inline, not third-party origins
  if (!/^https?:$/.test(u.protocol)) return false;
  if (PLATFORM_HOSTS.includes(u.hostname)) return false;
  return u.hostname !== OWN_HOST;
}
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const results = [];
const pass = (n, d='') => results.push(['PASS', n, d]);
const fail = (n, d='') => results.push(['FAIL', n, d]);

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage']
});
const page = await browser.newPage();
await page.setViewport({width: 390, height: 844});
// Uncaught exceptions are always a failure: a script that dies part-way
// leaves the page half-initialised, and several assertions below would pass
// anyway. (This is what caught a function accidentally scoped inside another
// function during development.)
const pageErrors = [];

// Console errors are noisier. A blocked or failed *resource* fetch is usually
// the environment, not the app — CI runners block some cross-origin font
// requests, for instance — so those are reported but do not fail the run.
// Anything else logged at error level still fails.
const consoleErrors = [];
const resourceWarnings = [];

const isResourceNoise = (text) =>
  /Failed to load resource|ERR_BLOCKED_BY_RESPONSE|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|net::ERR_/i.test(text);

page.on('pageerror', e => pageErrors.push(e.message));
page.on('console', m => {
  if (m.type() !== 'error') return;
  const text = m.text();
  (isResourceNoise(text) ? resourceWarnings : consoleErrors).push(text);
});

await page.goto(BASE_URL, {waitUntil:'networkidle2', timeout:60000});
await new Promise(r=>setTimeout(r,2500));

// --- 1. Search: type, then drive entirely by keyboard ---
await page.focus('#search-input');
await page.type('#search-input','shelter',{delay:20});
await new Promise(r=>setTimeout(r,900));

const optCount = await page.$$eval('#search-listbox [role="option"]', els=>els.length);
optCount > 0 ? pass('search renders options', optCount+' options') : fail('search renders options');

const comboRole = await page.$eval('#search-input', el=>el.getAttribute('role'));
comboRole==='combobox' ? pass('input has role=combobox') : fail('input has role=combobox', comboRole);

const listboxChildren = await page.$$eval('#search-listbox > *', els=>[...new Set(els.map(e=>e.getAttribute('role')))]);
JSON.stringify(listboxChildren)==='["option"]' ? pass('listbox contains only options') : fail('listbox children', JSON.stringify(listboxChildren));

const markRoles = await page.$$eval('#search-listbox mark', els=>[...new Set(els.map(e=>e.getAttribute('role')))]);
JSON.stringify(markRoles)==='["none"]' ? pass('highlights in results have role=none') : fail('highlights in results have role=none', JSON.stringify(markRoles));

await page.keyboard.press('ArrowDown');
let ad = await page.$eval('#search-input', el=>el.getAttribute('aria-activedescendant'));
ad==='search-option-0' ? pass('ArrowDown sets aria-activedescendant', ad) : fail('ArrowDown activedescendant', String(ad));

let sel = await page.$eval('#search-option-0', el=>el.getAttribute('aria-selected'));
sel==='true' ? pass('active option aria-selected=true') : fail('aria-selected', sel);

await page.keyboard.press('ArrowDown');
ad = await page.$eval('#search-input', el=>el.getAttribute('aria-activedescendant'));
ad==='search-option-1' ? pass('ArrowDown advances', ad) : fail('ArrowDown advances', String(ad));

await page.keyboard.press('ArrowUp');
ad = await page.$eval('#search-input', el=>el.getAttribute('aria-activedescendant'));
ad==='search-option-0' ? pass('ArrowUp goes back', ad) : fail('ArrowUp', String(ad));

// Enter activates
const openedId = await page.$eval('#search-option-0', el=>el.dataset.resultId);
await page.keyboard.press('Enter');
await new Promise(r=>setTimeout(r,1200));
const resultsHidden = await page.$eval('#search-results', el=>el.hidden);
resultsHidden ? pass('Enter activates result and closes list') : fail('Enter closes list');
const landedOn = await page.evaluate(()=>document.activeElement.id);
landedOn===openedId ? pass('focus moves to the opened section', landedOn) : fail('focus moves to the opened section', landedOn);

await page.click('#toc-btn');
await new Promise(r=>setTimeout(r,500));
const indexFocus = await page.evaluate(()=>document.activeElement.id);
indexFocus==='table-of-contents' ? pass('Index button moves focus to the Index') : fail('Index button moves focus to the Index', indexFocus);

// --- 2. Escape closes ---
await page.focus('#search-input');
await page.evaluate(()=>{document.getElementById('search-input').value='';});
await page.type('#search-input','food',{delay:20});
await new Promise(r=>setTimeout(r,900));
await page.keyboard.press('Escape');
const escClosed = await page.$eval('#search-results', el=>el.hidden);
escClosed ? pass('Escape closes results') : fail('Escape closes results');

// --- 3. Tab order: how many tabs to reach the font-size control? ---
await page.goto(BASE_URL, {waitUntil:'networkidle2', timeout:60000});
await new Promise(r=>setTimeout(r,2500));
let steps=0, foundAt=-1, seen=[];
for (let i=0;i<25;i++){
  await page.keyboard.press('Tab'); steps++;
  const id = await page.evaluate(()=>document.activeElement.id || document.activeElement.className || document.activeElement.tagName);
  seen.push(id);
  if (id==='font-size-btn'){foundAt=steps;break;}
}
foundAt>0 && foundAt<=12 ? pass('font-size control reachable early', `${foundAt} tabs`) : fail('font-size tab distance', foundAt<0?('not found in 25; saw '+seen.join(',')):String(foundAt));

// --- 4. Directory modal: dialog semantics + focus restore ---
const dirLink = await page.$('a[data-directory-link]');
if (dirLink) {
  await page.evaluate(el=>{el.id='__triglink'; el.scrollIntoView();}, dirLink);
  await page.focus('#__triglink');
  await page.click('#__triglink');
  await new Promise(r=>setTimeout(r,600));

  const info = await page.$eval('#directory-overlay', el=>({
    role: el.getAttribute('role'),
    modal: el.getAttribute('aria-modal'),
    labelledby: el.getAttribute('aria-labelledby'),
    hidden: el.hidden
  }));
  info.role==='dialog' && info.modal==='true' ? pass('directory modal has dialog semantics', JSON.stringify(info)) : fail('dialog semantics', JSON.stringify(info));
  info.labelledby ? pass('dialog is labelled', info.labelledby) : fail('dialog labelled');

  // Focus must start on the entry's name, with the buttons after it
  const startsOn = await page.evaluate(()=>{
    const el = document.activeElement;
    const entry = document.querySelector('#directory-overlay .directory-entry h2').textContent.trim();
    const button = document.querySelector('.directory-feedback-btn');
    return el.textContent.trim()===entry && Boolean(el.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  startsOn ? pass("focus starts on the entry's name, before the buttons") : fail("focus starts on the entry's name, before the buttons");

  // A long entry must scroll with the keyboard as soon as it opens
  await page.setViewport({width: 390, height: 300});
  await page.keyboard.press('PageDown');
  await new Promise(r=>setTimeout(r,500));
  const scrolled = await page.$eval('.directory-modal', el=>el.scrollTop);
  await page.setViewport({width: 390, height: 844});
  scrolled>0 ? pass('Page Down scrolls an open entry') : fail('Page Down scrolls an open entry');

  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  const stayed = await page.evaluate(()=>document.getElementById('directory-overlay').contains(document.activeElement));
  stayed ? pass('Shift+Tab right after opening stays in the dialog') : fail('Shift+Tab right after opening stays in the dialog');

  // Everything outside the modal must be inert, at every level of the tree
  const bgInert = await page.evaluate(()=>{
    const modal=document.getElementById('directory-overlay');
    const leaks=[];
    document.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])').forEach(el=>{
      if (modal.contains(el)) return;
      if (el.closest('[inert]')) return;
      leaks.push(el.id||el.className||el.tagName);
    });
    return leaks;
  });
  bgInert.length===0 ? pass('background fully inert while modal open')
                     : fail('background inert', bgInert.length+' reachable outside modal: '+bgInert.slice(0,6).join(','));

  // Tab must not escape the dialog, and every control it lands on must show
  // a focus indicator. Checked here, while the dialog is definitely open.
  let escaped = null;
  const styles = [];
  for (let i=0;i<12;i++){
    await page.keyboard.press('Tab');
    const st = await page.evaluate(()=>{
      const el=document.activeElement, cs=getComputedStyle(el);
      return {inside: document.getElementById('directory-overlay').contains(el),
              cls:(el.className||el.tagName).toString().split(' ')[0],
              outline: cs.outlineStyle+' '+cs.outlineWidth,
              shadow: cs.boxShadow!=='none'};
    });
    if (!st.inside){ escaped = st.cls; break; }
    styles.push(st);
  }
  escaped===null ? pass('Tab stays inside the dialog (12 presses)') : fail('focus escaped dialog', escaped);

  const invisible = styles.filter(x=>x.outline==='none 0px' && !x.shadow);
  (styles.length>0 && invisible.length===0)
    ? pass('every dialog control shows a focus indicator', `${styles.length} controls`)
    : fail('dialog control with no focus indicator',
           styles.length===0 ? 'no controls measured' : invisible.map(x=>x.cls).join(', '));

  const focusInside = await page.evaluate(()=>document.getElementById('directory-overlay').contains(document.activeElement));
  focusInside ? pass('focus moved into modal') : fail('focus moved into modal');

  await page.keyboard.press('Escape');
  await new Promise(r=>setTimeout(r,500));
  const restored = await page.evaluate(()=>document.activeElement.id);
  restored==='__triglink' ? pass('focus restored to trigger on close', restored) : fail('focus restored', restored);

  // Inerting reaches below body's children (header, toolbar, main inside
  // #app), so check the whole tree, not just the top level.
  const uninert = await page.evaluate(()=>document.querySelectorAll('[inert]').length);
  uninert===0 ? pass('inert cleared after close') : fail('inert cleared', uninert+' elements still inert');
} else {
  fail('directory link found');
}

// --- 4b. Entry linking to another entry, then close: page must stay live ---
// Following a directory link inside the open overlay re-opens the same modal.
// That once re-ran the inerting against an already-inert background, recorded
// nothing to restore, and left every link on the page dead after close.
const nested = await page.evaluate(async ()=>{
  const sleep = ms=>new Promise(r=>setTimeout(r,ms));
  const overlay = document.getElementById('directory-overlay');
  // Find an entry whose content links to another entry
  for (const trigger of document.querySelectorAll('#resources-section a[data-directory-link]')) {
    trigger.id = '__nestedtrig';
    trigger.click();
    await sleep(200);
    const inner = overlay.querySelector('.directory-content a[data-directory-link]');
    if (!inner) {
      overlay.querySelector('.close-btn').click();
      await sleep(100);
      trigger.removeAttribute('id');
      continue;
    }
    let heard = '';
    overlay.addEventListener('focusin', e=>{ heard = e.target.textContent.trim(); }, {once: true});
    const box = overlay.querySelector('.directory-modal');
    box.style.maxHeight = '150px';
    box.scrollTop = 1000;
    const wasScrolled = box.scrollTop>0;
    inner.click();
    await sleep(200);
    const startsAtTop = wasScrolled && box.scrollTop===0;
    box.style.maxHeight = '';
    const nameFirst = heard===overlay.querySelector('.directory-entry h2').textContent.trim();
    overlay.querySelector('.close-btn').click();
    await sleep(300);
    return {
      found: true,
      nameFirst,
      startsAtTop,
      inert: [...document.querySelectorAll('[inert]')].map(e=>e.id||e.className||e.tagName),
      focus: document.activeElement.id
    };
  }
  return {found: false};
});
if (!nested.found) {
  fail('entry linking to another entry found');
} else {
  nested.nameFirst ? pass('focus moves to the name of an entry opened from another entry')
                   : fail('focus moves to the name of an entry opened from another entry');
  nested.startsAtTop ? pass('an entry opened from a scrolled entry starts at the top')
                     : fail('an entry opened from a scrolled entry starts at the top');
  nested.inert.length===0 ? pass('inert cleared after entry-to-entry navigation')
                          : fail('page left inert after entry-to-entry navigation', nested.inert.slice(0,6).join(','));
  nested.focus==='__nestedtrig' ? pass('focus returns to original trigger after entry-to-entry navigation')
                                : fail('focus after entry-to-entry navigation', nested.focus);
}

// --- 4c. Empty feedback form: our own error messages must show ---
const formErrors = await page.evaluate(()=>{
  document.getElementById('feedback-button').click();
  document.querySelector('#feedback-form [type="submit"]').click();
  const result = {
    errors: ['type-error','message-error'].filter(id=>!document.getElementById(id).hidden),
    focus: document.activeElement.id
  };
  document.querySelector('.feedback-close-btn').click();
  return result;
});
formErrors.errors.length===2 && formErrors.focus==='feedback-type'
  ? pass('empty feedback form shows both errors') : fail('empty feedback form shows both errors', JSON.stringify(formErrors));

// --- 4d. Focus goes back to the link when it never had focus (a tap in Safari) ---
const tapped = await page.evaluate(()=>{
  const link = document.querySelector('a[data-directory-link]');
  const closeEntry = () => document.querySelector('#directory-overlay .close-btn').click();
  const result = {};

  document.activeElement.blur();
  link.click();
  closeEntry();
  result.entry = document.activeElement===link;

  // Same after opening the feedback form from inside the entry
  link.focus();
  link.click();
  document.querySelector('.directory-feedback-btn').focus();
  document.activeElement.click();
  document.querySelector('.feedback-close-btn').click();
  result.feedback = document.activeElement===link;
  return result;
});
tapped.entry ? pass('focus returns to a link that was only tapped') : fail('focus returns to a link that was only tapped');
tapped.feedback ? pass('focus returns to the link after feedback from an entry') : fail('focus returns to the link after feedback from an entry');

// --- 5. font-size scaling is multiplicative ---
const scaleBefore = await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize);
await page.evaluate(()=>{document.documentElement.style.setProperty('--font-size-scale','150%');});
const scaleAfter = await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize);
scaleAfter!==scaleBefore ? pass('font scale applies', `${scaleBefore} -> ${scaleAfter}`) : fail('font scale', scaleBefore);
const usesPercent = await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--font-size-scale').trim());
usesPercent.endsWith('%') ? pass('font scale is a percentage, not px', usesPercent) : fail('font scale unit', usesPercent);

// --- 6. no forced new tabs, indicator preserved ---
const ext = await page.evaluate(()=>{
  const links=[...document.querySelectorAll('#resources-section a[href^="http"]')];
  const e=links.filter(l=>new URL(l.href).hostname!==location.hostname);
  const blank=e.filter(l=>l.target==='_blank');
  return {total:e.length, blank:blank.length,
          blankNonMap:blank.filter(l=>!l.classList.contains('map-link')).length,
          mapUnlabelled:blank.filter(l=>l.classList.contains('map-link') && !l.getAttribute('aria-label')).length,
          marked:e.filter(l=>l.hasAttribute('data-external')).length};
});
ext.blankNonMap===0 ? pass('no forced target=_blank on reading links', JSON.stringify(ext)) : fail('forced new tabs', JSON.stringify(ext));
ext.mapUnlabelled===0 ? pass('map links announce the new tab', ext.blank+' map links, all labelled') : fail('map link labels', ext.mapUnlabelled+' unlabelled');
ext.marked>0 ? pass('external links still marked for ↗ indicator', ext.marked+' marked') : fail('external marker', JSON.stringify(ext));

// --- 7. no outline:none focus killers remain reachable ---


// --- 8. Skip link must be fully off-screen until focused ---
await page.goto(BASE_URL, {waitUntil:'networkidle2', timeout:60000});
await new Promise(r=>setTimeout(r,2000));
const skipHidden = await page.evaluate(()=>{
  const r=document.querySelector('.skip-link').getBoundingClientRect();
  return {bottom:Math.round(r.bottom), height:Math.round(r.height)};
});
skipHidden.bottom<=0 ? pass('skip link fully hidden until focused', JSON.stringify(skipHidden))
                     : fail('skip link peeks over the header', JSON.stringify(skipHidden));

// --- 9. Every control gets a two-tone focus ring, immediately ---
const ringMisses=[];
const seenIds=new Set();
for (let i=0;i<10;i++){
  await page.keyboard.press('Tab');
  const st = await page.evaluate(()=>{
    const el=document.activeElement, cs=getComputedStyle(el);
    return {id: el.id || el.className.toString().split(' ')[0] || el.tagName,
            dark: cs.boxShadow.includes('11, 42, 107'),
            outline: cs.outlineWidth};
  });
  if (seenIds.has(st.id)) continue;
  seenIds.add(st.id);
  if (!st.dark) ringMisses.push(st.id);
}
ringMisses.length===0 ? pass('focus ring visible on every control tabbed', [...seenIds].join(', '))
                      : fail('controls with no dark focus ring', ringMisses.join(', '));

// --- 10. Reflow: no horizontal scrolling at any phone width or text size ---
// 320px is the WCAG 1.4.10 requirement (1280px at 400% zoom).
const reflow = [];
for (const [vw, vh, label] of [[320,512,'320px'],[375,667,'iPhone SE'],[412,915,'Pixel 8']]) {
  const mobile = await browser.newPage();
  await mobile.setViewport({width:vw, height:vh, isMobile:true, hasTouch:true, deviceScaleFactor:2});
  await mobile.goto(BASE_URL,{waitUntil:'networkidle2',timeout:60000});
  await new Promise(r=>setTimeout(r,2200));

  for (const scale of ['100%','110%','120%','130%','150%']) {
    await mobile.evaluate(sc=>document.documentElement.style.setProperty('--font-size-scale',sc), scale);
    await new Promise(r=>setTimeout(r,400));
    const m = await mobile.evaluate(()=>{
      const de = document.documentElement, off = [];
      const check = el => {
        if (!el || getComputedStyle(el).display === 'none') return;
        const r = el.getBoundingClientRect();
        if (innerWidth - r.right < -1 || innerHeight - r.bottom < -1 || r.left < -1 || r.top < -1) {
          off.push(el.id || el.className.toString().split(' ')[0]);
        }
      };
      ['share-btn','toc-btn','font-size-btn','install-btn','language-btn'].forEach(id=>check(document.getElementById(id)));
      check(document.querySelector('.feedback-fab'));
      return {sw: de.scrollWidth, cw: de.clientWidth, off};
    });
    if (m.sw > m.cw) reflow.push(`${label}@${scale} hscroll (${m.sw}>${m.cw})`);
    if (m.off.length) reflow.push(`${label}@${scale} offscreen:[${m.off}]`);
  }
  await mobile.close();
}
reflow.length===0
  ? pass('no horizontal scroll or off-screen buttons', '3 widths x 5 text sizes')
  : fail('reflow', reflow.slice(0,5).join(' ; '));

// --- 11. Search field: hidden label, visible affordance ---
const searchField = await page.evaluate(()=>{
  const lab=document.querySelector('.search-label');
  const r=lab.getBoundingClientRect();
  const inp=document.getElementById('search-input');
  return {hidden:r.width<=1&&r.height<=1, name:lab.textContent.trim(),
          forId:lab.getAttribute('for'), inputId:inp.id,
          noCompetingAriaLabel: !inp.hasAttribute('aria-label')};
});
(searchField.hidden && searchField.forId===searchField.inputId && searchField.noCompetingAriaLabel)
  ? pass('search label hidden but still names the field', JSON.stringify(searchField))
  : fail('search label', JSON.stringify(searchField));

// --- 12. Only one toolbar popup open at a time ---
await page.click('#font-size-btn'); await new Promise(r=>setTimeout(r,250));
await page.click('#language-btn');  await new Promise(r=>setTimeout(r,250));
const popups = await page.evaluate(()=>({
  font: !document.getElementById('font-size-popup').hidden,
  lang: !document.getElementById('language-popup').hidden,
  fontExpanded: document.getElementById('font-size-btn').getAttribute('aria-expanded')
}));
(!popups.font && popups.lang && popups.fontExpanded==='false')
  ? pass('opening one toolbar popup closes the other')
  : fail('popups overlap', JSON.stringify(popups));

// --- 12b. Feedback form can be used again after a successful send ---
// fetch is stubbed, so no feedback leaves the browser.
const resend = await page.evaluate(async ()=>{
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  const realFetch = window.fetch;
  let sent = 0;
  window.fetch = async () => { sent++; return new Response('{"success":true}', {status: 200}); };
  const submitBtn = document.querySelector('#feedback-form [type="submit"]');
  const label = submitBtn.textContent.trim();
  const sendOnce = async () => {
    document.getElementById('feedback-button').click();
    document.getElementById('feedback-type').value = 'other';
    document.getElementById('feedback-message').value = 'test';
    submitBtn.click();
    await sleep(200);
    document.getElementById('feedback-done').click();
  };
  await sendOnce();
  const labelRestored = submitBtn.textContent.trim() === label;
  await sendOnce();
  window.fetch = realFetch;
  return {sent, labelRestored};
});
resend.sent===2 && resend.labelRestored
  ? pass('feedback form can send a second message') : fail('feedback form can send a second message', JSON.stringify(resend));

// --- 13. Language resolution is cached (was ~1700 storage reads per load) ---
const cold = await browser.newPage();
await cold.evaluateOnNewDocument(()=>{
  window.__ls=0; const o=Storage.prototype.getItem;
  Storage.prototype.getItem=function(...a){window.__ls++;return o.apply(this,a);};
});
await cold.goto(BASE_URL,{waitUntil:'networkidle2',timeout:60000});
await cold.waitForFunction(()=>document.querySelectorAll('#resources-section a').length>100,{timeout:60000});
const lsReads = await cold.evaluate(()=>window.__ls);
lsReads < 50 ? pass('language lookup is cached', lsReads+' localStorage reads')
             : fail('excessive localStorage reads', lsReads+' reads');
await cold.close();


// --- 14. Skip link text must be readable against its own chip ---
await page.goto(BASE_URL, {waitUntil:'networkidle2', timeout:60000});
await new Promise(r=>setTimeout(r,2000));
await page.keyboard.press('Tab');
await new Promise(r=>setTimeout(r,300));
const skipColors = await page.evaluate(()=>{
  const cs=getComputedStyle(document.querySelector('.skip-link'));
  const lum = c => {
    const [r,g,b]=c.match(/\d+/g).slice(0,3).map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);});
    return 0.2126*r+0.7152*g+0.0722*b;
  };
  const a=lum(cs.color), b=lum(cs.backgroundColor);
  return {fg:cs.color, bg:cs.backgroundColor,
          ratio:+(((Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)).toFixed(2))};
});
skipColors.ratio >= 4.5
  ? pass('skip link text contrast', `${skipColors.ratio}:1`)
  : fail('skip link text contrast', `${skipColors.ratio}:1 — ${skipColors.fg} on ${skipColors.bg}`);


// --- 15. Header nav must stay on one row at normal text size, every width ---
// The reflow matrix only covers phone widths, so a desktop-only wrap (caused
// by a wrapping flex container resolving to a two-button width) slipped past.
const navRows = [];
for (const vw of [1440, 1280, 1024, 900, 768, 600, 412, 375]) {
  const np = await browser.newPage();
  await np.setViewport({width: vw, height: 900});
  await np.goto(BASE_URL, {waitUntil:'networkidle2', timeout:60000});
  await new Promise(r=>setTimeout(r,1500));
  const rows = await np.evaluate(()=>
    new Set([...document.querySelectorAll('.nav-btn')]
      .map(b=>Math.round(b.getBoundingClientRect().top))).size);
  if (rows !== 1) navRows.push(`${vw}px:${rows} rows`);
  await np.close();
}
navRows.length===0
  ? pass('header nav stays on one row at normal text size', '8 widths, 375-1440px')
  : fail('header nav wraps', navRows.join(', '));


// --- 16. Forced colours: controls must keep a visible boundary ---
// Windows High Contrast Mode strips background-color, so every button
// boundary in this app then comes from the forced-colors block in style.css.
// That block has to stay LAST in the file: its selectors are IDs and single
// classes that also appear in later rules saying `border: none`, and on a
// source-order tie the later rule wins. That is exactly how the block ended
// up doing nothing at all until #417, with the floating buttons rendering as
// bare icons. This test fails if it ever gets moved back up the file.
const fcPage = await browser.newPage();
await fcPage.setViewport({width: 1280, height: 900});
await fcPage.goto(BASE_URL, {waitUntil:'networkidle2', timeout:60000});
await new Promise(r=>setTimeout(r,1500));
const fcClient = await fcPage.createCDPSession();
await fcClient.send('Emulation.setEmulatedMedia',
  {features:[{name:'forced-colors', value:'active'}]});

const borderless = await fcPage.evaluate(()=>{
  // #toc-btn and #install-btn stay hidden until a scroll or an install
  // prompt, so reveal them before reading their computed border.
  for (const id of ['toc-btn','install-btn']) {
    const el = document.getElementById(id);
    if (el) { el.classList.add('visible'); el.style.display = 'flex'; }
  }
  return ['#share-btn','#toc-btn','#font-size-btn','#install-btn','#language-btn',
          '.feedback-fab','.nav-btn','.toc-lozenge','.close-btn']
    .filter(sel=>{
      const el = document.querySelector(sel);
      if (!el) return false;   // presence is covered by other checks
      return parseFloat(getComputedStyle(el).borderTopWidth) < 1;
    });
});
borderless.length===0
  ? pass('controls keep a border in forced colours', '9 selectors')
  : fail('no border in forced colours', borderless.join(', '));

// Which of Resources/Directory/About you are on is otherwise carried only by
// the section background colour, which forced colours removes outright.
const activeNav = await fcPage.evaluate(()=>{
  const el = document.querySelector('.nav-btn.active');
  if (!el) return null;
  const cs = getComputedStyle(el);
  return {bg:cs.backgroundColor, fg:cs.color, adjust:cs.forcedColorAdjust};
});
await fcPage.close();
(activeNav && activeNav.adjust==='none' && activeNav.bg!==activeNav.fg)
  ? pass('active section button stands out in forced colours', JSON.stringify(activeNav))
  : fail('active nav button in forced colours', JSON.stringify(activeNav));


// --- 17. The app must not depend on any third-party origin ---
// Fonts and Leaflet used to come from CDNs, so neither survived going offline
// and OpenDyslexic — an accessibility feature — failed silently. See #419/#420.
{
  const iso = await browser.createBrowserContext();
  const np = await iso.newPage();
  const external = [];
  await np.setRequestInterception(true);
  np.on('request', r => {
    if (isThirdParty(r.url())) { external.push(new URL(r.url()).hostname); r.abort(); }
    else r.continue();
  });
  await np.goto(BASE_URL, {waitUntil:'networkidle2', timeout:60000});
  await new Promise(r=>setTimeout(r,2500));

  // Turn on the dyslexia font the way a reader would
  await np.click('#font-size-btn'); await new Promise(r=>setTimeout(r,400));
  await np.click('#opendyslexic-toggle'); await new Promise(r=>setTimeout(r,2500));

  const fonts = await np.evaluate(()=>({
    dyslexicUsable: document.fonts.check('400 1rem OpenDyslexic'),
    dyslexicApplied: document.body.classList.contains('opendyslexic-enabled'),
    montserratUsable: document.fonts.check('700 1rem "Montserrat Alternates"'),
    error: document.querySelector('.font-toggle-error')?.textContent || null
  }));

  const hosts = [...new Set(external)];
  hosts.length === 0
    ? pass('app makes no third-party requests', 'fully self-hosted')
    : fail('third-party requests', hosts.join(', '));

  (fonts.dyslexicUsable && fonts.dyslexicApplied && !fonts.error)
    ? pass('OpenDyslexic works with all external hosts blocked')
    : fail('OpenDyslexic offline', JSON.stringify(fonts));

  fonts.montserratUsable
    ? pass('Montserrat works with all external hosts blocked')
    : fail('Montserrat offline', 'font not usable');

  await iso.close();
}

// --- 18. Map pages: Leaflet must be local, and the list must not need it ---
{
  const iso = await browser.createBrowserContext();
  const mp = await iso.newPage();
  const external = [];
  await mp.setRequestInterception(true);
  mp.on('request', r => {
    if (isThirdParty(r.url())) { external.push(new URL(r.url()).hostname); r.abort(); }
    else r.continue();
  });
  await mp.goto(new URL('naloxone-locations-map.html', BASE_URL).href, {waitUntil:'domcontentloaded', timeout:60000});
  await new Promise(r=>setTimeout(r,3000));

  const map = await mp.evaluate(()=>({
    leaflet: typeof window.L !== 'undefined',
    markers: document.querySelectorAll('.leaflet-marker-icon').length,
    listItems: document.querySelectorAll('#location-list li').length,
    attribution: (document.querySelector('.leaflet-control-attribution')?.textContent || '').includes('OpenStreetMap')
  }));

  // Only map tiles may be external; the library itself must not be
  const nonTile = [...new Set(external)].filter(h => !h.includes('tile.openstreetmap.org'));
  nonTile.length === 0
    ? pass('map page loads Leaflet locally', 'only OSM tiles are remote')
    : fail('map page third-party requests', nonTile.join(', '));

  (map.leaflet && map.markers > 0)
    ? pass('map renders with no network', `${map.markers} markers`)
    : fail('map did not render offline', JSON.stringify(map));

  map.listItems > 0
    ? pass('map text alternative present offline', `${map.listItems} locations`)
    : fail('map text list missing', JSON.stringify(map));

  map.attribution
    ? pass('OpenStreetMap attribution rendered')
    : fail('OSM attribution missing', 'ODbL requires it');

  await iso.close();
}


// --- 19. Search must work even if the background index build never runs ---
// The resource search index is built in the background after first paint,
// because building it on the critical path kept the "Loading resources…"
// placeholder on screen roughly twice as long. That background step is
// scheduled with requestAnimationFrame, so it is not guaranteed to run — a
// page loaded in a background tab can have rAF starved indefinitely.
// performSearch() must therefore build the index on demand.
//
// Stubbing rAF to a no-op reproduces that deterministically. Racing the real
// background step does not: the 300ms search debounce lets it win every time,
// so a test written that way passes even with the on-demand build removed.
const noRaf = await browser.newPage();
await noRaf.setViewport({width: 390, height: 844});
await noRaf.evaluateOnNewDocument(()=>{
  window.requestAnimationFrame = () => 0;   // the background step never runs
});
await noRaf.goto(BASE_URL, {waitUntil:'load', timeout:60000});
await noRaf.waitForSelector('#search-input', {timeout:60000});
await noRaf.type('#search-input', 'shelter');
await noRaf.waitForFunction(
  ()=>document.querySelectorAll('#search-results [role="option"]').length > 0,
  {timeout:15000, polling:'raf'}).catch(()=>{});
const starved = await noRaf.evaluate(()=>{
  const items = [...document.querySelectorAll('#search-results [role="option"]')];
  return {count: items.length,
          hasResourceHit: items.some(i=>i.textContent.toLowerCase().includes('shelter'))};
});
await noRaf.close();
(starved.count > 0 && starved.hasResourceHit)
  ? pass('search builds its index on demand when rAF never fires', `${starved.count} results`)
  : fail('search depends on the background index build', JSON.stringify(starved));


// --- 20. The loading placeholder must already be in the reader's language ---
// strings.js has these translated and i18nInit() applies them, but the module
// bundle is deferred: measured at 4x CPU throttle, the nav labels do not turn
// Spanish until ~1260ms, while first paint is at ~284ms. The placeholder is
// the only thing on that screen, so it is translated by an inline script in
// index.html instead, which lands at ~123ms — before first paint.
//
// Blocking the bundle is what makes this deterministic: it isolates what the
// markup and inline script alone produce, with no chance of initI18n()
// quietly covering for a broken inline script.
for (const [lang, expected] of [['es', /^Cargando/], ['en', /^Loading/]]) {
  const early = await browser.newPage();
  await early.setViewport({width: 390, height: 844});
  // Earlier tests in this run leave a service worker registered, and it
  // serves the bundle from its cache without touching the network — where
  // request interception lives. Bypass it, or the bundle loads anyway and
  // this test silently stops testing anything.
  const earlyClient = await early.createCDPSession();
  await earlyClient.send('Network.enable');
  await earlyClient.send('Network.setBypassServiceWorker', {bypass: true});
  await early.setRequestInterception(true);
  early.on('request', r =>
    /\/assets\/index-.*\.js/.test(r.url()) ? r.abort() : r.continue());
  await early.goto(`${BASE_URL}?lang=${lang}`, {waitUntil:'domcontentloaded', timeout:60000});
  await early.waitForSelector('#resources-section .loading', {timeout:30000});
  const placeholders = await early.evaluate(()=>({
    docLang: document.documentElement.lang,
    resources: document.querySelector('#resources-section .loading').textContent.trim(),
    directory: document.querySelector('#directory-section .loading').textContent.trim(),
    about: document.querySelector('#about-section .loading').textContent.trim(),
  }));
  await early.close();
  const ok = placeholders.docLang === lang &&
    [placeholders.resources, placeholders.directory, placeholders.about]
      .every(t => expected.test(t));
  ok
    ? pass(`loading placeholders are in ${lang} before the bundle runs`, placeholders.resources)
    : fail(`loading placeholders wrong for ${lang}`, JSON.stringify(placeholders));
}

// The inline copy in index.html and the strings.js copy must not drift.
const stringsSrc = await readFile(new URL('../src/strings.js', import.meta.url), 'utf8');
const htmlSrc = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const drift = ['Cargando recursos…', 'Cargando directorio…', 'Cargando la sección Sobre…']
  .filter(t => !(stringsSrc.includes(t) && htmlSrc.includes(t)));
drift.length === 0
  ? pass('inline loading strings match strings.js', '3 strings')
  : fail('loading strings drifted from strings.js', drift.join(', '));


console.log('\n--- page errors (uncaught exceptions) ---');
console.log(pageErrors.length ? pageErrors.slice(0,10).join('\n') : '(none)');

console.log('\n--- console errors ---');
console.log(consoleErrors.length ? consoleErrors.slice(0,10).join('\n') : '(none)');

if (resourceWarnings.length) {
  console.log('\n--- resource load warnings (not failures) ---');
  console.log([...new Set(resourceWarnings)].slice(0,5).join('\n'));
}
console.log('\n--- results ---');
for(const [s,n,d] of results) console.log(`${s.padEnd(4)} ${n}${d?'  ['+d+']':''}`);
const failed = results.filter(r=>r[0]==='FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
await browser.close();

if (failed > 0 || pageErrors.length > 0 || consoleErrors.length > 0) {
  process.exitCode = 1;
}
