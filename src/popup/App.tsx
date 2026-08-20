import { useEffect, useMemo, useState } from 'react';
import { saveFiles } from '../lib/download';
import { buildMarkdownFiles, folderName, type OutputFile } from '../lib/markdown';
import type { ProfileData, ScrapeResponse } from '../lib/types';

const PROFILE_URL = /^https:\/\/(www\.)?linkedin\.com\/in\/[^/]+/;

type Status =
  | { kind: 'idle' }
  | { kind: 'scraping' }
  | { kind: 'saving' }
  | { kind: 'saved'; directory: string; saved: number; failures: string[] }
  | { kind: 'error'; message: string };

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

/**
 * Ask the content script for the profile. The declarative script is missing on
 * tabs that were already open when the extension was installed or reloaded, so
 * inject it once and retry before giving up.
 */
async function requestScrape(tabId: number): Promise<ProfileData> {
  const ask = () =>
    chrome.tabs.sendMessage<unknown, ScrapeResponse>(tabId, { type: 'SCRAPE_PROFILE' });

  let response: ScrapeResponse;
  try {
    response = await ask();
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    response = await ask();
  }

  if (!response?.ok) throw new Error(response?.error ?? 'The page did not respond.');
  return response.data;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function App() {
  const [tab, setTab] = useState<chrome.tabs.Tab | null | undefined>(undefined);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [includeJson, setIncludeJson] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [openFile, setOpenFile] = useState<string | null>(null);

  useEffect(() => {
    activeTab().then((found) => setTab(found ?? null));
  }, []);

  const files = useMemo(
    () => (profile ? buildMarkdownFiles(profile, { includeJson }) : []),
    [profile, includeJson],
  );

  const onProfilePage = Boolean(tab?.url && PROFILE_URL.test(tab.url));
  const busy = status.kind === 'scraping' || status.kind === 'saving';

  async function handleScrape() {
    if (!tab?.id) return;
    setStatus({ kind: 'scraping' });
    setProfile(null);
    try {
      setProfile(await requestScrape(tab.id));
      setStatus({ kind: 'idle' });
    } catch (error) {
      setStatus({ kind: 'error', message: message(error) });
    }
  }

  async function handleSave() {
    if (!profile) return;
    setStatus({ kind: 'saving' });
    try {
      const { directory, failures } = await saveFiles(folderName(profile), files);
      setStatus({ kind: 'saved', directory, saved: files.length - failures.length, failures });
    } catch (error) {
      setStatus({ kind: 'error', message: message(error) });
    }
  }

  async function handleCopy() {
    const combined = files
      .map((file) => `<!-- ${file.name} -->\n\n${file.content}`)
      .join('\n\n---\n\n');
    await navigator.clipboard.writeText(combined);
  }

  return (
    <main className="app">
      <header className="header">
        <h1>Profile to Markdown</h1>
        <p className="subtitle">
          {tab === undefined
            ? 'Checking this tab…'
            : onProfilePage
              ? decodeURIComponent(new URL(tab!.url!).pathname)
              : 'Open a linkedin.com/in/… profile to start.'}
        </p>
      </header>

      <button className="primary" onClick={handleScrape} disabled={!onProfilePage || busy}>
        {status.kind === 'scraping' ? 'Reading profile…' : profile ? 'Scrape again' : 'Scrape profile'}
      </button>

      {status.kind === 'scraping' && (
        <p className="hint">Scrolling the page so LinkedIn loads every section.</p>
      )}

      {status.kind === 'error' && <p className="error">{status.message}</p>}

      {profile && (
        <section className="results">
          <div className="identity">
            <strong>
              {profile.name || 'Unknown name'}
              {profile.pronouns && ` (${profile.pronouns})`}
            </strong>
            {profile.headline && <span>{profile.headline}</span>}
            {[profile.location, profile.currentCompany].filter(Boolean).length > 0 && (
              <span>{[profile.location, profile.currentCompany].filter(Boolean).join(' · ')}</span>
            )}
          </div>

          {profile.warnings.map((warning) => (
            <p className="warning" key={warning}>
              {warning}
            </p>
          ))}

          {profile.debug && (
            <button
              className="secondary"
              onClick={() => navigator.clipboard.writeText(profile.debug!)}
            >
              Copy diagnostics
            </button>
          )}

          <ul className="files">
            {files.map((file) => (
              <FileRow
                key={file.name}
                file={file}
                open={openFile === file.name}
                onToggle={() => setOpenFile(openFile === file.name ? null : file.name)}
              />
            ))}
          </ul>

          <label className="option">
            <input
              type="checkbox"
              checked={includeJson}
              onChange={(event) => setIncludeJson(event.target.checked)}
            />
            Also save profile.json
          </label>

          <div className="actions">
            <button className="primary" onClick={handleSave} disabled={busy}>
              {status.kind === 'saving' ? 'Saving…' : `Save ${files.length} files`}
            </button>
            <button className="secondary" onClick={handleCopy} disabled={busy}>
              Copy all
            </button>
          </div>

          {status.kind === 'saved' && (
            <>
              <p className="success">
                Saved {status.saved} of {files.length} files to Downloads / {status.directory}
              </p>
              {status.failures.map((failure) => (
                <p className="error" key={failure}>
                  {failure}
                </p>
              ))}
            </>
          )}
        </section>
      )}
    </main>
  );
}

function FileRow({
  file,
  open,
  onToggle,
}: {
  file: OutputFile;
  open: boolean;
  onToggle: () => void;
}) {
  const kb = (new Blob([file.content]).size / 1024).toFixed(1);

  return (
    <li className="file">
      <button className="file-head" onClick={onToggle} aria-expanded={open}>
        <span className="file-name">{file.name}</span>
        <span className="file-meta">
          {file.summary} · {kb} KB
        </span>
      </button>
      {open && <pre className="preview">{file.content}</pre>}
    </li>
  );
}
