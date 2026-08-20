import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { after, before, describe, it } from 'node:test';
import { BARE_ABOUT, BARE_PROFILE_HTML, PROFILE_HTML, PROFILE_URL } from './fixture.mjs';

// The scraper and the Markdown builder only use type-only imports, so Node's
// built-in type stripping can load the TypeScript sources directly.
const { scrapeProfile } = await import('../src/content/scrape.ts');
const { buildMarkdownFiles, folderName } = await import('../src/lib/markdown.ts');

let profile;
let files;

const fileNamed = (name) => files.find((f) => f.name === name);

/** Point the scraper at a page and run it. */
async function scrapeHtml(html) {
  const dom = new JSDOM(html, { url: PROFILE_URL, pretendToBeVisual: true });
  dom.window.scrollTo = () => {}; // jsdom has no layout, so scrolling is a no-op
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.location = dom.window.location;
  return scrapeProfile();
}

before(async () => {
  profile = await scrapeHtml(PROFILE_HTML);
  files = buildMarkdownFiles(profile, { includeJson: false });
});

after(() => {
  globalThis.window?.close?.();
});

describe('scrapeProfile', () => {
  it('reads the top card', () => {
    assert.equal(profile.name, 'Ada Lovelace');
    assert.equal(profile.pronouns, 'she/her');
    assert.equal(profile.headline, 'Analytical Engine Programmer at Babbage & Co.');
    assert.equal(profile.location, 'London, England, United Kingdom');
    assert.equal(profile.connections, '500+ connections');
    assert.equal(profile.followers, '1,204 followers');
    assert.equal(profile.handle, 'ada-lovelace');
    assert.deepEqual(profile.warnings, []);
  });

  it('reads the photo, the current company and school, and the open-to badge', () => {
    assert.match(profile.photoUrl, /^https:\/\/media\.licdn\.com\/.*profile-displayphoto/);
    assert.equal(profile.currentCompany, 'Babbage & Co.');
    assert.equal(profile.currentSchool, 'University of London');
    assert.deepEqual(profile.openTo, ['Open to work — Programmer roles']);
  });

  it('keeps the about text without the screen-reader duplicate', () => {
    assert.equal(
      profile.about,
      'Mathematician and writer.\nAuthor of the first published algorithm.',
    );
    assert.deepEqual(profile.topSkills, ['Mathematics', 'Algorithms']);
  });

  it('finds the real cards and ignores framework-generated ids', () => {
    assert.deepEqual(
      profile.sections.map((s) => s.id),
      ['experience', 'education', 'skills'],
    );
    assert.equal(profile.sections[0].title, 'Experience');
  });

  it('splits a role into title, employer, dates and description', () => {
    const [current] = profile.sections[0].entries;
    assert.equal(current.title, 'Senior Analytical Engine Programmer');
    assert.equal(current.subtitle, 'Babbage & Co. · Full-time');
    assert.deepEqual(current.meta, [
      'Jan 1840 - Present · 8 yrs 7 mos',
      'London, England · Hybrid',
      'Skills: Mathematics · Algorithms',
    ]);
    assert.deepEqual(current.description, [
      'Wrote the first published algorithm.',
      'Maintained the engine notes.',
    ]);
    assert.equal(current.link, 'https://www.linkedin.com/company/babbage/');
    assert.equal(current.children, undefined);
  });

  it('nests roles grouped under one employer', () => {
    const grouped = profile.sections[0].entries[1];
    assert.equal(grouped.title, 'Analytical Engines Ltd');
    assert.deepEqual(
      grouped.children.map((c) => c.title),
      ['Lead Programmer', 'Junior Programmer'],
    );
    assert.deepEqual(grouped.children[0].description, ['Led the note-taking effort.']);
    assert.deepEqual(grouped.children[1].meta, ['Oct 1842 - Feb 1843 · 5 mos']);
  });

  it('reads education and skills', () => {
    const [degree] = profile.sections[1].entries;
    assert.equal(degree.title, 'University of London');
    assert.equal(degree.subtitle, "Bachelor's degree, Mathematics");
    assert.deepEqual(
      profile.sections[2].entries.map((e) => e.title),
      ['Algorithms', 'Mathematics'],
    );
  });
});

describe('a profile without <main> or anchor ids', () => {
  let bare;

  before(async () => {
    bare = await scrapeHtml(BARE_PROFILE_HTML);
  });

  it('still finds the name, pronouns, headline and location', () => {
    assert.equal(bare.name, 'Ada Lovelace');
    assert.equal(bare.pronouns, 'they/them');
    assert.equal(bare.headline, 'Analytical Engine Programmer');
    assert.equal(bare.location, 'London, England');
  });

  it('leaves the header extras empty rather than guessing', () => {
    assert.equal(bare.photoUrl, undefined);
    assert.deepEqual(bare.openTo, []);
    assert.deepEqual(bare.topSkills, []);
  });

  it('reads the about text through the "…more" button, not from it', () => {
    // The regression: the button is the only element left carrying the
    // inline-show-more-text class, so matching it exported "…\nmore".
    assert.equal(bare.about, BARE_ABOUT);
    assert.ok(!/^(…|more)$/m.test(bare.about), 'expand control leaked into the text');
  });

  it('keeps the blank lines between paragraphs', () => {
    const content = buildMarkdownFiles(bare, { includeJson: false }).find(
      (f) => f.name === 'profile.md',
    ).content;
    assert.match(content, /^## About\n\nMathematician and writer/m);
    assert.match(content, /^Notes and tools:\n✔ Bernoulli numbers\n✔ Punched cards\n\nReach me/m);
  });

  it('identifies cards by their visible heading', () => {
    assert.deepEqual(
      bare.sections.map((s) => s.id),
      ['experience', 'licenses_and_certifications'],
    );
    assert.equal(bare.sections[0].entries[0].title, 'Senior Analytical Engine Programmer');
    assert.equal(bare.sections[1].entries[0].subtitle, 'Babbage & Co.');
  });

  it('reports no warnings and needs no diagnostics', () => {
    assert.deepEqual(bare.warnings, []);
    assert.equal(bare.debug, undefined);
  });
});

describe('a page the scraper cannot read', () => {
  it('attaches a diagnostic snapshot instead of failing silently', async () => {
    const empty = await scrapeHtml('<body><div>Something else entirely</div></body>');
    assert.equal(empty.sections.length, 0);
    assert.equal(empty.warnings.length, 2);

    const debug = JSON.parse(empty.debug);
    assert.equal(debug.main, false);
    assert.deepEqual(debug.h1, []);
    assert.equal(debug.url, PROFILE_URL);
  });
});

describe('buildMarkdownFiles', () => {
  it('emits one file per section plus an index', () => {
    assert.deepEqual(
      files.map((f) => f.name),
      ['README.md', 'profile.md', 'experience.md', 'education.md', 'skills.md'],
    );
    assert.equal(folderName(profile), 'ada-lovelace');
  });

  it('writes front matter and the about section into profile.md', () => {
    const content = fileNamed('profile.md').content;
    assert.match(content, /^---\nname: "Ada Lovelace"\n/);
    assert.match(content, /^pronouns: "she\/her"$/m);
    assert.match(content, /^headline: "Analytical Engine Programmer at Babbage & Co\."$/m);
    assert.match(content, /^photo: "https:\/\/media\.licdn\.com\//m);
    assert.match(content, /^## About$/m);
    assert.match(content, /^Author of the first published algorithm\.$/m);
  });

  it('writes the header facts and top skills into profile.md', () => {
    const content = fileNamed('profile.md').content;
    assert.match(content, /^# Ada Lovelace \(she\/her\)$/m);
    assert.match(content, /^- \*\*Company:\*\* Babbage & Co\.$/m);
    assert.match(content, /^- \*\*School:\*\* University of London$/m);
    assert.match(content, /^- \*\*Open to:\*\* Open to work — Programmer roles$/m);
    assert.match(content, /^\*\*Top skills:\*\* Mathematics · Algorithms$/m);
  });

  it('renders grouped roles as nested headings', () => {
    const content = fileNamed('experience.md').content;
    assert.match(content, /^## Senior Analytical Engine Programmer$/m);
    assert.match(content, /^\*\*Babbage & Co\. · Full-time\*\*$/m);
    assert.match(content, /^- Jan 1840 - Present · 8 yrs 7 mos$/m);
    assert.match(content, /^## Analytical Engines Ltd$/m);
    assert.match(content, /^### Lead Programmer$/m);
    assert.match(content, /^### Junior Programmer$/m);
  });

  it('renders list-like sections as bullets', () => {
    assert.match(fileNamed('skills.md').content, /^- Algorithms\n- Mathematics$/m);
  });

  it('links every file from the index', () => {
    const readme = fileNamed('README.md').content;
    for (const file of files.slice(1)) {
      assert.ok(readme.includes(`[${file.name}](${file.name})`), `${file.name} missing from index`);
    }
  });

  it('ends every file with exactly one newline', () => {
    for (const file of files) assert.match(file.content, /[^\n]\n$/);
  });
});
