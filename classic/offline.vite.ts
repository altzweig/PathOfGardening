// Offline-App (29.11.2026): /classic/ installs as an app on the phone and runs without internet.
// After the build this plugin lists every file in dist/ and writes
//  - sw.js: service worker that caches ALL files on the first visit (versioned cache, old ones removed)
//  - manifest.webmanifest: "Zum Startbildschirm" / install as app (fullscreen, own icon)
//  - version.json: build number + date (also shown in Optionen > Credits)
// The build number is baked into the game via __BUILD__ (vite define), see src/offline.ts.
import type { Plugin } from 'vite';
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const sh = (c: string) => { try { return execSync(c, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };

/** build number = commit count of the repo (CI checks out with full history), plus short hash and date */
export function buildInfo() {
  const n = sh('git rev-list --count HEAD') || '0';
  const sha = sh('git rev-parse --short HEAD') || 'lokal';
  const d = new Date();
  const date = `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`;
  return { build: n, sha, date };
}

/** files that are not needed to play (developer previews) still get cached: they are small and share the chunks */
const SKIP = /(^|\/)(sw\.js|\.DS_Store)$|\.map$|\.zip$/;

export function offlineApp(info: ReturnType<typeof buildInfo>, fontCss: string[]): Plugin {
  let outDir = 'dist', root = '.';
  return {
    name: 'pog-offline-app',
    apply: 'build',
    configResolved(c) { root = c.root; outDir = path.resolve(c.root, c.build.outDir); },
    closeBundle() {
      const manifest = {
        name: 'PathOfGardening', short_name: 'Gardening', lang: 'de',
        start_url: './', scope: './', display: 'fullscreen', orientation: 'any',
        background_color: '#000000', theme_color: '#000000',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      };
      fs.writeFileSync(path.join(outDir, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));
      fs.writeFileSync(path.join(outDir, 'version.json'), JSON.stringify(info));

      const files: string[] = [];
      const walk = (d: string, rel: string) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          const r = rel + e.name;
          if (e.isDirectory()) walk(path.join(d, e.name), r + '/');
          else if (!SKIP.test(r)) files.push(r);
        }
      };
      walk(outDir, '');
      files.sort();
      // the cache name changes whenever any file changes -> a new deploy is fetched again completely
      const h = crypto.createHash('sha256');
      let bytes = 0;
      const hashes: Record<string, string> = {};
      for (const f of files) {
        const b = fs.readFileSync(path.join(outDir, f)); bytes += b.length; h.update(f).update(b);
        hashes[f] = crypto.createHash('sha256').update(b).digest('hex').slice(0, 16);
      }
      const version = `${info.build}-${h.digest('hex').slice(0, 10)}`;
      const sw = fs.readFileSync(path.join(root, 'sw.template.js'), 'utf8')
        .replace('__VERSION__', JSON.stringify(version))
        .replace('__BUILD__', JSON.stringify(info))
        .replace('__FILES__', JSON.stringify(hashes))
        .replace('__FONTS__', JSON.stringify(fontCss));
      fs.writeFileSync(path.join(outDir, 'sw.js'), sw);
      console.log(`offline app: ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB, cache ${version}`);
    },
  };
}
