# LinkedIn Profile to Markdown

A Chrome extension (Manifest V3, React + TypeScript) with one feature: scrape the
LinkedIn profile you are looking at and save it as a folder of Markdown files.

```
Downloads/linkedin-profiles/<handle>/
├── README.md          index of the export
├── profile.md         header + about (with YAML front matter)
├── experience.md      roles, employers, dates, descriptions
├── education.md
├── skills.md
└── …                  one file per section the profile actually has
```

## Build

```bash
npm install
npm run build      # icons → dist/, popup → dist/, content script → dist/content.js
```

## Load it in Chrome

1. Open `chrome://extensions` and turn on **Developer mode**.
2. **Load unpacked** → select the `dist` folder.
3. Open a `linkedin.com/in/…` profile, click the extension icon, then **Scrape profile**.

The popup lists the files it produced with an expandable preview. **Save** writes
them to your downloads folder; **Copy all** puts the whole export on the clipboard
as one Markdown document.

Re-scraping the same profile overwrites the previous export rather than creating
`profile (1).md`, so the folder can be kept under version control.

## How the scraping works

`src/content/scrape.ts` avoids LinkedIn's generated class names. Because the
markup differs between someone else's profile, your own, and whichever A/B test
you are in, every lookup has a fallback:

- **Cards** are found by their anchor id (`<div id="experience">`, used by
  LinkedIn's own in-page navigation, with framework ids like `ember42` filtered
  out) and, failing that, by matching each card's visible `<h2>` against the known
  section names. So a profile with no anchor ids still exports.
- **The header** (top card) yields the name, pronouns, headline, location,
  connection and follower counts, profile photo URL, the current company and
  school from the right-hand panel, and any "Open to work"/"Hiring" badge —
  including the one that only exists as a `#OPEN_TO_WORK` suffix on the photo's
  alt text. The headline and location are read from LinkedIn's classes when
  those are present, and otherwise by position among the visible strings of the
  card, so a build with fully generated class names still exports.
- **The about card** yields the about text plus the "Top skills" row underneath
  it. Both go into `profile.md`; there is no separate `about.md`. The text block
  is found by its `inline-show-more-text` class where LinkedIn still sets it,
  and otherwise by climbing out of the "…more" button to the element that holds
  the text — on current builds only the button keeps that class, and matching it
  exported a literal "…more" in place of the about section. Blank lines are kept
  so multi-paragraph text stays multi-paragraph in Markdown.
- **The name** comes from `<h1>`, then from the tab title.
- **The root** is `<main>` if present, otherwise the whole document.
- Every visible string is rendered twice — once in `<span aria-hidden="true">` and
  once in a screen-reader-only span. The scraper reads the visible copy, which is
  why no text comes out doubled.

If a scrape still comes back empty, the popup shows a **Copy diagnostics** button:
a JSON snapshot of what was on the page (headings, anchor ids, element counts),
which is what a fixture for the failing layout gets built from.

Before reading the DOM it scrolls the page (LinkedIn lazy-loads cards) and clicks
every "…see more" button so descriptions are captured in full. That takes a few
seconds on a long profile.

Sections it does not recognise are still exported as long as the card has a
heading, so new LinkedIn sections do not need a code change.

## Tests

```bash
npm test        # jsdom + a fixture of LinkedIn's markup
npm run typecheck
```

`tests/fixture.mjs` mirrors LinkedIn's structure — duplicated spans, grouped roles
nested in a sub-component list, `.inline-show-more-text` descriptions — so the
parsing rules are checked end to end, through to the generated Markdown. When
LinkedIn changes its markup, update the fixture first and the failures will point
at what needs fixing.

## Limits

- Only the sections rendered on the profile page are captured. LinkedIn caps some
  cards (for example experience) at a few entries behind a "Show all" link to a
  `/details/…` page; open that page if you need the rest.
- Everything runs in your own logged-in tab against the rendered page. There is no
  server, no API key, and nothing leaves the browser except the files you save.
- Scraping LinkedIn is against their User Agreement. This is fine for exporting a
  profile you are entitled to read (your own, or a candidate's, for your own
  notes); bulk collection can get the account restricted.
