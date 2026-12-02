#!/usr/bin/env node
/**
 * Post-build check: does the generated service worker actually precache
 * the files the app needs offline?
 *
 * Why this exists: in December 2026 a routine `npm update` resolved
 * workbox-build to a version that could not glob the dist folder. The build
 * still "succeeded" — workbox only printed a warning — but sw.js precached
 * 8 entries instead of ~50, so the installed app would have lost its
 * offline copy of the guide, the maps, and the OpenDyslexic font.
 *
 * Run after `vite build`. Exits non-zero if sw.js is missing or does not
 * list every required file below.
 */

import { readFileSync, existsSync } from 'fs';

const swPath = 'dist/sw.js';

// Files whose absence from the precache would break an offline feature.
// Patterns, not exact names, because Vite adds content hashes.
const required = [
  /^index\.html$/,
  /^assets\/index-[^/]+\.js$/,
  /^assets\/index-[^/]+\.css$/,
  /^assets\/vendor-[^/]+\.js$/,
  /^vendor\/leaflet\/leaflet\.js$/,
  /^fonts\/OpenDyslexic-Regular\.woff2$/,
  /^fonts\/MontserratAlternates-700-latin\.woff2$/,
  /^little-free-pantries-map\.html$/,
  /^naloxone-locations-map\.html$/,
];

if (!existsSync(swPath)) {
  console.error(`✗ ${swPath} not found. Run vite build first.`);
  process.exit(1);
}

const sw = readFileSync(swPath, 'utf8');
const urls = [...sw.matchAll(/url:"([^"]+)"/g)].map(m => m[1]);
const missing = required.filter(re => !urls.some(u => re.test(u)));

if (missing.length > 0) {
  console.error(`✗ Service worker precaches ${urls.length} entries but is missing:`);
  for (const re of missing) console.error(`    ${re}`);
  console.error('  Check the build log for a workbox "error occurred when globbing" warning.');
  process.exit(1);
}

console.log(`✓ Service worker precaches ${urls.length} entries, including all required offline files`);
