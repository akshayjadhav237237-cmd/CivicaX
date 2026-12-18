import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import fs from 'fs'

// Fills in the service worker's file list after a build, so every screen opens offline after the
// first visit. The 3D landing scene is left out: it is large and not needed in an emergency.
function civicaxServiceWorker() {
  let outDir
  let files = []
  return {
    name: 'civicax-service-worker',
    apply: 'build',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir) },
    generateBundle(_options, bundle) {
      files = Object.keys(bundle).filter((f) => /\.(js|css)$/.test(f) && !/HeroValley/.test(f))
    },
    closeBundle() {
      const sw = path.join(outDir, 'sw.js')
      if (!fs.existsSync(sw)) return
      const buildId = Date.now().toString(36)
      const out = fs.readFileSync(sw, 'utf8')
        .replace("const BUILD_ID = 'dev';", `const BUILD_ID = '${buildId}';`)
        .replace('const PRECACHE = [];', `const PRECACHE = ${JSON.stringify(files.sort())};`)
      fs.writeFileSync(sw, out)
    },
  }
}

// VITE_BASE lets the same build be served from a sub-path (e.g. GitHub Pages: /CivicaX/)
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react(), tailwindcss(), civicaxServiceWorker()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: true },
      '/uploads': { target: 'http://localhost:3001', changeOrigin: true },
      '/socket.io': { target: 'http://localhost:3001', changeOrigin: true, ws: true },
    },
  },
})
