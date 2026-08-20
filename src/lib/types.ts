/** Shared between the content script (producer) and the popup (consumer). */

/** One item inside a profile section: a job, a degree, a certificate, a skill. */
export interface ProfileEntry {
  /** Job title, school name, skill name — the bold first line of the card. */
  title: string;
  /** Company, field of study, issuer — the second line, when present. */
  subtitle?: string;
  /** Date ranges, locations, "Issued Jan 2024", employment type, etc. */
  meta: string[];
  /** Free text description, one entry per paragraph/line. */
  description: string[];
  /** Company/school/credential link, when the card links somewhere useful. */
  link?: string;
  /** Roles grouped under a single company, courses under a degree, ... */
  children?: ProfileEntry[];
}

export interface ProfileSection {
  /** LinkedIn's anchor id: "experience", "education", "skills", ... */
  id: string;
  /** Heading as shown on the page: "Experience", "Licenses & certifications". */
  title: string;
  entries: ProfileEntry[];
}

export interface ProfileData {
  url: string;
  /** ISO timestamp of the scrape. */
  scrapedAt: string;
  /** The `/in/<slug>` handle, used to name the output folder. */
  handle: string;
  name: string;
  /** "(she/her)" as shown next to the name, without the brackets. */
  pronouns?: string;
  headline?: string;
  location?: string;
  connections?: string;
  followers?: string;
  /** Profile picture. LinkedIn's media URLs are signed and expire. */
  photoUrl?: string;
  /** The employer shown in the top card, not the latest experience entry. */
  currentCompany?: string;
  /** The school shown in the top card. */
  currentSchool?: string;
  /** "Open to work — Programmer roles", "Hiring", … */
  openTo: string[];
  about?: string;
  /** The "Top skills" row LinkedIn shows under the about text. */
  topSkills: string[];
  sections: ProfileSection[];
  /** Non-fatal problems worth showing in the popup. */
  warnings: string[];
  /** Set only when the scrape came back thin: a snapshot of the page shape. */
  debug?: string;
}

export type ScrapeRequest = { type: 'SCRAPE_PROFILE' };

export type ScrapeResponse =
  | { ok: true; data: ProfileData }
  | { ok: false; error: string };
