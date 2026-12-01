import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/**
 * Script policy for the built app.
 *
 * The head contains one classic inline script (the theme bootstrap, which has to
 * run before the first paint), so it needs a hash rather than a blanket
 * 'unsafe-inline'. Vite only adds its own inline preamble in dev, which is why
 * the dev server carries a looser policy in a header instead of this one.
 */
function scriptPolicy(inlineScripts: string[]): string {
  const hashes = inlineScripts.map(
    (code) => `'sha256-${createHash('sha256').update(code, 'utf8').digest('base64')}'`
  );
  return [...["'self'"], ...hashes].join(' ');
}

const COMMON_POLICY = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "media-src 'self'",
  // Blob workers stay allowed: libraries that bundle their work into a worker
  // would otherwise be blocked, and the scheme can only come from local code.
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  // The Steam Workshop pages live in a <webview>, whose guest is its own
  // session; these stay permissive so a guest is never blocked.
  'frame-src *',
  'child-src *',
].join('; ');

/** Adds the production Content-Security-Policy meta tag, hashing inline scripts. */
function cspPlugin(): Plugin {
  return {
    name: 'rimu-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inlineScripts = [
          ...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi),
        ].map((match) => match[1]);
        const policy = `${COMMON_POLICY}; connect-src 'self'; script-src ${scriptPolicy(
          inlineScripts
        )}`;
        return {
          html,
          tags: [
            {
              tag: 'meta',
              attrs: {
                'http-equiv': 'Content-Security-Policy',
                content: policy,
              },
              injectTo: 'head-prepend',
            },
          ],
        };
      },
    },
  };
}

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      cspPlugin(),
      // Copies src/assets into dist/ so relative asset URLs still resolve
      // in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      port: 5173,
      strictPort: true,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      headers: {
        // Dev needs 'unsafe-inline' because Vite's react refresh preamble is an
        // inline module script; the built app uses per-script hashes instead.
        'Content-Security-Policy': `${COMMON_POLICY}; connect-src 'self' ws://localhost:5173 http://localhost:5173; script-src 'self' 'unsafe-inline'`,
      },
    },
  };
});
