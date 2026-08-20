import type { OutputFile } from './markdown';

/** Everything lands under <Downloads>/linkedin-profiles/<handle>/. */
export const DOWNLOAD_ROOT = 'linkedin-profiles';

const POLL_MS = 150;
const TIMEOUT_MS = 20_000;

export interface SaveResult {
  /** Path the files were written to, relative to the downloads folder. */
  directory: string;
  /** One message per file that did not make it, empty when all succeeded. */
  failures: string[];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const mimeFor = (name: string) =>
  name.endsWith('.json') ? 'application/json' : 'text/markdown;charset=utf-8';

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Poll for the final state rather than listening for onChanged: these files are
 * a couple of kilobytes, so the download is usually already complete by the time
 * download() resolves, and a listener registered at that point never fires.
 */
async function waitUntilFinished(id: number): Promise<void> {
  const deadline = Date.now() + TIMEOUT_MS;

  for (;;) {
    const [item] = await chrome.downloads.search({ id });
    if (!item || item.state === 'complete') return;
    if (item.state === 'interrupted') throw new Error(item.error ?? 'interrupted');
    if (Date.now() > deadline) throw new Error('timed out');
    await sleep(POLL_MS);
  }
}

async function saveOne(directory: string, file: OutputFile): Promise<string | null> {
  const url = URL.createObjectURL(new Blob([file.content], { type: mimeFor(file.name) }));

  try {
    const id = await chrome.downloads.download({
      url,
      filename: `${directory}/${file.name}`,
      // Re-scraping the same profile should refresh the export, not pile up
      // profile (1).md, profile (2).md, ...
      conflictAction: 'overwrite',
      saveAs: false,
    });
    await waitUntilFinished(id);
    return null;
  } catch (error) {
    return `${file.name}: ${reason(error)}`;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function saveFiles(folder: string, files: OutputFile[]): Promise<SaveResult> {
  const directory = `${DOWNLOAD_ROOT}/${folder}`;

  // Every download is handed to Chrome in this one tick. Saving them one at a
  // time is not safe: the download bubble takes focus, which closes the popup
  // and tears down this script before the later files are queued.
  const results = await Promise.all(files.map((file) => saveOne(directory, file)));

  return { directory, failures: results.filter((r): r is string => r !== null) };
}
