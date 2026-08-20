import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

const { saveFiles, DOWNLOAD_ROOT } = await import('../src/lib/download.ts');

const FILES = [
  { name: 'README.md', content: '# index\n', summary: '' },
  { name: 'profile.md', content: '# profile\n', summary: '' },
  { name: 'experience.md', content: '# experience\n', summary: '' },
  { name: 'profile.json', content: '{}\n', summary: '' },
];

/**
 * Stands in for chrome.downloads. Downloads finish *before* download() resolves,
 * which is what happens with files this small — the bug this guards against was
 * waiting for a completion event that had already fired.
 */
function fakeChrome({ interrupt = [] } = {}) {
  const items = new Map();
  const requests = [];
  let nextId = 1;

  return {
    requests,
    items,
    downloads: {
      async download(options) {
        const id = nextId++;
        requests.push(options);
        const failed = interrupt.includes(options.filename.split('/').pop());
        // Terminal state reached before the caller ever sees the id.
        items.set(id, {
          id,
          state: failed ? 'interrupted' : 'complete',
          error: failed ? 'FILE_ACCESS_DENIED' : undefined,
          filename: options.filename,
        });
        return id;
      },
      async search({ id }) {
        const item = items.get(id);
        return item ? [item] : [];
      },
    },
  };
}

const urls = [];

beforeEach(() => {
  urls.length = 0;
  globalThis.Blob = class Blob {
    constructor(parts) {
      this.parts = parts;
    }
  };
  globalThis.URL = {
    createObjectURL: (blob) => {
      const url = `blob:fake/${urls.length}`;
      urls.push({ url, blob, revoked: false });
      return url;
    },
    revokeObjectURL: (url) => {
      const entry = urls.find((u) => u.url === url);
      if (entry) entry.revoked = true;
    },
  };
});

describe('saveFiles', () => {
  it('writes every file, not just the first', async () => {
    globalThis.chrome = fakeChrome();

    const result = await saveFiles('ada-lovelace', FILES);

    assert.deepEqual(result.failures, []);
    assert.equal(result.directory, `${DOWNLOAD_ROOT}/ada-lovelace`);
    assert.deepEqual(
      globalThis.chrome.requests.map((r) => r.filename),
      FILES.map((f) => `${DOWNLOAD_ROOT}/ada-lovelace/${f.name}`),
    );
  });

  it('hands all downloads to Chrome before awaiting any of them', async () => {
    globalThis.chrome = fakeChrome();

    // If the popup is torn down after the first file, everything queued in this
    // same tick still lands — so the queueing must not be interleaved with waits.
    const pending = saveFiles('ada-lovelace', FILES);
    await Promise.resolve();
    assert.equal(globalThis.chrome.requests.length, FILES.length);

    await pending;
  });

  it('overwrites a previous export instead of uniquifying', async () => {
    globalThis.chrome = fakeChrome();
    await saveFiles('ada-lovelace', FILES);

    for (const request of globalThis.chrome.requests) {
      assert.equal(request.conflictAction, 'overwrite');
      assert.equal(request.saveAs, false);
    }
  });

  it('reports the files that failed and keeps the rest', async () => {
    globalThis.chrome = fakeChrome({ interrupt: ['experience.md'] });

    const result = await saveFiles('ada-lovelace', FILES);

    assert.deepEqual(result.failures, ['experience.md: FILE_ACCESS_DENIED']);
    assert.equal(globalThis.chrome.requests.length, FILES.length);
  });

  it('releases every blob URL it creates', async () => {
    globalThis.chrome = fakeChrome({ interrupt: ['profile.json'] });
    await saveFiles('ada-lovelace', FILES);

    assert.equal(urls.length, FILES.length);
    assert.ok(
      urls.every((u) => u.revoked),
      'a blob URL was left dangling',
    );
  });
});
