import type { ProfileData, ProfileEntry, ProfileSection } from './types';

export interface OutputFile {
  /** File name inside the profile folder, e.g. "experience.md". */
  name: string;
  content: string;
  /** Short line shown in the popup's file list. */
  summary: string;
}

export interface BuildOptions {
  /** Also emit profile.json with the raw scrape. */
  includeJson: boolean;
}

const FILE_NAMES: Record<string, string> = {
  licenses_and_certifications: 'certifications',
  volunteering_experience: 'volunteering',
  honors_and_awards: 'honors-and-awards',
  test_scores: 'test-scores',
};

export function slugify(value: string, fallback = 'profile'): string {
  const slug = value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || fallback;
}

/** Folder the files are written into, below the browser's download directory. */
export function folderName(profile: ProfileData): string {
  return slugify(profile.handle || profile.name, 'linkedin-profile');
}

function yaml(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** Keep inline Markdown syntax in scraped text from breaking the output. */
function esc(value: string): string {
  return value.replace(/([\\`*_[\]<>])/g, '\\$1');
}

function frontMatter(fields: Record<string, string | undefined>): string[] {
  const lines = ['---'];
  for (const [key, value] of Object.entries(fields)) {
    if (value) lines.push(`${key}: ${yaml(value)}`);
  }
  lines.push('---', '');
  return lines;
}

/** Skills, languages and similar lists read better as bullets than as headings. */
function isFlatSection(section: ProfileSection): boolean {
  return section.entries.every(
    (e) => !e.subtitle && !e.description.length && !e.children?.length && e.meta.length <= 1,
  );
}

function renderEntry(entry: ProfileEntry, level: number, parentLink?: string): string[] {
  const lines: string[] = [`${'#'.repeat(level)} ${esc(entry.title || 'Untitled')}`, ''];

  if (entry.subtitle) lines.push(`**${esc(entry.subtitle)}**`, '');
  if (entry.meta.length) {
    lines.push(...entry.meta.map((m) => `- ${esc(m)}`), '');
  }
  if (entry.description.length) {
    lines.push(...entry.description.map(esc), '');
  }
  // Grouped roles all point at the employer already linked by their parent.
  if (entry.link && entry.link !== parentLink) lines.push(`[Link](${entry.link})`, '');

  for (const child of entry.children ?? []) {
    lines.push(...renderEntry(child, Math.min(level + 1, 6), entry.link));
  }

  return lines;
}

function renderSection(profile: ProfileData, section: ProfileSection): OutputFile {
  const lines = [
    ...frontMatter({
      title: section.title,
      profile: profile.name,
      source: profile.url,
      scraped_at: profile.scrapedAt,
    }),
    `# ${section.title}`,
    '',
  ];

  if (isFlatSection(section)) {
    for (const entry of section.entries) {
      const meta = entry.meta[0] ? ` — ${esc(entry.meta[0])}` : '';
      lines.push(`- ${esc(entry.title)}${meta}`);
    }
    lines.push('');
  } else {
    for (const entry of section.entries) lines.push(...renderEntry(entry, 2));
  }

  const count = section.entries.length;
  return {
    name: `${FILE_NAMES[section.id] ?? slugify(section.id, 'section')}.md`,
    content: tidy(lines),
    summary: `${count} ${count === 1 ? 'entry' : 'entries'}`,
  };
}

function renderProfile(profile: ProfileData): OutputFile {
  const heading = [profile.name || 'LinkedIn profile', profile.pronouns && `(${profile.pronouns})`]
    .filter(Boolean)
    .join(' ');

  const lines = [
    ...frontMatter({
      name: profile.name,
      pronouns: profile.pronouns,
      headline: profile.headline,
      location: profile.location,
      company: profile.currentCompany,
      school: profile.currentSchool,
      handle: profile.handle,
      // Signed and short-lived, so it is recorded rather than embedded.
      photo: profile.photoUrl,
      source: profile.url,
      scraped_at: profile.scrapedAt,
    }),
    `# ${esc(heading)}`,
    '',
  ];

  if (profile.headline) lines.push(`> ${esc(profile.headline)}`, '');

  const facts = [
    profile.location && `**Location:** ${esc(profile.location)}`,
    profile.currentCompany && `**Company:** ${esc(profile.currentCompany)}`,
    profile.currentSchool && `**School:** ${esc(profile.currentSchool)}`,
    profile.openTo.length && `**Open to:** ${profile.openTo.map(esc).join('; ')}`,
    profile.connections && `**Connections:** ${esc(profile.connections)}`,
    profile.followers && `**Followers:** ${esc(profile.followers)}`,
    `**Profile:** ${profile.url}`,
  ].filter(Boolean) as string[];
  lines.push(...facts.map((f) => `- ${f}`), '');

  if (profile.topSkills.length) {
    lines.push(`**Top skills:** ${profile.topSkills.map(esc).join(' · ')}`, '');
  }

  if (profile.about) lines.push('## About', '', ...profile.about.split('\n').map(esc), '');

  const summary = ['Header', profile.about && 'about', profile.topSkills.length && 'top skills']
    .filter(Boolean)
    .join(', ');
  return { name: 'profile.md', content: tidy(lines), summary };
}

function renderIndex(profile: ProfileData, files: OutputFile[]): OutputFile {
  const lines = [
    `# ${esc(profile.name || 'LinkedIn profile')}`,
    '',
    profile.headline ? `${esc(profile.headline)}` : '',
    '',
    `Scraped from ${profile.url} on ${new Date(profile.scrapedAt).toLocaleString()}.`,
    '',
    '## Files',
    '',
    '| File | Contents |',
    '| --- | --- |',
    ...files.map((f) => `| [${f.name}](${f.name}) | ${f.summary} |`),
    '',
  ];

  if (profile.warnings.length) {
    lines.push('## Warnings', '', ...profile.warnings.map((w) => `- ${esc(w)}`), '');
  }

  return { name: 'README.md', content: tidy(lines), summary: 'Index of this export' };
}

/** Collapse runs of blank lines and guarantee a single trailing newline. */
function tidy(lines: string[]): string {
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

export function buildMarkdownFiles(profile: ProfileData, options: BuildOptions): OutputFile[] {
  const files: OutputFile[] = [renderProfile(profile)];

  const used = new Set(files.map((f) => f.name));
  for (const section of profile.sections) {
    const file = renderSection(profile, section);
    // Two sections can slug to the same name; keep both.
    let name = file.name;
    for (let n = 2; used.has(name); n++) name = file.name.replace(/\.md$/, `-${n}.md`);
    used.add(name);
    files.push({ ...file, name });
  }

  if (options.includeJson) {
    const content = `${JSON.stringify(profile, null, 2)}\n`;
    files.push({ name: 'profile.json', content, summary: 'Raw scrape data' });
  }

  return [renderIndex(profile, files), ...files];
}
