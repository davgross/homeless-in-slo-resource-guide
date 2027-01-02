# Accessibility Status

What we know about how accessible the VivaSLO web app is, what has been tested, what has not, and what to be careful with when changing it.

**Last reviewed:** January 2, 2027

**Target:** WCAG 2.2 Level AA, with extra weight on the needs of the guide's readers.
Many of them have cognitive disabilities, low vision, or limited literacy, read Spanish as a first language, or use inexpensive Android phones.

## Summary

- There are no known, unfixed Level A or AA failures.
  The September 2026 audit found seven, and all were fixed.
- That is not a claim of full compliance.
  **No daily screen reader user has tested the app**, and it has not been checked on real Windows High Contrast Mode.
- `npm run test:a11y` checks the most breakable behavior in a real browser.
  It runs on every pull request that changes `web-app/` or the guide content.

## Open work

| What | State | Issue |
|---|---|---|
| Testing by a daily screen reader user | Needed most. Tests on simulated phones are done (see below), but they do not show whether a person can find their way around by sound. | [#418](https://github.com/davgross/homeless-in-slo-resource-guide/issues/418) |
| Windows High Contrast Mode | Works in Chrome's `forced-colors` emulation. Nobody has checked it on a Windows computer, where the system replaces the colors. | [#417](https://github.com/davgross/homeless-in-slo-resource-guide/issues/417) |
| Dark mode | Not built. It is a comfort feature and not a WCAG failure. It needs a second color palette, with every contrast pair checked again. | [#416](https://github.com/davgross/homeless-in-slo-resource-guide/issues/416) |

Also not done, with no issue filed:

- Testing with NVDA, or any other desktop screen reader
- Testing on a low-end Android phone
- An automated rules scan, such as axe-core

## What has been tested

### Automated tests

`web-app/scripts/a11y-smoke.mjs` drives the built app in headless Chrome.
See [Accessibility Tests](web-app/README.md#accessibility-tests) in the web app README for how to run it.

| Area | What the tests check |
|---|---|
| Search | Works by keyboard alone. Opening a result moves focus to that section. |
| Dialogs | The directory entry dialog has a name, keeps focus inside, makes the page behind it inert, and returns focus when it closes. |
| Feedback form | Shows its own error messages, and can be used again after a message is sent. |
| Focus indicators | Visible on the controls at the top of the page and in the directory entry dialog. |
| Text size and reflow | No sideways scrolling at 320, 375, and 412 pixels wide, at five text sizes from 100% to 150%. |
| High contrast | Controls keep a border in emulated forced colors, and the active section button stands out. |
| Links | Reading links stay in the same tab. Map links say that they open a new one. |
| Spanish | Loading messages are in the reader's language from the start. |
| Offline | Fonts, Leaflet, and the text list on the naloxone map page work with other sites blocked. |

The tests have limits:

- They cannot tell what a screen reader says out loud.
- The only contrast they measure is the skip link's.
  Check any other color change by hand.
- Of the three map pages, they open only the naloxone one.

### Screen readers on simulated phones

In January 2027, a volunteer ran the guide through TalkBack (Android) and VoiceOver (iPhone) on simulated phones, with a script doing the swiping.
The naloxone list, text size control, Spanish version, and 911 link worked well.

The problems were in search results, the Index button, the empty feedback form, and opening and closing directory entries.
They were fixed in [#584](https://github.com/davgross/homeless-in-slo-resource-guide/pull/584), [#585](https://github.com/davgross/homeless-in-slo-resource-guide/pull/585), and [#587](https://github.com/davgross/homeless-in-slo-resource-guide/pull/587), and the volunteer checked the fixes the same way.

One limit remains: when the feedback form is sent empty, VoiceOver reads only the message error, not the one about the feedback type.
Both errors are visible on the screen.

## Rules to keep when changing the app

Each of these is easy to undo by accident.

### Focus and dialogs

- Open and close every dialog in the app through `openModal()` and `closeModal()` in `modal.js`.
  They handle the focus, the Tab key, and the page behind.
- When a link opens a dialog, pass the link as `trigger`.
  Safari does not focus a link that is tapped, so focus would otherwise be lost when the dialog closes.
- If something scrolls the page to a new place, move focus there too.
  In `main.js`, `jumpToAnchor()` does both.
- Never use `outline: none` without a replacement.
  The focus ring has a white part and a dark part, so that it shows on both the white page and the blue header.
- Do not animate the focus ring.
  Avoid `transition: all`, because it includes the ring.

### Color and text

- Check text colors against all three section backgrounds, not only white: `#ffffff` (Resources), `#fffbeb` (Directory), and `#f0f9ff` (About).
  Links have little room to spare. On the About background, `--link-color` measures 4.65:1 and `--external-link-color` measures 4.96:1, and the minimum is 4.5:1.
- Keep the `forced-colors` block last in `style.css`.
  Anywhere else, later rules cancel its borders.
- Size text in `rem`, `em`, or percentages.
  The text size control multiplies the reader's own browser setting and must not replace it.

### Screen readers and language

- Put every label in `strings.js`, in English and Spanish.
  An `aria-label` replaces the visible text, so an English label on a Spanish page is what the reader hears.
- Keep `role="none"` on the `<mark>` in search results.
  Without it, TalkBack skips the results.
- Keep the text list under each map.
  For screen reader users it is the map.

### Comfort and trust

- Open reading links in the same tab, so that the Back button works.
  Map links are the exception.
- Use `scrollBehavior()` from `motion.js` for scrolling in scripts.
  It respects the reader's reduced motion setting.
- Ask for the reader's location only after they press a button, never when a page loads.

## Choices that may look like mistakes

- The search field's label is hidden from view.
  The placeholder and the magnifier icon show what the field is for, and screen readers still read the label.
- The logo can be reached with the Tab key even though it does the same thing as the Resources button.
  It is a working link to the start page.
- `.htmlvalidate.json` turns off the `prefer-native-element` rule for `listbox`.
  The rule asks for a `<select>`, which does not suit a search box with suggestions.
- The app shows no content without JavaScript.
  This is a known limit, not a WCAG failure.

## History

- **October and December 2025:** Two early audits.
  The December one called the app fully compliant, which was wrong: it checked that ARIA attributes were present, not that the controls worked.
- **September 2026:** A full audit found seven Level A or AA failures and 17 lesser problems.
  All were fixed except dark mode, mostly in [#415](https://github.com/davgross/homeless-in-slo-resource-guide/pull/415).
- **January 2027:** Screen reader tests on simulated phones, and the fixes listed above.

The [full September 2026 report](https://github.com/davgross/homeless-in-slo-resource-guide/blob/7e594f35b5fd86945aca839c8a81c3ad6016c6d2/ACCESSIBILITY_AUDIT.md) has the numbered findings that older issues refer to.
