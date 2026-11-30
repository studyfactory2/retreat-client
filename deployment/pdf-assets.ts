import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';

// Keep Korean CMaps, fallback fonts and image decoders on our own origin. The
// versioned path also prevents mixing support files from different PDF.js builds.
export function pdfAssetsPlugin(): Plugin {
  const require = createRequire(import.meta.url);
  const root = dirname(require.resolve('pdfjs-dist/package.json'));
  const { version } = JSON.parse(
    readFileSync(resolve(root, 'package.json'), 'utf8'),
  ) as { version: string };
  const files = new Map<string, string>();
  // Nginx's standard MIME table recognizes .js, but not necessarily .mjs.
  // Preserve the module's contents/exports while giving it a portable JS URL.
  files.set(
    `assets/pdfjs-${version}/pdf.worker.min.js`,
    resolve(root, 'legacy/build/pdf.worker.min.mjs'),
  );
  files.set(`assets/pdfjs-${version}/LICENSE`, resolve(root, 'LICENSE'));
  for (const directory of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
    for (const name of readdirSync(resolve(root, directory))) {
      if (name.startsWith('quickjs')) continue; // No PDF scripting in this reader.
      files.set(
        `assets/pdfjs-${version}/${directory}/${name}`,
        resolve(root, directory, name),
      );
    }
  }
  return {
    name: 'retreat-pdf-support-assets',
    generateBundle() {
      for (const [fileName, path] of files) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(path) });
      }
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(
          request.url ?? '/',
          'http://localhost',
        ).pathname.slice(1);
        const path = files.get(pathname);
        if (!path) return next();
        response.setHeader(
          'Content-Type',
          pathname.endsWith('.wasm')
            ? 'application/wasm'
            : pathname.endsWith('.js')
              ? 'text/javascript'
              : 'application/octet-stream',
        );
        response.end(readFileSync(path));
      });
    },
  };
}
