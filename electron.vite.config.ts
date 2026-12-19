import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

/** React's live reload needs an inline script, which the packaged app forbids. */
const devCsp = {
  name: 'dev-csp',
  apply: 'serve' as const,
  transformIndexHtml: (html: string) => html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"),
}

export default defineConfig({
  main: {},
  preload: {
    build: {
      rollupOptions: {
        input: { dm: resolve('src/preload/dm.ts'), tv: resolve('src/preload/tv.ts'), print: resolve('src/preload/print.ts') },
        // Sandboxed preloads must be CommonJS.
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    root: 'src/windows',
    plugins: [react(), devCsp],
    build: {
      rollupOptions: {
        input: { dm: resolve('src/windows/dm/index.html'), tv: resolve('src/windows/tv/index.html'), print: resolve('src/windows/print/index.html') },
      },
    },
  },
})
