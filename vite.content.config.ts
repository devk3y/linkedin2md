import { defineConfig } from 'vite';

// Build #2: the content script. MV3 content scripts are not ES modules, so this
// one is bundled as a single self-executing file and appended to dist/.
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: 'src/content/index.ts',
      name: 'LinkedInProfileScraper',
      formats: ['iife'],
      fileName: () => 'content.js',
    },
  },
});
