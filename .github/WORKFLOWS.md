# Workflows and Checks

This directory contains GitHub Actions workflows and optional Git hooks for the Resource Guide project.

## Workflows

### pr-checks.yml

Automated checks that run on all pull requests to the `main` branch. A failed check shows a red X on the pull request. It does not
prevent merging unless the check is marked as required in the repo's `main` ruleset.

#### What it checks:

1. **Translation Sync** (Warning only)
   - Runs `scripts/check-translation-sync.js`
   - Compares the English and Spanish pages section by section (matched by
     heading anchor, or by position in About) and warns when a section changed in only one language
   - Ignores HTML comments and spacing
   - Does NOT fail, because some corrections apply to only one language

2. **Broken Internal Links** (Warning only)
   - Detects removed or renamed `<a id="...">` anchors
   - Warns that saved/shared links may break
   - Suggests keeping old anchors or documenting changes
   - Does NOT block the merge

3. **Content Rules** (Fails on error)
   - Runs `node validate-markdown.js --rules-only`. The rules are in
     `scripts/content-rules.js` and their tests in `scripts/content-rules.test.js`
   - Phone, text, and email links are well formed, and the number or address
     shown is the one the link uses
   - Phone numbers and email addresses are always linked
   - Web links use https
   - `<a>` tags are closed, anchors are unique, and internal links work
   - Map links have coordinates and a label (places far from SLO County only warn)
   - Day ranges use en-dashes
   - Each section has the same phone numbers, email addresses, and map
     coordinates in English and Spanish, and both pages have the same anchors
   - Exceptions go in `scripts/content-allowlist.json`, each with a reason

4. **Markdown Lint** (Fails on error)
   - Runs `npm run lint:sources` using remark, on the English and Spanish
     content files (About, Directory, Resource guide, and their `_es.md` versions)
   - Checks markdown formatting and style using the rules in `remark-style-guide.js`
   - Also runs markdownlint (`npm run lint:markdownlint`)
   - English files get all rules; Spanish (`*_es.md`) files get only the
     typographic rules marked `allLanguages: true` (straight quotes, `--`,
     `...`, hyphens in number ranges, etc.) plus image alt-text checks
   - Spanish files also get Spanish-only rules (`spanishProblems` in
     `remark-style-guide.js`): English day abbreviations in schedules (Sa,
     F, …), English day and month names, capitalized Spanish day/month
     names mid-sentence, "email"/"e-mail", untranslated labels ("Note:",
     "Phone:", …), questions missing the opening "¿", *vosotros* and *vos*
     forms, "a por", vocabulary mainly used in Spain ("ordenador", "coche",
     "coger", …), and the Oxford comma ("A, B, y C"). These rules skip
     matches that look like part of an English proper name.
   - Fails the check if errors are found

5. **Spell Check** (Fails on error)
   - Installs aspell with English and Spanish dictionaries, then runs
     `node spell-check.cjs --require-spanish` on the English and Spanish
     content files (see `SPELL-CHECK-README.md`)
   - Checks for spelling errors
   - Fails the check if errors are found

6. **Style and Documentation Suggestions** (Warning only)
   - `scripts/check-style.js` looks only at lines the pull request adds or
     edits. It suggests one sentence per line, `Source:` comments for new
     facts, alphabetical order in the Directory, links to the Directory
     instead of repeated phone numbers, "northern SLO County" instead of
     "North County", and no unneeded state and zip code
   - `scripts/check-docs-sync.js` gives a reminder when web app code changes but
     `web-app/ARCHITECTURE.md` does not

#### How to interpret results:

- ✅ **Green checkmarks**: All good
- ⚠️ **Warnings**: Review but won't block merge
- ❌ **Red X**: Failures that should be fixed before merging

A check that only warns still gets a green checkmark. To make its warnings
visible, a second workflow (`pr-warning-comment.yml`, below) lists them in one comment on the pull
request (`scripts/pr-warning-comment.js`). Later pushes update that comment, and
it says so when no warnings are left. A pull request that never had warnings gets
no comment.

You can see detailed results in:
- The "Checks" tab on your pull request
- The "Summary" section of each workflow run

#### Configuring the workflow:

The workflow runs on every pull request, so that its checks can safely be made required.

To adjust translation pairs, edit `PAIRS` in `scripts/content-rules.js`.

### pr-warning-comment.yml

Runs after `pr-checks.yml` finishes, and posts its warnings as a comment on the pull request.
It is separate because GitHub gives `pr-checks.yml` a read-only token when a pull
request comes from a fork or Dependabot. `pr-checks.yml` saves the warnings in an artifact
named `pr-warnings`, and this workflow downloads them.

- It always uses the version of the workflow and script on `main`, so a change to
  either one has no effect until it is merged.
- It does not show in the pull request's list of checks. Look for it in the Actions tab.
- **Security:** it can write to pull requests, so it must never check out or run code from
  a pull request, and it must treat the saved warnings as untrusted.

### accessibility.yml

Runs on pull requests that change `web-app/`, the guide content (About, Directory, Resource guide,
and their `_es.md` versions), or the workflow itself. You can also run it from the Actions tab.

It builds the app and runs `npm run test:a11y`, which tests keyboard use, focus, dialogs, and
page layout in headless Chrome. It fails if any test fails. A content change alone can cause
this, for example if a long heading or a wide table makes the page scroll sideways.

See [Accessibility Tests](../web-app/README.md#accessibility-tests) for how to run it locally,
and [Accessibility Status](../ACCESSIBILITY_AUDIT.md) for what it does not cover.

### check-links.yml

Every Monday, checks the web links in the markdown files (you can also run it from the Actions
tab). If any are broken, it opens or updates the "🔗 Broken Links Report" issue. It closes
that issue when all links work again.

See [`scripts/README.md`](../scripts/README.md) for how the link checker works.

### check-vendor-updates.yml

On the first of each month, checks whether the fonts and the Leaflet map library have newer
versions (you can also run it from the Actions tab). They are copied into `web-app/public/`, so
Dependabot does not see them. If something is out of date, it opens the "Vendored assets have
upstream updates" issue, or comments on it if it is already open.

See [Checking Vendored Assets](../web-app/README.md#checking-vendored-assets) for how to update them.

### monthly-upkeep.yml

On the first of each month, opens or updates the "Monthly Upkeep Report" issue
(you can also run it from the Actions tab). `scripts/upkeep-report.js` lists:

- On-hold issues whose `[YYYY-MM-DD]` title date has passed, or comes within 31 days
- Source comments dated more than 12 months ago. To accept one, add
  `{ "file": "…", "contains": "part of the comment", "reason": "…" }` to
  `oldSources` in `scripts/content-allowlist.json`
- Directory entries with no source comment. If an entry is divided into subentries
  (`###` headings), each subentry is checked separately
- Source pages that changedetection does not watch (Facebook and Instagram are left out)
- One-way Directory cross-references. To accept one, add
  `{ "from": "ID", "to": "ID", "reason": "…" }` to `oneWayReferences` in
  `scripts/content-allowlist.json`

## Claude Code Hook

`.claude/settings.json` runs `scripts/claude-hook.js` after Claude Code edits a
content file. It reports broken content rules and style suggestions to Claude
right away. It does not block anything.

## Optional Local Pre-Commit Hook

For catching issues before you even push, you can install a local pre-commit hook:

```bash
# From the repo root:
cp .github/pre-commit-hook .git/hooks/pre-commit
chmod +x .git/hooks/pre-commit
```

This hook will:
- Check translation sync, section by section
- Run the content rules and markdownlint on the staged content
- Run remark lint on whichever public-facing content files are staged
  (About, Directory, Resource guide, and their `_es.md` versions), checking
  the staged version of each file
- Run spell check on the same staged files (Spanish files are skipped with a
  warning unless the Spanish dictionary is installed:
  `sudo apt-get install aspell-es`)
- Prompt you to continue or abort if issues are found

To skip the hook for a specific commit:
```bash
git commit --no-verify -m "your message"
```

## Testing Locally

You can run the same checks locally before pushing:

```bash
# Content rules, markdownlint, and spell check together
npm run check:content

# Style and documentation suggestions, compared with origin/main
npm run check:style
npm run check:docs

# Translation sync, compared with origin/main
npm run check:sync

# Markdown lint
npm run lint:sources

# Spell check only
node spell-check.cjs

# Check for anchor changes (manual)
git diff main...HEAD | grep '<a id='
```

## Disabling Checks

If you need to temporarily disable a check:

1. **For a specific PR**: Add `[skip ci]` to your commit message
2. **Permanently**: Comment out or delete the relevant job in `pr-checks.yml`
3. **For local hook**: Use `git commit --no-verify`

## Troubleshooting

**"npm ci" fails**: Make sure `package.json` and `package-lock.json` are committed

**Spell check fails unexpectedly**: Check that your custom dictionary is up to date

**Anchor check gives false positives**: The check is case-sensitive and whitespace-sensitive. Ensure exact matches.

**A difference between English and Spanish is intentional**: Add it under `parity` in `scripts/content-allowlist.json`, with the reason.
