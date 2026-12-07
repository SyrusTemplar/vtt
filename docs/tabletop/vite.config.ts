import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const rootDir = import.meta.dirname;

function syncDir(srcDir: string, destDir: string): void {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, {recursive: true});
  fs.cpSync(srcDir, destDir, {recursive: true, force: true});
}

export default defineConfig(() => {
  return {
    base: './',
    build: {
      rolldownOptions: {
        output: {
          format: 'iife' as const,
          codeSplitting: false,
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      // Builds dist/ as classic IIFE (compatible with file:// double-click AND GitHub Pages)
      // and mirrors the pure static bundle into docs/.
      {
        name: 'github-pages-spa-entries',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(rootDir, 'dist');
          const indexHtml = path.join(distDir, 'index.html');
          if (!fs.existsSync(indexHtml)) return;

          // Rewrite ESM/crossorigin tags to classic defer script + stylesheet so file:// works without CORS errors
          let indexContent = fs.readFileSync(indexHtml, 'utf8');
          indexContent = indexContent
            .replace(/<script\s+type="module"\s+crossorigin\s+src="([^"]+)"\s*><\/script>/gi, '<script defer src="$1"></script>')
            .replace(/<script\s+type="module"\s+src="([^"]+)"\s*><\/script>/gi, '<script defer src="$1"></script>')
            .replace(/<link\s+rel="stylesheet"\s+crossorigin\s+href="([^"]+)"\s*\/?>/gi, '<link rel="stylesheet" href="$1">');

          fs.writeFileSync(indexHtml, indexContent, 'utf8');
          fs.writeFileSync(path.join(distDir, 'dm.html'), indexContent, 'utf8');

          // Redirect trailing /dm/ hits cleanly to dm.html before relative assets resolve
          const dmSlashFix =
            '<script>if(/\\/dm\\/$/i.test(location.pathname))location.replace(location.pathname.slice(0,-1)+".html"+location.search+location.hash);</script>';
          const html404 = indexContent.replace('<head>', `<head>\n    ${dmSlashFix}`);
          fs.writeFileSync(path.join(distDir, '404.html'), html404, 'utf8');

          // Mirror clean static build output into docs/ for zero-build local & GitHub Pages hosting
          const docsDir = path.resolve(rootDir, 'docs');
          fs.rmSync(docsDir, {recursive: true, force: true});
          fs.mkdirSync(docsDir, {recursive: true});
          for (const entry of ['index.html', 'dm.html', '404.html', '.nojekyll']) {
            const srcFile = path.join(distDir, entry);
            if (fs.existsSync(srcFile)) {
              fs.copyFileSync(srcFile, path.join(docsDir, entry));
            }
          }
          for (const folder of ['assets', 'images', 'maps']) {
            syncDir(path.join(distDir, folder), path.join(docsDir, folder));
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
