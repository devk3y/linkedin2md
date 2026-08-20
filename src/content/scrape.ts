import type { ProfileData, ProfileEntry, ProfileSection } from '../lib/types';

/**
 * LinkedIn's markup is machine-generated and varies between the view of someone
 * else's profile, the view of your own, and whichever A/B test you are in, so
 * every lookup here has a fallback:
 *
 *  - Cards are found by their anchor id (<div id="experience">, used by
 *    LinkedIn's own in-page navigation) and, failing that, by matching the
 *    card's visible <h2> against the known section names.
 *  - The name comes from <h1>, then from the document title.
 *  - The page root is <main> if present, otherwise the whole document.
 *
 * Text is read from the <span aria-hidden="true"> copy of each string, because
 * LinkedIn renders every label twice — once visible, once for screen readers.
 *
 * Anything we cannot find is reported as a warning rather than throwing, so a
 * partial scrape still produces useful files.
 */

const SECTION_TITLES: Record<string, string> = {
  about: 'About',
  experience: 'Experience',
  education: 'Education',
  skills: 'Skills',
  licenses_and_certifications: 'Licenses & certifications',
  projects: 'Projects',
  volunteering_experience: 'Volunteering',
  honors_and_awards: 'Honors & awards',
  publications: 'Publications',
  courses: 'Courses',
  languages: 'Languages',
  organizations: 'Organizations',
  patents: 'Patents',
  test_scores: 'Test scores',
  recommendations: 'Recommendations',
  interests: 'Interests',
  causes: 'Causes',
};

/** Heading text -> anchor id, for profiles rendered without anchor divs. */
const TITLE_ALIASES: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(SECTION_TITLES).map(([id, title]) => [title.toLowerCase(), id]),
  ),
  'licenses and certifications': 'licenses_and_certifications',
  certifications: 'licenses_and_certifications',
  'volunteer experience': 'volunteering_experience',
  volunteering: 'volunteering_experience',
  'honors and awards': 'honors_and_awards',
  'honors & awards': 'honors_and_awards',
  'test scores': 'test_scores',
};

/** Containers LinkedIn has used for a profile card. */
const CARD_SELECTOR = 'section, .artdeco-card, .pv-profile-card, [data-view-name$="-card"]';

/** Sections that are noise in a Markdown export. */
const SKIP_SECTIONS = new Set([
  'about',
  'interests',
  'promoted',
  'people_also_viewed',
  'similar_profiles',
]);

const NOISE = [
  /^(company|school|organization|group)?\s*logo$/i,
  // The expand control renders as "…" + "more" in two elements, so each half
  // has to be recognised on its own as well as together.
  /^(…|\.{3})?\s*(see\s*)?(more|less)$/i,
  /^show (all|more)\b/i,
  /^[…·•\-–—\s]*$/,
];

/**
 * The expandable text block: about text, a role description, a recommendation.
 *
 * LinkedIn used to put `inline-show-more-text` on the container, but on current
 * builds the container's class is generated and only the "…more" button keeps
 * the name — hence the `:not` clauses, without which the button itself matches
 * and the export contains "…\nmore" instead of the text.
 */
const SHOW_MORE_TEXT =
  '[class*="inline-show-more-text"]:not(button):not([class*="__button"]):not([role="button"])';

const SHOW_MORE_BUTTON =
  'button[class*="inline-show-more-text__button"], button[aria-label*="see more" i], [role="button"][aria-label*="see more" i]';

/** "Jan 1840 - Present · 8 yrs", "Issued Mar 2021", "1830 - 1834". */
const DATE_LINE =
  /\b(19|20)\d{2}\b|\bpresent\b|\b\d+\s*(yrs?|mos?)\b|\bissued\b|\bexpire[sd]?\b/i;

/** "(she/her)", "he/him", "They/Them" — shown next to the name when set. */
const PRONOUNS = /^\(?\s*([a-z]{2,6}(?:\s*\/\s*[a-z]{2,6}){1,2})\s*\)?$/i;

/** Badges LinkedIn puts in the top card above the headline. */
const OPEN_TO = /^(open to work|open to|hiring|providing services)\b/i;

/** The photo frame carries the badge as a suffix on its alt text. */
const PHOTO_FRAME = /#(open_?to_?work|hiring)/i;

/** The "Top skills" row inside the about card, with or without its values. */
const TOP_SKILLS = /^top skills\b[:\s]*(.*)$/i;

/** Controls that follow a badge or a fact, never part of it. */
const CONTROL = /^(show|see|view|add|edit|more|message|connect|follow)\b/i;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const clean = (s: string | null | undefined) =>
  (s ?? '').replace(/[\s ]+/g, ' ').trim();

const isNoise = (s: string) => !s || NOISE.some((re) => re.test(s));

function dedupeAdjacent(lines: string[]): string[] {
  return lines.filter((line, i) => line !== lines[i - 1]);
}

/**
 * Text of the visible (aria-hidden) leaves under `root`, in document order.
 * Falls back to innerText if LinkedIn ever drops the aria-hidden duplication.
 */
function visibleLines(root: Element): string[] {
  const out: string[] = [];
  root.querySelectorAll('[aria-hidden="true"]').forEach((node) => {
    if (node.querySelector('[aria-hidden="true"]')) return; // keep only leaves
    const text = clean(node.textContent);
    if (!isNoise(text)) out.push(text);
  });

  if (out.length) return dedupeAdjacent(out);

  const raw = (root as HTMLElement).innerText ?? root.textContent ?? '';
  return dedupeAdjacent(
    raw
      .split('\n')
      .map(clean)
      .filter((l) => !isNoise(l)),
  );
}

/** Elements holding the screen-reader copy of a string rather than the visible one. */
const SR_ONLY = 'script, style, .visually-hidden, [class*="visually-hidden"], .a11y-text';

/**
 * Every visible string under `root`, in document order.
 *
 * Unlike visibleLines this does not require the aria-hidden duplication: the
 * top card renders the name, headline and location as plain leaf elements, so
 * they only show up here.
 */
function headerLines(root: Element): string[] {
  const out: string[] = [];
  root.querySelectorAll('*').forEach((el) => {
    if (el.children.length) return; // leaves only, so nothing is counted twice
    if (el.closest(SR_ONLY)) return;
    // A white-space:pre leaf can hold a whole multi-line block of text.
    (el.textContent ?? '').split('\n').forEach((line) => {
      const text = clean(line);
      if (!isNoise(text)) out.push(text);
    });
  });
  return dedupeAdjacent(out);
}

/** Line breaks in a description are <br> tags, which textContent drops. */
function textWithBreaks(el: Element): string {
  const copy = el.ownerDocument.createElement('div');
  copy.innerHTML = el.innerHTML.replace(/<br\s*\/?>/gi, '\n');
  // The "…more" control sits inside the text span; its label is not the text.
  copy.querySelectorAll('button, [role="button"]').forEach((control) => control.remove());
  return copy.textContent ?? '';
}

/**
 * Multi-line text of a description block. Blank lines survive as empty strings,
 * so a multi-paragraph about section still renders as paragraphs in Markdown.
 */
function blockLines(el: Element): string[] {
  const visible = el.querySelector('[aria-hidden="true"]') ?? el;
  // innerText is the better reader, but it would swallow the "…more" label into
  // the text, so fall back to the clone whenever the block carries its control.
  const rendered = visible.querySelector('button, [role="button"]')
    ? undefined
    : (visible as HTMLElement).innerText;
  const raw = typeof rendered === 'string' ? rendered : textWithBreaks(visible);

  const lines = dedupeAdjacent(
    raw
      .split('\n')
      .map((l) => l.replace(/ /g, ' ').trimEnd())
      .map((l) => l.trim())
      // Keep the position of a dropped line so paragraphs stay separated.
      .map((l) => (isNoise(l) ? '' : l)),
  );

  while (lines.length && lines[0] === '') lines.shift();
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * The container a "…more" button expands: the nearest ancestor holding
 * meaningfully more text than the button's own label.
 */
function textContainerFor(button: Element, limit: Element): Element | null {
  const labelLength = clean(button.textContent).length;
  for (let node = button.parentElement; node && node !== limit; node = node.parentElement) {
    if (clean(node.textContent).length > labelLength + 20) return node;
  }
  return null;
}

/** Expandable text blocks under `scope`, by class or via their "…more" button. */
function showMoreBlocks(scope: Element): Element[] {
  const blocks = Array.from(scope.querySelectorAll(SHOW_MORE_TEXT));

  for (const button of Array.from(scope.querySelectorAll(SHOW_MORE_BUTTON))) {
    if (blocks.some((block) => block.contains(button))) continue;
    const container = textContainerFor(button, scope);
    if (container && !blocks.some((block) => container.contains(block))) blocks.push(container);
  }

  return blocks;
}

function directChildLis(list: Element): Element[] {
  return Array.from(list.children).filter((c) => c.tagName === 'LI');
}

/** First descendant <ul> that actually holds list items. */
function nestedList(li: Element): Element | null {
  for (const ul of Array.from(li.querySelectorAll('ul'))) {
    if (directChildLis(ul).length) return ul;
  }
  return null;
}

function absoluteUrl(href: string | null): string | undefined {
  if (!href || href.startsWith('#') || href.startsWith('javascript:')) return undefined;
  try {
    const url = new URL(href, location.origin);
    url.hash = '';
    // Tracking params make the files noisy and are useless offline.
    ['trk', 'trackingId', 'miniProfileUrn', 'lipi', 'licu'].forEach((p) =>
      url.searchParams.delete(p),
    );
    return url.toString();
  } catch {
    return undefined;
  }
}

function pickLink(scope: Element): string | undefined {
  const anchors = Array.from(scope.querySelectorAll('a[href]'));
  const preferred = anchors.find((a) =>
    /\/(company|school|in|showcase)\//.test(a.getAttribute('href') ?? ''),
  );
  return absoluteUrl((preferred ?? anchors[0])?.getAttribute('href') ?? null);
}

const descriptionBlocks = (scope: Element, exclude: Element | null) =>
  showMoreBlocks(scope).filter((el) => !exclude?.contains(el));

/**
 * Parse one card. The card's own text lives in the header; a nested <ul> holds
 * either grouped roles (real sub-entries) or the description, depending on
 * whether the nested items carry more than a single line of text.
 */
function parseEntry(li: Element): ProfileEntry {
  const nested = nestedList(li);
  const descriptions = descriptionBlocks(li, nested).flatMap(blockLines);

  // Work on a clone so we can strip the parts already accounted for.
  const header = li.cloneNode(true) as Element;
  nestedList(header)?.remove();
  descriptionBlocks(header, null).forEach((el) => el.remove());

  const [title = '', ...rest] = visibleLines(header);
  // The second line is normally the employer/school, but roles grouped under a
  // company drop it and lead with the date range instead.
  const subtitle = rest.length && !DATE_LINE.test(rest[0]) ? rest.shift() : undefined;

  const entry: ProfileEntry = {
    title,
    subtitle,
    meta: rest,
    description: descriptions,
    link: pickLink(header),
  };

  for (const child of nested ? directChildLis(nested) : []) {
    const parsed = parseEntry(child);
    const hasOwnDetail = Boolean(parsed.subtitle) || parsed.meta.length > 0;

    if (hasOwnDetail) {
      (entry.children ??= []).push(parsed);
    } else if (parsed.description.length) {
      entry.description.push(...parsed.description);
    } else if (parsed.title) {
      // Single-line extras such as "Skills: React · Node.js".
      entry.meta.push(parsed.title);
    }
  }

  return entry;
}

function sectionTitle(section: Element, id: string): string {
  const heading = section.querySelector('h2');
  const text = heading ? visibleLines(heading)[0] : '';
  return text || SECTION_TITLES[id] || id.replace(/_/g, ' ');
}

function parseSection(section: Element, id: string): ProfileSection | null {
  const lists = Array.from(section.querySelectorAll('ul')).filter(
    (ul) => !ul.parentElement?.closest('li'),
  );
  const items = lists.flatMap(directChildLis);

  const entries = items.map(parseEntry).filter((e) => e.title || e.description.length);
  if (!entries.length) return null;

  return { id, title: sectionTitle(section, id), entries };
}

/** The profile column, or the whole page if LinkedIn drops the <main> element. */
function pageRoot(): Element {
  return document.querySelector('main') ?? document.body ?? document.documentElement;
}

/** The card a heading or anchor belongs to. */
function cardFor(el: Element): Element | null {
  if (el.matches(CARD_SELECTOR)) return el;
  return el.closest(CARD_SELECTOR) ?? el.parentElement?.parentElement ?? null;
}

/** Cards located by LinkedIn's in-page anchor ids. */
function sectionsByAnchor(root: Element, into: Map<string, Element>, seen: Set<Element>): void {
  root.querySelectorAll<HTMLElement>('div[id], section[id]').forEach((anchor) => {
    const id = anchor.id;
    const known = id in SECTION_TITLES;
    // Framework-generated ids (ember42, react-aria-1, :r3:) are not anchors.
    if (!known && !/^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(id)) return;

    const card = cardFor(anchor);
    if (!card || seen.has(card)) return;
    // An unknown id only counts as a card if it looks like one.
    if (!known && !card.querySelector('h2')) return;

    seen.add(card);
    if (!into.has(id)) into.set(id, card);
  });
}

/**
 * Fallback for profiles rendered without anchor ids: match each card's visible
 * <h2> against the section names LinkedIn shows on screen.
 */
function sectionsByHeading(root: Element, into: Map<string, Element>, seen: Set<Element>): void {
  root.querySelectorAll('h2').forEach((heading) => {
    const text = (visibleLines(heading)[0] ?? '').toLowerCase();
    const id = TITLE_ALIASES[text] ?? TITLE_ALIASES[text.replace(/\s*\(\d+\)$/, '')];
    if (!id || into.has(id)) return;

    const card = cardFor(heading);
    if (!card || seen.has(card)) return;

    seen.add(card);
    into.set(id, card);
  });
}

/** Every profile card on the page, keyed by its anchor id. */
function findSections(root: Element): Map<string, Element> {
  const found = new Map<string, Element>();
  const seen = new Set<Element>();

  sectionsByAnchor(root, found, seen);
  sectionsByHeading(root, found, seen);

  return found;
}

/** Fall back to the tab title, which reads "Ada Lovelace | LinkedIn". */
function nameFromTitle(): string {
  const [first] = document.title.split(/[|·]/);
  return clean(first).replace(/\s*\(\d+\)\s*$/, '');
}

/** The profile picture, ignoring the ghost placeholder and company logos. */
function parsePhoto(card: Element, name: string): { photoUrl?: string; frame?: string } {
  const images = Array.from(card.querySelectorAll('img'));
  const photo =
    images.find((img) => /profile-picture|profile-photo|pv-top-card__photo/.test(img.className)) ??
    images.find((img) => name && clean(img.getAttribute('alt')).startsWith(name)) ??
    images.find((img) => /\/(profile-displayphoto|image)/.test(img.getAttribute('src') ?? ''));

  const src = photo?.getAttribute('src') ?? '';
  const alt = clean(photo?.getAttribute('alt'));
  return {
    // A ghost avatar is inlined as SVG; there is no picture to record.
    photoUrl: src && !src.startsWith('data:') ? absoluteUrl(src) : undefined,
    frame: PHOTO_FRAME.exec(alt)?.[1],
  };
}

/** The employer and school LinkedIn shows in the top card's right-hand panel. */
function parseAffiliations(card: Element) {
  const panel = card.querySelector('[class*="right-panel"], [class*="top-card__links"]') ?? card;
  let currentCompany: string | undefined;
  let currentSchool: string | undefined;

  for (const anchor of Array.from(panel.querySelectorAll('a[href]'))) {
    const href = anchor.getAttribute('href') ?? '';
    const label = headerLines(anchor)[0];
    if (!label) continue;
    if (!currentCompany && /\/(company|showcase)\//.test(href)) currentCompany = label;
    if (!currentSchool && /\/school\//.test(href)) currentSchool = label;
  }

  return { currentCompany, currentSchool };
}

/** "Open to work" and friends, with the detail line LinkedIn shows underneath. */
function parseOpenTo(lines: string[], frame?: string): string[] {
  const badges: string[] = [];

  lines.forEach((line, i) => {
    if (!OPEN_TO.test(line) || line.length > 60) return;
    const detail = lines[i + 1];
    const useDetail = detail && !CONTROL.test(detail) && !OPEN_TO.test(detail) && detail.length < 80;
    badges.push(useDetail ? `${line} — ${detail.replace(/\s*·\s*see all details$/i, '')}` : line);
  });

  if (!badges.length && frame) {
    badges.push(/hiring/i.test(frame) ? 'Hiring' : 'Open to work');
  }
  return Array.from(new Set(badges));
}

function parseTopCard(root: Element, warnings: string[]) {
  const heading = root.querySelector('h1') ?? document.querySelector('h1');
  const name = clean(heading?.textContent) || nameFromTitle();
  if (!name) warnings.push('Could not find the profile name — is the page fully loaded?');

  const card = (heading && cardFor(heading)) ?? root;
  const lines = headerLines(card);
  const afterName = lines.indexOf(name) + 1; // 0 when the name is not a leaf of its own

  const pronounLine = lines
    .slice(afterName, afterName + 3)
    .find((line) => PRONOUNS.test(line) && line !== name);
  const pronouns = pronounLine ? PRONOUNS.exec(pronounLine)![1].replace(/\s*\/\s*/g, '/') : undefined;

  // Class first — it is unambiguous when it is there — then the first line
  // after the name that is not a badge, a pronoun or the location.
  const headline =
    clean(card.querySelector('div.text-body-medium, .top-card-layout__headline')?.textContent) ||
    lines
      .slice(afterName)
      .find(
        (line) =>
          line !== pronounLine &&
          !OPEN_TO.test(line) &&
          !CONTROL.test(line) &&
          !/\b(connections?|followers?)\b/i.test(line),
      );

  const location =
    clean(
      card.querySelector(
        'span.text-body-small.inline.t-black--light, .top-card-layout__first-subline',
      )?.textContent,
    ) ||
    lines
      .slice(afterName)
      .find(
        (line) =>
          line !== headline &&
          line.includes(',') &&
          line.length < 80 &&
          !/\d/.test(line) &&
          !OPEN_TO.test(line),
      );

  // Read the visible copy only: the raw textContent of these rows contains the
  // screen-reader duplicate glued onto the end ("500+ connections500+ ...").
  const counts = lines.filter((t) => t.length < 40 && /\d/.test(t));
  const connections = counts.find((t) => /\bconnections?\b/i.test(t));
  const followers = counts.find((t) => /\bfollowers?\b/i.test(t));

  const { photoUrl, frame } = parsePhoto(card, name);

  if (name && !headline && !location && !photoUrl) {
    warnings.push('Only the name was readable in the profile header.');
  }

  return {
    name,
    pronouns,
    headline: headline || undefined,
    location: location || undefined,
    connections,
    followers,
    photoUrl,
    openTo: parseOpenTo(lines, frame),
    ...parseAffiliations(card),
  };
}

/** The "Top skills: Mathematics · Algorithms" row inside the about card. */
function parseTopSkills(section: Element): { topSkills: string[]; rowLines: Set<string> } {
  const lines = headerLines(section);
  const rowLines = new Set<string>();

  for (const [i, line] of lines.entries()) {
    const match = TOP_SKILLS.exec(line);
    if (!match) continue;

    const inline = clean(match[1]);
    const value = inline || lines[i + 1] || '';
    const topSkills = value
      .split(/[·•|]/)
      .map(clean)
      .filter(Boolean);

    if (!topSkills.length) continue;
    rowLines.add(line);
    if (!inline) rowLines.add(lines[i + 1]);
    return { topSkills, rowLines };
  }

  return { topSkills: [], rowLines };
}

function parseAbout(sections: Map<string, Element>) {
  const section = sections.get('about');
  if (!section) return { about: undefined, topSkills: [] };

  const { topSkills, rowLines } = parseTopSkills(section);

  // The card holds one block of prose; if several match, the about text is the
  // longest of them.
  const block = showMoreBlocks(section).reduce<Element | null>(
    (best, el) =>
      !best || clean(el.textContent).length > clean(best.textContent).length ? el : best,
    null,
  );

  const lines = block
    ? blockLines(block)
    : headerLines(section).filter((line) => !/^about$/i.test(line) && !rowLines.has(line));

  const about = lines.join('\n').trim();
  return { about: about || undefined, topSkills };
}

/** LinkedIn lazy-loads cards as they approach the viewport. */
async function loadWholePage(): Promise<void> {
  const start = window.scrollY;
  let previousHeight = 0;

  for (let i = 0; i < 40; i++) {
    const height = document.body.scrollHeight;
    window.scrollTo(0, Math.min(i * window.innerHeight * 0.8, height));
    await sleep(160);
    if (window.innerHeight + window.scrollY >= height - 4 && height === previousHeight) break;
    previousHeight = height;
  }

  window.scrollTo(0, start);
  await sleep(250);
}

/** Expand truncated descriptions so we capture the full text. */
function expandSeeMore(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>(SHOW_MORE_BUTTON);
  buttons.forEach((button) => {
    if (button.getAttribute('aria-expanded') === 'true') return;
    try {
      button.click();
    } catch {
      /* a collapsed card that refuses to expand is not fatal */
    }
  });
}

/** Wait for LinkedIn's client-side render before reading the DOM. */
async function waitForProfile(timeoutMs = 8000): Promise<void> {
  const ready = () => {
    const root = pageRoot();
    return Boolean(root.querySelector('h1') && root.querySelector('ul li'));
  };

  for (const started = Date.now(); !ready() && Date.now() - started < timeoutMs; ) {
    await sleep(200);
  }
}

/**
 * A snapshot of what the page actually looked like, so an empty scrape can be
 * diagnosed without asking for a screen share.
 */
function diagnostics(root: Element): string {
  const ids = Array.from(root.querySelectorAll('[id]'))
    .map((el) => el.id)
    .filter((id) => /^[a-z][a-z0-9_]*$/.test(id));
  const headings = Array.from(root.querySelectorAll('h2')).map(
    (h) => visibleLines(h)[0] ?? clean(h.textContent),
  );

  return JSON.stringify(
    {
      url: location.href,
      title: document.title,
      main: Boolean(document.querySelector('main')),
      h1: Array.from(root.querySelectorAll('h1')).map((h) => clean(h.textContent).slice(0, 60)),
      h2: headings.slice(0, 25),
      anchorIds: ids.slice(0, 40),
      sections: root.querySelectorAll('section').length,
      cards: root.querySelectorAll(CARD_SELECTOR).length,
      listItems: root.querySelectorAll('li').length,
      ariaHidden: root.querySelectorAll('[aria-hidden="true"]').length,
    },
    null,
    2,
  );
}

export async function scrapeProfile(): Promise<ProfileData> {
  const warnings: string[] = [];

  await waitForProfile();
  await loadWholePage();
  expandSeeMore();
  await sleep(150);

  const root = pageRoot();
  const sectionEls = findSections(root);
  const top = parseTopCard(root, warnings);

  const sections: ProfileSection[] = [];
  for (const [id, el] of sectionEls) {
    if (SKIP_SECTIONS.has(id)) continue;
    const parsed = parseSection(el, id);
    if (parsed) sections.push(parsed);
  }

  if (!sections.length) {
    warnings.push(
      'No profile sections were found. Use "Copy diagnostics" below and send it on — the page markup is not what this build expects.',
    );
  }

  const handle = decodeURIComponent(location.pathname.split('/in/')[1]?.split('/')[0] ?? '');

  return {
    url: location.origin + location.pathname,
    scrapedAt: new Date().toISOString(),
    handle,
    ...parseAbout(sectionEls),
    sections,
    warnings,
    debug: sections.length && top.name ? undefined : diagnostics(root),
    ...top,
  };
}
