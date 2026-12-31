import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const PROD_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' pt-thumb: pt-media: data: blob:",
  "media-src 'self' pt-media: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function productionCsp() {
  let isBuild = false;
  return {
    name: 'photelly-production-csp',
    configResolved(config: { command: string }) {
      isBuild = config.command === 'build';
    },
    transformIndexHtml(html: string) {
      if (!isBuild) return html;
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: PROD_CSP },
          injectTo: 'head-prepend' as const,
        },
      ];
    },
  };
}

export default defineConfig({
  plugins: [react(), productionCsp()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome130',
    sourcemap: false,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
