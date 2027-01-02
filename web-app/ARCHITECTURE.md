# Web App Architecture Documentation

## Overview

This is a Progressive Web App (PWA) built with Vite that provides an
offline-capable, mobile-first interface for the SLO County Homeless Resource
Guide. The app bundles markdown content at build time for optimal performance
and offline functionality.

## Technology Stack

- **Build Tool**: Vite 8.4 (bundles with Rolldown)
- **Markdown Parser**: Marked 18.4
- **HTML Sanitizer**: DOMPurify 3.5
- **PWA Plugin**: vite-plugin-pwa 2.0 (Workbox 7.4)
- **CSS**: Vanilla CSS with mobile-first approach
- **JavaScript**: ES6+ modules (no framework)

## Architecture Principles

1. **Content is Bundled**: Markdown files are imported at build time as raw
   text strings
2. **Client-Side Rendering**: All markdown parsing and HTML generation happens
   in the browser
3. **State Persistence**: LocalStorage saves user position and preferences
4. **Offline-First**: Service worker caches all assets for offline use
5. **Serverless Backend**: Cloudflare Pages Functions and Workers handle
   feedback emails

## Directory Structure

```text
web-app/
├── index.html              # Main HTML template with app shell
├── package.json            # Dependencies and build scripts
├── vite.config.js          # Vite config + PWA manifest
├── map-data-helper.html    # Utility for adding map coordinates
├── vite-plugin-minify-markdown.js       # Strips comments from bundled markdown
├── vite-plugin-print-map-helper-url.js  # Prints map-data-helper.html URL in dev
├── src/
│   ├── main.js             # App initialization, routing, state
│   ├── style.css           # All CSS styles
│   ├── markdownParser.js   # Directory entry extraction
│   ├── linkEnhancer.js     # Smart hyperlink conversion
│   ├── feedback.js         # Feedback button & API submission
│   ├── shareButton.js      # Share functionality
│   ├── installPrompt.js    # PWA install prompt handling
│   ├── fontSizeControl.js  # Font size and OpenDyslexic toggle
│   ├── modal.js            # Shared dialog focus management
│   ├── motion.js           # prefers-reduced-motion helpers
│   ├── strings.js          # Internationalization strings
│   ├── i18nInit.js         # i18n initialization
│   └── languageSwitcher.js # Language switcher UI
├── scripts/                # Build and validation scripts
│   ├── extract-map-data.js # Extract coordinates (both languages)
│   ├── a11y-smoke.mjs      # Headless accessibility behaviour tests
│   ├── check-vendor-updates.mjs # Upstream version check for vendored assets
│   └── validate-html.js    # HTML validation script
├── vendor-manifest.json    # Versions of assets vendored into public/
├── public/                 # Static assets (icons, robots.txt, maps)
│   ├── _headers            # Cloudflare Pages caching + CORS rules
│   ├── fonts/              # Self-hosted woff2 + OFL licence texts
│   ├── vendor/leaflet/     # Self-hosted Leaflet 1.9.4 + BSD licence
│   ├── map-feedback.js     # Shared feedback library for map pages
│   ├── map-i18n.js         # Translations for the standalone map pages
│   ├── *-map.html          # Map viewer pages (libraries, pantries, naloxone)
│   └── *-data{,-es}.js     # Auto-generated map coordinate data, per language
├── functions/              # Cloudflare Pages Functions (serverless)
│   ├── api/
│   │   └── feedback.js     # Feedback API endpoint
│   ├── assets/
│   │   └── [[path]].js     # 404 (not SPA fallback) for missing /assets/*
│   └── _worker-email-sender/  # Email sending Worker
│       ├── index.js        # Worker code
│       ├── wrangler.toml   # Worker configuration
│       └── package.json    # Worker dependencies (mimetext)
└── dist/                   # Production build output
```

## Core Components

### 1. main.js - Application Core

**Purpose**: Initializes the app, manages routing, handles state persistence

**Key Functions**:

- `init()`: Entry point, sets up navigation, search, directory overlay
- `loadMarkdownContent()`: Imports markdown from parent directory
- `showSection(sectionName)`: Shows/hides sections, updates nav state
- `setupNavigation()`: Handles Resources/Directory/About button clicks
- `setupSearch()`: Implements search across all content
- `setupDirectoryOverlay()`: Creates modal popup for directory entries
- `saveState()/restoreState()`: LocalStorage persistence
- `initTOCButton()`: Sets up "Jump to TOC" floating button

**State Object**:

```javascript
{
  currentSection: 'resources',     // Current view
  scrollPositions: {},             // Saved scroll per section
  resourcesContent: '',            // Parsed HTML
  directoryContent: '',            // Parsed HTML
  directoryEntries: Map(),         // ID -> entry mapping
  searchIndex: [],                 // Searchable text
  currentDirectoryEntry: null      // Open modal entry
}
```

### 2. markdownParser.js - Content Processing

**Purpose**: Parses markdown and extracts directory entries

**Key Functions**:

- `parseMarkdown(markdown)`: Converts markdown to sanitized HTML. It also
  gives each paragraph that holds only a bold "In this section:" /
  "En esta sección:" label the class `section-mini-toc`, which `style.css`
  uses to style a section's mini table of contents (CSS cannot select by text)
- `extractDirectoryEntries(markdown)`: Finds all `<a id="...">` anchors in Directory
- `normalizeTitle(title)`: Cleans entry names for matching

**Directory Entry Format**:

```javascript
{
  id: 'entry-id',           // From <a id="entry-id">
  title: 'Organization Name',
  aliases: ['Name', 'Org'],  // Variations for matching
  startLine: 123,           // Line number in markdown
  endLine: 145              // Line number where entry ends
}
```

### 3. linkEnhancer.js - Smart Hyperlinks

**Purpose**: Makes phone numbers, emails, and addresses clickable

**Key Functions**:

- `enhanceLinks(html)`: Main enhancement function
- `enhancePhoneLinks()`: Converts `805-123-4567` to `tel:` links
- `enhanceEmailLinks()`: Converts emails to `mailto:` links
- `enhanceLocationLinks()`: Converts map icons to location handlers

**Special Handling**:

- Preserves existing `<a>` tags
- Handles phone extensions (`x123`)
- Adds ARIA labels for accessibility
- Creates click handlers for map links

### 4. feedback.js - User Feedback System

**Purpose**: Allows users to report errors and suggestions via immediate
email sending

**Key Functions**:

- `initFeedback()`: Sets up feedback button and modal
- `openFeedbackModal()`: Shows feedback form
- `handleSubmit()`: Posts feedback data to API endpoint

**Architecture**:

```text
User submits form
    ↓
POST /api/feedback (Pages Function)
    ↓
Service Binding to Email Worker
    ↓
Cloudflare Email Routing
    ↓
Email delivered to recipient
```

**Email Content Includes**:

- User's name (optional)
- User's email (optional, for reply)
- Feedback type
- Message content
- Current section/page context
- URL with anchor
- Timestamp

### 5. shareButton.js - Share Functionality

**Purpose**: Enables sharing of pages and entries with QR code support

**Key Functions**:

- `initShareButton()`: Sets up global share button
- `createSectionShareButton()`: Inline share for sections
- `showNotification()`: Displays copy confirmation with QR code option
- `showQrCodeModal()`: Shows QR code modal for the copied link
- `hideQrCodeModal()`: Closes the QR code modal
- `downloadQrCode()`: Downloads QR code as PNG image

**Share Behavior**:

- Uses Web Share API on mobile
- Falls back to clipboard copy on desktop
- Generates shareable URLs with hash fragments
- Shows notification toast after successful copy
- Provides "View QR Code" button in notification for cross-platform sharing
- QR codes generated using qr-creator library (4.75kB gzipped)

**QR Code Modal Features**:

- Displays QR code (256×256px with rounded corners)
- Shows the full URL for reference
- Download button to save QR code as PNG
- Accessible keyboard navigation (Escape to close)
- Click overlay to close
- High error correction level (H) for reliability

### 6. installPrompt.js - PWA Installation

**Purpose**: Manages PWA installation prompt and browser-specific
instructions

**Key Functions**:

- `initInstallPrompt()`: Sets up install button and event listeners
- `handleInstallClick()`: Triggers native install prompt
- `getInstallInstructions()`: Returns platform-specific install steps
- `detectBrowser()`: Identifies browser/platform for tailored instructions
- `isStandalone()`: Checks if app is already installed

**Browser Detection**:

- iOS Safari (required for iOS installation)
- Chrome (Android and Desktop)
- Firefox (Android and Desktop)
- Edge, Brave, Opera, Samsung Internet
- Provides fallback instructions for unsupported browsers

**Installation Flow**:

```text
beforeinstallprompt event → Store deferred prompt → Show install button
User clicks install → Trigger prompt → Handle outcome → Hide button
```

### 7. fontSizeControl.js - Text Size and Font Accessibility

**Purpose**: Allows users to adjust text size and enable OpenDyslexic font

**Key Functions**:

- `initFontSizeControl()`: Sets up font size controls and dyslexic toggle
- `changeFontSize(step)`: Increase/decrease font size
- `resetFontSize()`: Restore default size
- `toggleDyslexicFont(enabled)`: Switch to OpenDyslexic font
- `loadFontSize()/saveFontSize()`: LocalStorage persistence

**Font Size Scale**:

- 8 levels: 80%, 90%, 100%, 110%, 120%, 130%, 140%, 150%
- Default: 100%
- Persisted in localStorage

**Accessibility Features**:

- Visual preview of current size
- Keyboard-accessible controls
- Escape key closes popup
- OpenDyslexic font toggle for dyslexia support

### 8. Internationalization (i18n) System

The app supports multiple languages through a comprehensive i18n system consisting of three main modules:

#### 8a. strings.js - Language Strings

**Purpose**: Centralizes all user-facing text for all supported languages

**Supported Languages**:

- English (`en`)
- Latin American Spanish (`es`)

**Structure**:

```javascript
const strings = {
  en: {
    meta: { title, description },
    nav: { resources, directory, about, ... },
    search: { placeholder, noResults, ... },
    feedback: { button, modal, ... },
    fontSize: { button, popup, ... },
    share: { button, notifications, ... },
    directory: { closeButton, feedbackButton, ... },
    toc: { button: { ariaLabel, title } },
    install: { button: { ariaLabel, title } },
    about: { title, intro, reportErrors, ... },
    language: { label, english, spanish }
  },
  es: {
    // Complete Spanish translations
  }
}
```

**Key Functions**:

- `getCurrentLanguage()`: Detects language from localStorage, URL param (?lang=es), or browser language
- `getStrings()`: Returns all strings for current language
- `getString(path)`: Gets specific string by dot notation path
- `setLanguage(lang)`: Saves language preference and reloads app
- `availableLanguages`: Array of supported language codes

**Language Detection Priority**:

1. localStorage (user's explicit choice)
2. URL parameter (?lang=es)
3. Browser language preference
4. Default to English

#### 8b. i18nInit.js - UI Initialization

**Purpose**: Dynamically sets HTML content based on selected language

**Key Functions**:

- `initI18n()`: Main initialization function called early in app startup
- `updateMetaTags(strings)`: Sets page title and description
- `updateNavigation(strings)`: Updates nav buttons and aria-labels
- `updateSearch(strings)`: Sets search placeholder and labels
- `updateLoadingStates(strings)`: Sets loading messages. Note that the
  *initial* loading placeholders are translated earlier, by an inline script
  in `index.html` — see *Loading placeholders* below. This function still
  runs, but by the time it does the placeholders are usually gone.
- `updateButtons(strings)`: Updates button labels and aria-labels
- `updateFontSizeControl(strings)`: Sets font control UI text

**Called**: At the beginning of `init()` in main.js

#### 8c. languageSwitcher.js - Language Selection UI

**Purpose**: Provides UI for users to switch languages

**Features**:

- Compact button showing globe icon (🌐) and current language code
- Dropdown menu with all available languages
- Highlights currently selected language
- Keyboard accessible (Arrow keys, Home, End, Escape)
- Saves selection to localStorage and reloads page

**Location**: Top-right corner of header, next to navigation

**Styling**: See `.language-switcher`, `.language-switcher-btn`, `.language-menu` in style.css

#### Adding a New Language

To add support for a new language:

1. **Add translations to strings.js**:
   - Copy the `en` object
   - Rename it to the new language code (e.g., `fr` for French)
   - Translate all string values
   - Keep the same structure and function signatures

2. **Create translated markdown files**:
   - Create `Resource guide_[lang].md`, `Directory_[lang].md`, and `About_[lang].md` in the parent directory
   - Example: `Resource guide_fr.md`, `Directory_fr.md`, `About_fr.md`
   - These files should contain the translated content

3. **Update main.js imports**:
   - Add imports for the new language's markdown files
   - Add conditions to select the correct files based on language
   - Example:

     ```javascript
     import resourcesMarkdownFr from '../../Resource guide_fr.md?raw';
     // ... add similar imports for directory and about

     // Update the selection logic
     const resourcesMarkdown = currentLang === 'fr' ? resourcesMarkdownFr :
                               currentLang === 'es' ? resourcesMarkdownEs :
                               resourcesMarkdownEn;
     ```

4. **Update language switcher**:
   - Add the language name to the `language` section in all language objects
   - Example: Add `french: 'Français'` to both `en` and `es` objects

5. **Language detection works automatically**:
   - The system automatically detects available languages from the `strings` object
   - Language detection, persistence, and UI updates work automatically

**Example**:

```javascript
// In strings.js
const strings = {
  en: { /* existing English strings */ },
  es: { /* existing Spanish strings */ },
  fr: {
    meta: {
      title: 'Guide des ressources pour sans-abri du comté de SLO',
      description: '...'
    },
    // ... complete French translations
  }
};
```

### 9. modal.js - Dialog Focus Management

Shared by all three modals (directory entry, feedback form, QR code). Before
this module each of them handled focus differently and none handled it fully.

**Responsibilities:**

- Applies `role="dialog"`, `aria-modal="true"` and `aria-labelledby`
- Moves focus to the dialog container. The directory entry starts on a hidden
  copy of its name instead (`#directory-entry-title`), because VoiceOver and
  TalkBack read the buttons first when the container has focus. It is inside
  the scrolling box, so the arrow keys still scroll a long entry
- Traps `Tab` inside the dialog, registering exactly one handler per
  open and removing it on close
- Makes everything outside the dialog `inert` — walking *up* the ancestor
  chain and inerting siblings at each level, because the directory overlay is
  nested inside `#app` and inerting only `<body>`'s children would leave the
  header, toolbar and guide reachable
- Restores focus to the element that opened the dialog. Callers can pass it as
  `trigger`, because Safari doesn't focus a link when it is tapped. If one
  dialog opens another, focus goes back to what opened the first one
- Handles re-opening the dialog that is already open (a directory entry
  linking to another entry) as a content swap: it does not re-inert the
  background, keeps the original trigger for focus restore, and replaces the
  `Tab` handler rather than stacking a second one. Re-inerting an
  already-inert background used to record nothing to restore, leaving every
  link on the page dead after close; `npm run test:a11y` section 4b covers it

**API:** `openModal(el, {labelledBy, label, initialFocus, trigger})`, `closeModal(el)`,
`isModalOpen()`

### 10. motion.js - Reduced Motion

CSS media queries cannot reach `scrollIntoView()`, so JavaScript-driven
scrolling has to check the preference itself.

**API:** `scrollBehavior()` returns `'auto'` or `'smooth'`;
`prefersReducedMotion()` returns a boolean.

### 11. style.css - Visual Design

**Key Features**:

- Mobile-first responsive design
- CSS custom properties for theming
- Accessible focus indicators
- Print stylesheet
- High contrast mode support

**Ordering constraint**: the `@media (forced-colors: active)` block must stay
**last** in `style.css`. Windows High Contrast Mode strips `background-color`,
so that block is the only thing drawing a boundary around the floating
buttons — and its selectors (`#share-btn`, `.feedback-fab`, …) are the same
IDs and single classes that later rules set `border: none` on. Equal
specificity means the later rule wins, so moving the block up the file makes
it silently inert. `npm run test:a11y` section 16 fails if that happens.

**Color Palette** (matches Shower the People branding):

- Primary Blue: #3877ff
- Primary Orange: #e75e13
- White: #ffffff
- Plus semantic colors for links, visited, etc.

### 12. Serverless Backend - Feedback Email System

**Purpose**: Sends feedback emails immediately without requiring user's
email client

**Architecture**:

```text
Pages Function (/api/feedback)
    ↓ (Service Binding)
Email Worker (email-sender-worker)
    ↓ (Email Routing Binding)
Cloudflare Email Routing
    ↓
Recipient Email
```

**Components**:

#### functions/api/feedback.js (Pages Function)

- Receives POST requests from frontend
- Accepts only JSON sent from the site's own pages (checks `Origin`; sends no
  CORS headers). Scripts outside a browser can forge `Origin`, so this is not
  a substitute for a Cloudflare rate limiting rule
- Rejects bodies over 64 KB and messages over 10,000 characters; the forms set
  a matching `maxlength`
- Validates and formats feedback data; shortens the other fields and puts each
  on a single line
- Calls email-sender-worker via service binding
- Returns success/error response

#### functions/assets/[[path]].js (Pages Function)

Not part of the feedback flow; documented here with the other Functions.

- With no top-level `404.html`, Pages runs in SPA mode and answers *any*
  missing path with `index.html` and a 200. Under `/assets/`, `_headers`
  makes that response immutable for a year, so a missing script URL gets
  HTML cached in its place (zone cache *and* browser cache).
- The Function passes each `/assets/*` request to `context.next()`. If the
  answer is HTML (Vite never emits HTML into `assets/`), it returns a
  `404` with `Cache-Control: no-store` instead.
- Otherwise it passes the asset through and restates the year-long
  `immutable` header with `set()`, because Cloudflare documents that
  `_headers` is not applied to Function responses.
- Only requests that miss the zone cache reach it, so invocation volume is
  small.

#### _worker-email-sender (Cloudflare Worker)

- Uses `mimetext` library to construct RFC-5322 compliant emails
- Sends via Cloudflare Email Routing binding
- Supports Reply-To headers when user provides email
- Handles errors with detailed logging
- Has no public address (`workers_dev = false`); reachable only through the
  service binding

**Configuration Requirements**:

1. Email Routing enabled for domain
2. Destination email verified in Cloudflare
3. Service binding configured in Pages settings
4. Worker deployed with email binding

### 13. Map Pages - Geographic Resource Visualizations

**Purpose**: Standalone HTML pages displaying resources on interactive
OpenStreetMap maps

**Map Pages**:

- `little-free-libraries-map.html` - Community book exchanges
- `little-free-pantries-map.html` - Community food pantries
- `naloxone-locations-map.html` - Naloxone/Narcan access points

**Features**:

- OpenStreetMap with Leaflet.js
- Auto-centers and zooms to show all markers
- Color-coded markers (blue for libraries, orange for pantries, red for
  naloxone)
- Click markers to see location details
- Feedback button integration via map-feedback.js
- Mobile-responsive design

**Data Source**:

- Coordinate data extracted from markdown files via `extract-map-data.js`
- Auto-generated JavaScript files: `*-data.js`
- Map links in markdown use format:
  `<a class="map-link" data-lat="..." data-lon="..." data-zoom="..."
  data-label="...">Map</a>`

### 14. Markdown Minification Plugin

**Purpose**: Custom Vite plugin to reduce markdown file size in the bundle

**File**: `vite-plugin-minify-markdown.js`

**How it works**:

1. Intercepts `.md?raw` imports during build
2. Removes HTML comments (source annotations)
3. Removes trailing whitespace from lines
4. Reduces multiple consecutive blank lines to max 3
5. Trims leading/trailing whitespace from document

**Impact**:

- Reduces bundle size by ~110-124KB (~15%)
- Removes ~22KB of HTML comments from Resource guide.md
- Preserves markdown structure and formatting
- No impact on runtime - optimization happens at build time

### 15. Build Scripts

**Purpose**: Automation scripts for data extraction and validation

#### scripts/extract-map-data.js

**Purpose**: Extracts geographic coordinates from markdown files and
generates JavaScript data files for map pages

**How it works**:

1. Reads `Directory.md` and `Resource guide.md`
2. Finds sections by ID (e.g., `Little-Free-Libraries`, `naloxone-narcan`)
3. Extracts all map links with coordinates
4. Parses location names and addresses
5. Generates JavaScript files with location arrays

**Output files**:

- `public/little-free-libraries-data.js`
- `public/little-free-pantries-data.js`
- `public/naloxone-locations-data.js`

**When to run**:

- Automatically runs during `npm run build`
- Can run manually with `npm run extract-map-data`
- Run whenever map coordinates are added/changed in markdown files

#### scripts/validate-html.js

**Purpose**: Validates HTML output for accessibility and correctness

**When to run**:

- Automatically runs after `npm run build` (unless using `build:novalidate`)
- Validates both source `index.html` and built `dist/index.html`

#### scripts/check-precache.mjs

**Purpose**: Confirms the generated service worker (`dist/sw.js`) precaches
the files the app needs offline: the app shell, the vendor chunk, Leaflet,
the self-hosted fonts, and the map pages.

**Why**: Workbox only *warns* when it cannot glob `dist/`; the build still
succeeds. In December 2026 a routine `npm update` produced a lockfile in which
workbox-build failed this way, so `sw.js` precached 8 entries instead of 51.
The installed app would have lost its offline copy of the guide.

**When to run**:

- Automatically runs during `npm run build`, before HTML validation
- Runs in the Accessibility workflow after `build:novalidate`
- Can run manually with `npm run check:precache` after any build

### 16. Map Helper URL Plugin

**Purpose**: Custom Vite plugin that prints the URL of the Map Data Helper
tool alongside the main site URL when the dev server starts

**File**: `vite-plugin-print-map-helper-url.js`

**How it works**:

1. Wraps `server.printUrls` in `configureServer`, calling the original first
2. Reads the resolved local URL from `server.resolvedUrls.local[0]` (correct
   even with a custom `--port` or `--host`)
3. Logs an additional `➜  Map Tool:` line pointing at
   `map-data-helper.html`

**Why it's needed**:

- `map-data-helper.html` must be loaded over `http://`, not opened as a
  `file://` URL — OpenStreetMap's tile server blocks tile requests that
  have no `Referer` header (browsers never send one for local files), so
  tiles fail to load if the file is double-clicked
- Printing the dev-server URL for the tool makes the correct way to open it
  discoverable without needing to check `CONTRIBUTING.md`

## Data Flow

### App Initialization

```text
1. User loads page
   ↓
2. main.js init()
   ↓
3. Import markdown files (build-time)
   ↓
4. Parse markdown to HTML
   ↓
5. Extract directory entries
   ↓
6. Enhance links (phone, email, location)
   ↓
7. Restore saved state (localStorage)
   ↓
8. Show appropriate section          ← placeholder is replaced here
   ↓
   (background, after first paint)
   ↓
9. Render Directory and About
   ↓
10. Build search index
```

The search index is built in step 10, *not* on the critical path. See
*Deferred search index* under Search Implementation.

### Directory Link Click

```text
1. User clicks directory link in Resources
   ↓
2. Event intercepted by main.js
   ↓
3. Extract entry ID from link href
   ↓
4. Look up entry in directoryEntries Map
   ↓
5. Extract entry HTML from full directory
   ↓
6. Show directory overlay modal
   ↓
7. Render entry HTML in modal
   ↓
8. Enhance links in modal content
   ↓
9. Update browser history (optional)
```

### Search Flow

```text
1. User types in search box
   ↓
2. Filter searchIndex by query
   ↓
3. Rank results by relevance
   ↓
4. Render as <ul role="listbox"> of <li role="option">
   (the result count sits outside the listbox: a listbox
    may contain only options)
   ↓
5. User picks one, by click OR by ↓/↑/Home/End then Enter
   (keyboard selection moves aria-activedescendant and
    aria-selected; focus stays on the input, per the
    ARIA combobox pattern)
   ↓
6. Navigate to section/entry and move focus there
   ↓
7. Close dropdown, clear aria-activedescendant
```

The search input is a full ARIA combobox: `role="combobox"`,
`aria-expanded`, `aria-controls` pointing at the listbox,
`aria-autocomplete="list"`, and a visible `<label>` (no competing
`aria-label`, so the visible and accessible names match).

## Content Import System

### Build-Time Import

```javascript
// In main.js
// Import both English and Spanish markdown files
import resourcesMarkdownEn from '../../Resource guide.md?raw';
import directoryMarkdownEn from '../../Directory.md?raw';
import aboutMarkdownEn from '../../About.md?raw';
import resourcesMarkdownEs from '../../Resource guide_es.md?raw';
import directoryMarkdownEs from '../../Directory_es.md?raw';
import aboutMarkdownEs from '../../About_es.md?raw';

// Select the correct markdown files based on current language
const currentLang = getCurrentLanguage();
const resourcesMarkdown = currentLang === 'es' ? resourcesMarkdownEs : resourcesMarkdownEn;
const directoryMarkdown = currentLang === 'es' ? directoryMarkdownEs : directoryMarkdownEn;
const aboutMarkdown = currentLang === 'es' ? aboutMarkdownEs : aboutMarkdownEn;
```

**How it works**:

1. Vite's `?raw` suffix imports files as text strings
2. All markdown files (English and Spanish) are bundled into JavaScript at build time
3. The correct language version is selected at runtime based on user's language preference
4. When language is changed via language switcher, the page reloads and loads the new language's markdown
5. No network requests needed at runtime
6. Works offline after first load

**Trade-offs**:

- ✅ Fast loading (no fetch() calls)
- ✅ Guaranteed offline functionality
- ✅ No CORS issues
- ❌ Must rebuild to update content
- ❌ Larger JavaScript bundle

### Directory Entry Format

Entries in Directory.md follow this structure:

```markdown
## <a id="entry-id">Organization Name</a>

- Website: [example.org](https://example.org)
- Location: 123 Main St., City <a href="#" class="map-link" data-lat="35.123" data-lon="-120.456">Map</a>
- Phone: [805-123-4567](tel:+1-805-123-4567)
- Email: [info@example.org](mailto:info@example.org)
- Hours: M-F 9am-5pm
```

**Key Requirements**:

- Must have `<a id="unique-id">` anchor
- ID should be kebab-case
- One ## heading per entry
- Next ## heading marks end of entry

## State Management

### LocalStorage Keys

- `resourceGuideState`: Serialized state object
- Saved on every navigation/scroll
- Restored on page load

### State Persistence

```javascript
// What gets saved
{
  currentSection: 'resources',
  scrollPositions: {
    resources: 1234,
    directory: 567,
    about: 0
  }
}
```

## PWA Features

### Service Worker

- Generated automatically by vite-plugin-pwa
- Caches all static assets
- Provides offline functionality
- Updates automatically on new build

### Manifest (manifest.webmanifest)

```json
{
  "name": "SLO County Homeless Resource Guide",
  "short_name": "VivaSLO",
  "theme_color": "#2c5282",
  "background_color": "#ffffff",
  "display": "standalone",
  "icons": [...]
}
```

### Install Prompt

- Browser automatically shows install prompt
- User can add to home screen
- App runs as standalone application

## Navigation & Routing

### Hash-Based Routing

- `#resources` → Resources section
- `#directory` → Full directory
- `#directory/entry-id` → Specific directory entry
- `#about` → About section

### History Management

- Uses `history.pushState()` for clean URLs
- Handles browser back/forward buttons
- Updates URL without page reload

## Search Implementation

### Deferred search index

`indexResourceSections()` re-parses every section of the guide through
`marked` and `DOMPurify` a second time, independently of the render pass. It
costs about as much as rendering the whole guide — roughly 900ms on a 4x
CPU-throttled profile — and nothing needs it until the user types.

It therefore runs in the background step after first paint, not during
`loadResourcesContent()`. Building it on the critical path was keeping the
"Loading resources…" placeholder on screen about twice as long as necessary,
on first load and on every language switch (`setLanguage()` reloads the page,
so a switch pays the full critical path again).

Two callers, guarded by `ensureSearchIndex()` so the work happens once:

- `loadRemainingContent()` — the normal path, right after Directory and About
  render.
- `performSearch()` — the fallback. The background step is scheduled with
  `requestAnimationFrame`, which a background tab can starve indefinitely, so
  search must be able to build the index itself. `npm run test:a11y` section
  19 stubs `requestAnimationFrame` to a no-op and asserts search still
  returns results.

**If you add work to `loadResourcesContent()`, measure it.** Everything in
that function delays the placeholder disappearing.

### Index Structure

```javascript
searchIndex = [
  {
    type: 'resource',        // or 'directory'
    section: 'Housing',      // section name
    title: 'Emergency Shelter',
    text: 'full text content...',
    anchor: 'housing'
  },
  // ...
]
```

### Search Algorithm

1. Split query into words
2. Filter entries containing all words (case-insensitive)
3. Rank by:
   - Title matches (highest)
   - Early position in text
   - Multiple matches
4. Return top 10 results

## Accessibility Features

### ARIA Labels

- All interactive elements have labels
- Screen reader announcements for state changes
- Live regions for dynamic content

### Keyboard Navigation

- Tab order follows logical flow
- Enter/Space activate buttons
- Escape closes modals
- Focus indicators visible

### Skip Links

- "Skip to main content" at top
- Hidden until focused
- Jumps past navigation

## Performance Considerations

### Bundle Size

- Vendor JS bundle: ~58KB (uncompressed), ~20KB (gzipped)
- Main JS bundle: ~645KB (uncompressed), ~176KB (gzipped)
- CSS: ~34KB (uncompressed), ~7KB (gzipped)
- Total: ~737KB uncompressed, ~203KB gzipped
- Dist directory: ~2.4MB (includes PWA assets, maps, icons)

### Optimization Strategies

1. **Code Splitting**: Vendor code (marked, DOMPurify) separated for better caching
2. **Progressive Loading**: Resources load first, Directory/About load in background
3. **Deferred Initialization**: Non-critical features initialized after content displays
4. **Lazy Font Loading**: OpenDyslexic font loads only when needed
5. **Markdown Minification**: HTML comments and whitespace removed from bundled markdown
6. **Tree Shaking**: Unused code removed
7. **Minification**: JS/CSS minified in production
8. **Caching**: Aggressive service worker caching
9. **Font Loading**: Fonts are self-hosted, with `font-display: swap` so text shows while they load

### Loading Performance

- Initial bundle download: ~196KB gzipped (vendor + main chunks)
- Progressive rendering: Resources section appears before Directory/About load
- First Contentful Paint: Improved via deferred initialization
- Time to Interactive: Faster via progressive content loading
- Font loading: Non-blocking with display:swap and lazy loading
- Search index built after first paint, not before (see *Deferred search
  index*)

Measured time from the guide HTML landing in the DOM to the browser being
free to paint it, median of 7 loads at 390x844:

| | before deferring the index | after |
|---|---|---|
| Desktop (no throttling) | 969ms | 827ms |
| 4x CPU throttle (low-end phone) | 3297ms | 2263ms |

What remains is dominated by `parseMarkdown` (~350ms at 4x) and
`DOMPurify.sanitize` (~380ms at 4x) — both unavoidable for rendering the
guide. The post-render enhancement passes together cost about 100ms, so
there is no further cheap win in `renderResources()`.

## Build Process

### Development

```bash
npm run dev
```

- Starts Vite dev server on port 5173
- Hot module replacement enabled
- Source maps for debugging
- No PWA service worker (for faster reload)

### Production Build

```bash
npm run build
```

1. Extracts map data from markdown (`extract-map-data.js`)
2. Vite bundles all code
3. Imports markdown as raw text (minified via custom plugin)
4. Splits vendor code (marked, DOMPurify) into a separate chunk with a
   Rolldown `codeSplitting` group (Vite 8 removed the object form of
   `manualChunks`)
5. Minifies JS and CSS (CSS via Lightning CSS)
6. Generates service worker
7. Creates PWA manifest
8. Outputs to `dist/`
9. Checks the service worker's precache list (`check-precache.mjs`)
10. Validates HTML output (`validate-html.js`)

**Alternative build command**:

```bash
npm run build:novalidate
```

Same as above, but skips the markdown lint, precache check, and HTML
validation steps (faster for development
iterations).

### Build Output

```text
dist/
├── index.html              # Entry point
├── assets/
│   ├── index-[hash].js     # Main bundle
│   └── index-[hash].css    # Styles
├── icon-*.png              # PWA icons
├── manifest.webmanifest    # PWA manifest
├── sw.js                   # Service worker
└── workbox-[hash].js       # Service worker runtime
```

## Deployment

### Requirements

- Static file hosting (any web server)
- HTTPS required for PWA features
- Single-page app routing (all requests → index.html)

### Server Configuration

See README.md for Apache/Nginx configs

### Update Process

1. Edit markdown files in parent directory
2. Run `npm run build`
3. Deploy `dist/` contents to web server
4. Service worker auto-updates clients

## Common Modification Tasks

### Adding a New Section

1. Add button to nav in `index.html`
2. Add section element to main
3. Handle in `showSection()` in main.js
4. Add to state persistence

### Changing Color Scheme

1. Update CSS custom properties in `style.css`
2. Update theme_color in `vite.config.js` manifest
3. Update meta theme-color in `index.html`

### Adding Search Filters

1. Extend search index in `main.js`
2. Add filter UI in `setupSearch()`
3. Modify search algorithm to check filters

### Customizing Email Feedback

1. Edit email template in `feedback.js`
2. Change recipient address
3. Modify included context fields

## Testing

### Manual Testing Checklist

- [ ] All three sections load
- [ ] Directory links open modal
- [ ] Phone/email/address links work
- [ ] Search returns results
- [ ] Share buttons work
- [ ] Feedback opens email
- [ ] TOC button jumps to top
- [ ] State persists on refresh
- [ ] Works offline after first load
- [ ] Install prompt appears (mobile)

### Browser Testing

- Chrome/Edge 90+
- Firefox 88+
- Safari 14+
- Mobile browsers (iOS/Android)

## Troubleshooting

### Content Not Loading

- Check file paths in main.js imports
- Verify markdown files exist in parent dir
- Check browser console for errors

### Directory Links Not Working

- Verify `<a id="...">` anchors in Directory.md
- Check that IDs match link hrefs
- Ensure Directory.md structure is correct

### Build Failures

- Run `npm install` to update dependencies
- Check Node.js version (22.22+ or 24.8+ required; html-validate 11 needs it)
- Clear `node_modules/` and reinstall

### Service Worker Issues

- Hard refresh: Ctrl+Shift+R
- Clear browser cache
- Unregister service worker in DevTools
- Check for service worker errors in console

## Future Enhancement Ideas

- Multi-language support (Spanish)
- Advanced filtering (by location, category)
- Favorites/bookmarks with sync
- Map view of all locations
- Print-optimized individual entries
- Dark mode support
- Voice search integration
- Offline edit suggestions queue

## Dependencies Explanation

### Frontend Dependencies

#### marked (18.4)

- Converts markdown to HTML
- Supports GitHub Flavored Markdown
- Configurable with extensions
- Used in: `markdownParser.js`

#### DOMPurify (3.5)

- Sanitizes HTML to prevent XSS
- Removes dangerous tags/attributes
- Used after markdown parsing
- Used in: `markdownParser.js`

#### qr-creator (1.0.0)

- Lightweight QR code generator (4.75kB gzipped)
- No external dependencies
- Supports gradient fills and rounded corners
- Generates QR codes on HTML5 canvas
- High error correction levels (L, M, Q, H)
- Used in: `shareButton.js`

#### vite (8.4)

- Build tool and dev server
- Hot module replacement
- ES modules support
- Tree shaking and minification

#### vite-plugin-pwa (2.0)

- Generates service worker
- Creates PWA manifest
- Handles cache strategies
- Enables offline functionality

### Backend Dependencies (Email Worker)

#### mimetext (3.0.28)

- RFC-5322 compliant MIME message builder
- Used to construct properly formatted emails
- Handles headers, encoding, and message structure
- Used in: `functions/_worker-email-sender/index.js`

#### cloudflare:email (built-in)

- Cloudflare's Email Routing API
- Provides EmailMessage class
- Native Workers runtime module
- No separate installation required

## Code Style Guidelines

### JavaScript

- Use ES6+ features
- Prefer `const` over `let`
- Use template literals for strings
- Async/await for async operations
- JSDoc comments for functions

### CSS

- Mobile-first media queries
- CSS custom properties for values
- BEM-like naming for components
- Semantic class names

### Accessibility

- ARIA labels on all interactive elements
- Semantic HTML elements
- Keyboard navigation support
- Focus indicators visible
- Color contrast ratios meet WCAG AA

## Contact & Support

For questions about this architecture:

- See main README.md
- Check CHANGELOG.md for recent changes
- Review git commit history

---

*Last updated: 2027-01-02*
*Document version: 1.16*

## Changelog

### Version 1.16 (2027-01-02)

- Rewrote `../ACCESSIBILITY_AUDIT.md` to describe the current state.
- Corrected the font loading note: fonts are self-hosted, not from Google Fonts.

### Version 1.15 (2027-01-02)

- The feedback form's Send button is reset after a successful send, not only
  after a failed one, so a second message can be sent without reloading.

### Version 1.14 (2027-01-01)

- Screen readers say the name of a directory entry before its buttons: focus
  starts on a hidden copy of the name, `#directory-entry-title`.
- Closing an entry on an iPhone returns to the link that opened it. So does
  closing the feedback form opened from inside an entry.
- An entry opened from a scrolled entry starts at the top, and Shift+Tab right
  after opening a dialog stays inside it.

### Version 1.13 (2027-01-01)

- TalkBack can reach the search results: the highlight `<mark>` has `role="none"`.
- Opening a section from search, or using the Index button, moves focus there.

### Version 1.12 (2027-01-01)

- The "In this section:" box now also covers numbered lists. The rule matched
  only `ul`, so sections whose mini table of contents is an `ol` showed the
  list outside the shaded box.
- The two sections that used numbered lists there now use bullets, like the
  other sections, in both languages.

### Version 1.11 (2026-12-23)

Feedback endpoint hardening:

- `functions/api/feedback.js` refuses posts from other websites, limits the
  size of what it accepts, and no longer returns internal error details.
- `email-sender-worker` no longer gets a public `workers.dev` address. This
  takes effect when the Worker is next deployed.
- Added `scripts/feedback-endpoint.test.js` (runs with `npm run test:rules`).
- Removed the placeholder `Sitemap` line from `robots.txt`; the site has no
  sitemap.

### Version 1.10 (2026-12-13)

- Added `functions/assets/[[path]].js`. Two deploys three minutes apart let
  a request for the new main script reach Pages before that script was
  served; the SPA fallback answered with `index.html`, and the zone cached
  it as the script for a year. The site hung on "Loading resources..." with a
  "disallowed MIME type" error until the URL was purged by hand. Missing
  `/assets/*` files now get an uncacheable `404`, so a deploy race costs one
  failed load instead of a stuck site.
- No forced rename of the main bundle was needed: `__BUILD_DATE__` is
  stamped into it, so every build already gets a new filename, and browsers
  that cached the bad copy recover on the next deploy.

### Version 1.9 (2026-12-13)

- Replaced the invalid `:contains("In this section:")` selectors (which
  browsers dropped, so the styling never applied) with a
  `section-mini-toc` class that `parseMarkdown()` adds. The label and the
  list after it now render as one shaded box with a blue left border, in both
  English and Spanish, and the Lightning CSS warning is gone.

### Version 1.8 (2026-12-02)

Dependency refresh after a two-month gap:

- Major upgrades: Vite 6 → 8, vite-plugin-pwa 0.21 → 2.0, marked 14 → 18,
  html-validate 10 → 11, puppeteer-core 25 → 26. Minor/patch bumps to
  DOMPurify and sharp. `npm audit` is clean in both `web-app/` and the root.
- `vite.config.js`: `build.rollupOptions` → `build.rolldownOptions`, and the
  vendor chunk is now a `codeSplitting` group instead of `manualChunks`.
- marked 18's output differs from 14's only in ways the DOM ignores (blank
  lines between blocks, `&` vs `&amp;` inside `href`, `&#xA0;` vs a literal
  no-break space). Verified by rendering all six markdown files with both
  versions and diffing after whitespace normalization.
- The `glob` override moved from `^10.4.0` to `^14.0.7` (glob ≤ 13.0.7 has
  advisories). The root package overrides `unified-args` to `^12.0.0`
  because remark-cli 12.0.1 still pins the vulnerable chain; lint output was
  checked identical before and after.
- Added `scripts/check-precache.mjs` (see Build Scripts).
- Node.js minimum is now 22.22 (or 24.8+), for html-validate 11.
- Lightning CSS (Vite 8's CSS minifier) warns that `:contains()` in the
  "In this section:" rules is not a valid pseudo-class. It never was:
  browsers have always dropped those two rules. Left as-is for now.

### Version 1.7 (2026-09-10)

Loading performance and the loading screen's language:

- The resource search index is no longer built on the critical path. It cost
  roughly as much as rendering the whole guide and kept the "Loading
  resources…" placeholder on screen about twice as long as necessary, on
  first load and on every language switch. It now builds in the background
  step after first paint, with an on-demand fallback in `performSearch()`.
- Added a11y-smoke section 19, which stubs `requestAnimationFrame` to a no-op
  and asserts search still returns results without the background step.
- The loading placeholders are now translated by an inline script in
  `index.html`, so a Spanish reader sees "Cargando recursos…" from first
  paint instead of English for the whole wait. Added a11y-smoke section 20,
  which blocks the bundle and asserts the placeholders are already in the
  right language, and that the inline strings match `strings.js`.
- `updateLoadingStates()` was showing "Loading resources…" over the About
  section; added a `loading.about` string in both languages.

### Version 1.6 (2026-09-10)

Windows High Contrast Mode follow-up ([#417](https://github.com/davgross/homeless-in-slo-resource-guide/issues/417)):

- Moved the `@media (forced-colors: active)` block to the end of `style.css`.
  It had been overridden by later `border: none` rules of equal specificity,
  so the floating buttons rendered as bare icons with no visible boundary.
- Added `.share-notification` and `.qr-code-btn` to the bordered selectors;
  the "link copied" toast previously had no boundary in forced colours.
- `.nav-btn.active` now uses the system `Highlight`/`HighlightText` pair, so
  the current section is still identifiable once forced colours remove the
  three section background colours.
- Added a11y-smoke section 16, which drives the app under emulated forced
  colours and asserts all of the above.

### Version 1.4 (2026-07-27)

Map Data Helper dev server fix:

- Added `vite-plugin-print-map-helper-url.js` to print `map-data-helper.html`'s
  URL alongside the main site URL when running `npm run dev`
- Fixes a silent failure where opening `map-data-helper.html` directly as a
  `file://` URL caused OpenStreetMap to block tile requests (no `Referer`
  header sent), leaving the map preview blank
- Updated `CONTRIBUTING.md` and added an in-page warning to steer contributors
  toward the dev server URL instead of opening the file directly

### Version 1.3 (2025-12-11)

Internationalization (i18n) support:

- Added comprehensive i18n system supporting English and Latin American Spanish
- Created strings.js with complete translations for all UI text
- Implemented automatic language detection from browser, URL params, and localStorage
- Added language switcher UI component in header
- Created i18nInit.js for dynamic HTML content localization
- Updated feedback.js to use internationalized strings
- Added language-specific meta tags and aria-labels
- Designed extensible system for adding additional languages
- Preserved accessibility features across all languages

### Version 1.4 (2026-09-07)

Accessibility remediation following the September 2026 audit
(see `../ACCESSIBILITY_AUDIT.md`):

- **Search is now keyboard-operable.** Full ARIA combobox pattern; previously
  results could only be reached with a mouse.
- **New `modal.js`**: dialog semantics, focus containment, background
  `inert`, and focus restoration for all three modals.
- **New `motion.js`**: JS scrolling now respects `prefers-reduced-motion`.
- **New `#app-toolbar`**: the six floating buttons moved from the end of the
  document to just after the header, so keyboard users reach the text-size and
  language controls in 9 tabs instead of several thousand.
- **Text scaling is multiplicative** (`--font-size-scale`, a percentage) and no
  longer overrides the reader's browser font-size setting.
- Focus indicators restored on five controls and recoloured to pass 1.4.11 on
  both the white page and the blue header.
- External link and error colours darkened to pass 4.5:1 on all three section
  backgrounds.
- Ten hardcoded English ARIA labels moved into `strings.js`.
- Map pages: text list of every location, opt-in geolocation, and translation
  via the new `public/map-i18n.js`.
- Added `forced-colors` support; fixed `prefers-contrast: high` → `more`.
- Fixed a latent service-worker bug where `navigateFallback` served the app
  shell for any map URL with a query string.
- Added `npm run test:a11y` (`scripts/a11y-smoke.mjs`), 23 headless
  behavioural assertions.

### Version 1.5 (2026-09-07)

All runtime assets moved onto our own origin (issues #419, #420):

- **Fonts are self-hosted.** OpenDyslexic came from `fonts.cdnfonts.com` and
  Montserrat from Google Fonts; neither survived going offline, and the
  service worker cached only the Google Fonts *CSS*, never the `.woff2` files
  it referenced. OpenDyslexic — an accessibility feature — therefore failed
  **silently**: the toggle reported success while the text never changed.
  Both are now in `public/fonts/`, subset to Latin + Latin-Extended
  (175 KB total), declared with `@font-face` in `style.css`, and precached.
- **Leaflet is self-hosted** in `public/vendor/leaflet/`, so the maps work
  with no network and survive CDN filtering on public Wi-Fi.
- **`woff2` added to the workbox `globPatterns`**, and the dead
  `fonts.googleapis.com` runtime cache removed. Precache grew from 32 entries
  (3.1 MB) to 48 (3.5 MB) — the cost of both features working offline.
- **The app now makes zero third-party requests.** Only OSM map tiles are
  remote, which is unavoidable. Asserted by the test suite.
- **The OpenDyslexic toggle verifies the font actually loaded**
  (`document.fonts.load` / `.check`). If it fails, the toggle reverts and the
  reader is told, via both a visible message and the live region, instead of
  being left to wonder why nothing changed.
- Map-page feedback form styles moved out of inline attributes; `public/*.html`
  added to `scripts/validate-html.js`, which previously checked only the app
  shell.
- Licence obligations changed with self-hosting: OFL and BSD-2-Clause require
  notices to travel with redistributed files, so `public/fonts/*-OFL.txt` and
  `public/vendor/leaflet/LICENSE` now ship. See `../LICENSING_AUDIT.md`.

**Operational consequences of self-hosting, handled in the same change:**

- **`public/_headers`** — Pages defaults every asset to
  `max-age=0, must-revalidate`, so a returning visitor revalidated all 46
  files before the page was usable. Content-hashed `/assets/*` are now
  immutable for a year; vendored fonts and Leaflet get 30 days (not
  `immutable`, since their filenames carry no hash); HTML, `sw.js` and the
  manifest revalidate every time so updates still land immediately.
  This was a pre-existing problem, not one self-hosting introduced.
  **Note:** `sw.js` and `registerSW.js` need *explicit* rules. On
  `*.pages.dev` the platform default is already `max-age=0`, but vivaslo.org
  is proxied through a Cloudflare zone whose Browser Cache TTL applies to any
  `.js` without its own rule — so relying on the default looked right on a
  preview deployment and produced a 4-hour service-worker cache in
  production.
- **CORS detached on `/fonts/*`.** A cross-origin `@font-face` load requires
  CORS, and Pages sends `Access-Control-Allow-Origin: *` by default, so other
  sites could have used VivaSLO as their font server. Removing the header
  stops that; same-origin use is unaffected. Leaflet cannot be protected the
  same way — `<script>` loads are not CORS-gated — but the exposure is
  negligible.
- **`vendor-manifest.json` + `npm run check:vendor`** — vendored assets are
  invisible to Dependabot. A monthly workflow checks upstream and opens a
  `maintenance` issue when something is out of date.

*Hosting cost is unaffected:* Cloudflare Pages does not bill static-asset
bandwidth or requests, and the site is 46 files against a 20,000 limit.

### Version 1.4.1 (2026-09-07)

Follow-up from browser review of the 1.4 accessibility work:

- **Performance**: `getCurrentLanguage()` now caches its result. It was
  re-reading `localStorage` on every call, and `enhanceLinks()` calls it once
  per link — ~1,700 synchronous reads per load. Render is now 13.5% faster
  than the pre-1.4 baseline.
- **Tables scroll in their own container** (`.table-scroll`), so a wide table
  no longer widens the layout viewport. That widening pushed the fixed
  toolbar buttons off-screen on phones above ~120% text and was a WCAG 1.4.10
  Reflow failure predating 1.4. Wrappers become keyboard-focusable only when
  they actually scroll, via `updateTableScrollAffordance()`.
- **Focus indicators** are no longer animated (16 `transition: all`
  declarations replaced with explicit property lists) and a higher-specificity
  `#app-toolbar button:focus-visible` rule beats the per-button `#id` rules.
- **Skip link** uses a transform rather than a fixed negative offset, so it
  cannot leave a sliver visible when the text is larger than assumed.
- **Search label** is visually hidden with a magnifier icon as the visual cue.
- **Map data is generated in both languages** by `extract-map-data.js`
  (`*-data.js` and `*-data-es.js`), and library/pantry labels now include the
  city. Map pages pick the dataset matching the reader's language.
- Toolbar popups are mutually exclusive and repositioned at both breakpoints.
- **Header nav wrapping is confined to narrow screens.** `.app-nav` wraps
  mobile-first (so large text cannot force the page wider) but is
  `flex-wrap: nowrap` from 768px up. Without that restriction the wrapping
  flex container resolved to a two-button width at >=1024px and split the nav
  across two rows on desktop.
- **The document language is set during head parsing** by a small inline
  script in `index.html`, rather than waiting for the deferred module bundle.
  It mirrors `getCurrentLanguage()` in `strings.js`, which remains the
  authority. This keeps the document from ever declaring a language that
  contradicts its own content.
- **Loading placeholders are translated by a second inline script**, placed
  immediately after `</main>` in `index.html`. `strings.js` has these
  translated and `updateLoadingStates()` applies them, but the module bundle
  is deferred: measured at 4x CPU throttle, the nav labels do not turn
  Spanish until ~1260ms, while first paint is at ~284ms. A Spanish reader was
  therefore looking at "Loading resources…" for the whole wait, on the one
  screen with nothing else to read. The inline script lands at ~123ms, before
  first paint. It duplicates three short strings; `strings.js` remains the
  authority and `npm run test:a11y` section 20 fails if the two copies drift.
- **`npm run test:a11y`** (`scripts/a11y-smoke.mjs`) — 44 headless
  behavioural assertions. Requires Chrome and a running preview server; see
  `README.md`. Runs in CI via `.github/workflows/accessibility.yml`, which
  builds, serves and tests on every PR touching `web-app/` or guide content.
  It is a separate workflow from `pr-checks.yml` because that one triggers
  only on markdown paths and would never fire on a code-only change.

### Version 1.2 (2025-12-05)

Performance optimizations for faster initial load:

- Added code splitting: Vendor libraries separated for better caching
- Implemented progressive content loading: Resources load first, Directory/About load in background
- Deferred non-critical JavaScript initialization
- Added lazy loading for OpenDyslexic font
- Created custom Vite plugin for markdown minification
- Added DNS prefetch hints for external fonts
- Reduced bundle size by ~15% (110-124KB)
- Reduced total dist size by ~57% (from 5.6MB to 2.4MB)

### Version 1.1 (2025-12-01)

Initial architecture documentation
