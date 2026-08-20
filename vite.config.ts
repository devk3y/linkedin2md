import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Build #1: the React popup (ES modules + HTML entry) and everything in public/
// (manifest.json + generated icons) into dist/.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: { popup: 'index.html' },
      output: {
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
