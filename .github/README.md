# GitHub Configuration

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

#### How to interpret results:

- ✅ **Green checkmarks**: All good
- ⚠️ **Warnings**: Review but won't block merge
- ❌ **Red X**: Failures that should be fixed before merging

You can see detailed results in:
- The "Checks" tab on your pull request
- The "Summary" section of each workflow run

#### Configuring the workflow:

The workflow runs on every pull request, so that its checks can safely be made required.

To adjust translation pairs, edit `PAIRS` in `scripts/content-rules.js`.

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
