import type { ScrapeRequest, ScrapeResponse } from '../lib/types';
import { scrapeProfile } from './scrape';

// The popup may inject this file again if the declarative content script has not
// run yet (e.g. the extension was just reloaded), so guard against double
// registration of the message listener.
const FLAG = '__linkedinProfileToMarkdownLoaded';

if (!(window as unknown as Record<string, boolean>)[FLAG]) {
  (window as unknown as Record<string, boolean>)[FLAG] = true;

  chrome.runtime.onMessage.addListener(
    (message: ScrapeRequest, _sender, sendResponse: (r: ScrapeResponse) => void) => {
      if (message?.type !== 'SCRAPE_PROFILE') return undefined;

      scrapeProfile()
        .then((data) => sendResponse({ ok: true, data }))
        .catch((error: unknown) =>
          sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }),
        );

      return true; // keep the message channel open for the async response
    },
  );
}
