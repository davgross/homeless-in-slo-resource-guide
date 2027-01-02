# VivaSLO Scripts

Maintenance and validation scripts for the VivaSLO Resource Guide.

## Content Rules

- `content-rules.js`: the rules, as functions. Run them with `node validate-markdown.js` from the repo root.
- `content-allowlist.json`: exceptions to the rules, each with a reason.
- `check-translation-sync.js`: warns about sections that changed in only one language.
- `check-style.js`: style suggestions for changed lines.
- `check-docs-sync.js`: reminds you to update `ARCHITECTURE.md`.
- `pr-warning-comment.js`: posts the warnings from the pull request checks as a comment.
- `upkeep-report.js`: the monthly report of content to review.
- `claude-hook.js`: runs the checks after Claude Code edits a content file.
- `git-content.js`: loads the content files before and after a change.
- `content-rules.test.js`, `style-and-upkeep.test.js`, `pr-warning-comment.test.js`, `feedback-endpoint.test.js`: tests (`npm run test:rules`).

See `.github/WORKFLOWS.md` for what is checked and when.

## Link Checking

### extract-urls.js

Extracts all external URLs from markdown files for link checking.

**Usage:**
```bash
node scripts/extract-urls.js [output-file]
```

**Default output:** `scripts/urls.json`

**What it extracts:**
- URLs from markdown links `[text](url)` (user-facing clickable links only)
- All http/https URLs from: Directory.md, Resource guide.md, About.md (and Spanish versions)

**What it excludes:**
- `<!-- Source: ... -->` comment URLs (not user-facing, checked separately)
- `tel:`, `sms:`, `mailto:` links
- Internal anchors (`#section`)
- Relative paths (`?section=directory`)
- Map coordinate links

**Output format:**
```json
{
  "metadata": {
    "extractedAt": "2025-12-22T21:53:58.901Z",
    "totalUrls": 1312,
    "files": ["Directory.md", "Resource guide.md", ...]
  },
  "urls": [
    {
      "url": "https://example.com",
      "occurrences": [
        {
          "source": "Directory.md",
          "type": "markdown-link",
          "line": 123,
          "context": "Example text with [link](url)"
        }
      ]
    }
  ]
}
```

### check-links.js

Checks URLs for broken links (404s, timeouts, DNS failures, etc.).

**Usage:**
```bash
node scripts/check-links.js [urls-file] [--output=json|markdown|github]
```

**Default input:** `scripts/urls.json`
**Default output format:** `github` (markdown formatted for GitHub issues)

**Options:**
- `--output=json`: Machine-readable JSON output
- `--output=markdown`: Human-readable markdown
- `--output=github`: Markdown formatted for GitHub issues (default)

**Example:**
```bash
# Extract URLs and check them
node scripts/extract-urls.js
node scripts/check-links.js

# Check specific file
node scripts/check-links.js my-urls.json --output=json > results.json
```

**How it works:**
- Uses GET requests with browser-like User-Agent to avoid bot detection
- Checks 5 URLs concurrently (respectful rate limiting)
- Retries failures up to 3 times with 3-second delays
- 20-second timeout per request
- Ignores SSL certificate errors (expired certs)
- Categorizes results into:
  - **Errors:** Genuine issues (404 Not Found, DNS failures)
  - **Warnings:** Likely false positives (bot detection, VPN blocking, temporary server errors)
  - **OK:** Working links

**Philosophy:**
This checker is intentionally **lenient** to minimize false positives. Many sites block automated requests but work fine in browsers. Only genuine failures (404s, non-existent domains) are flagged as errors.

**Known issues handled:**
- Facebook/social media bot detection → marked as OK
- 403/405/409 errors → warnings (often work in browser)
- 500/503 server errors → warnings (temporary issues)
- VPN blocking → warnings
- Expired SSL certificates → ignored

**Exit codes:**
- `0`: No genuine errors found (warnings OK)
- `1`: Genuine errors found (404s, DNS failures)

## GitHub Action

The link checker runs automatically via GitHub Actions.

**Schedule:** Every Monday at 9:00 AM UTC (1:00 AM PST)

**Manual trigger:**
```bash
# Go to Actions tab in GitHub, select "Check Links", click "Run workflow"
```

**What it does:**
1. Extracts URLs from all markdown files
2. Checks each URL
3. If broken links found:
   - Creates/updates a GitHub issue with the report
   - Labels: `broken-links`, `automated`, `maintenance`
4. If all links working and issue exists:
   - Adds comment and closes the issue

**Workflow file:** `.github/workflows/check-links.yml`

## RSS Feed Aggregation

### aggregate-feeds.js

Aggregates and filters RSS feeds from local news sources for relevant updates about agencies and services in the resource guide.

**Usage:**
```bash
node scripts/aggregate-feeds.js [config-file] [output-file]
```

**Default config:** `scripts/feeds-config.json`
**Default output:** `~/vivaslo-feed.xml`

**How it works:**
1. Fetches RSS feeds from configured sources (local news, city government, etc.)
2. Auto-extracts agency names from Directory.md as keywords
3. Filters feed items that mention those agencies/keywords
4. Combines into a single RSS 2.0 feed
5. Writes to a local file that Thunderbird can subscribe to

**Example:**
```bash
# Run once to generate feed
node scripts/aggregate-feeds.js

# Subscribe in Thunderbird to: file:///home/dgross/vivaslo-feed.xml

# Set up cron for automatic updates (twice daily)
crontab -e
# Add: 0 8,20 * * * cd /home/dgross/ResourceGuide && /usr/bin/node scripts/aggregate-feeds.js
```

**Features:**
- Monitors 10+ local RSS feeds
- Auto-extracts 800+ agency names as keywords
- Typical output: ~90 filtered items from ~200 total
- Completely local - no cloud services

**See:** `scripts/RSS_SETUP.md` for detailed setup instructions

## Other Scripts

### extract-map-data.js

Extracts map coordinates from markdown files for the interactive maps (Little Free Libraries, Little Free Pantries, Naloxone locations).

### validate-html.js

Validates generated HTML during the build process.

## Development

All scripts use ES modules (`import`/`export`) and require Node.js 18+.

To add the scripts directory to your PATH temporarily:
```bash
export PATH="$PATH:$(pwd)/scripts"
```

## Maintenance

When adding new markdown files that contain URLs:
1. Add the filename to `FILES_TO_PROCESS` in `extract-urls.js`
2. The next scheduled run will automatically include them
