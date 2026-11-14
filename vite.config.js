import { defineConfig } from 'vite';

// The instrument is a single self-contained index.html (no imports, no build step needed).
// Vite is here for a local dev server with HTTPS-free localhost, which is enough for Web Audio and MediaRecorder.
export default defineConfig({
  server: { port: 5174, strictPort: false },
});
