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

// Public pages get their own HTML file with the right title, description and links, so GitHub Pages
// answers 200 (not the SPA's 404) and search engines and link previews see the real page.
const SITE_NAME = 'CivicaX'
const PUBLIC_PAGES = [
  { path: '/', title: 'CivicaX — Flood warnings for the Kedarnath–Mandakini valley', description: 'Free street-level flood warnings for the Kedarnath–Mandakini valley in Uttarakhand: live river risk for each stretch of the valley, the nearest safe shelter, an SOS button and civic reports. In English and Hindi.', sitemap: true },
  { path: '/how-it-works', title: 'How the flood forecast works · CivicaX', description: 'How CivicaX turns satellite rainfall, soil moisture and river shape into a flood score for each zone of the Kedarnath–Mandakini valley, and what it cannot do.', sitemap: true },
  { path: '/about', title: 'About · CivicaX', description: 'CivicaX is an independent flood early-warning and civic help app for the Kedarnath–Mandakini valley in Uttarakhand. Who it is for, what is live and what is sample data.', sitemap: true },
  { path: '/privacy', title: 'Privacy · CivicaX', description: 'What CivicaX collects, why, who can see it, and how to delete your account.', sitemap: true },
  { path: '/login', title: 'Sign in · CivicaX', description: 'Sign in to CivicaX to see live flood risk for your area, send an SOS and report problems.' },
  { path: '/register', title: 'Create an account · CivicaX', description: 'Create a free CivicaX account for flood warnings in the Kedarnath–Mandakini valley.' },
]
const pagePath = (p) => (p === '/' ? '' : `${p.slice(1)}/`)
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function seoHead(page, { site, base }) {
  const url = site ? `${site}${base}${pagePath(page.path)}` : ''
  const image = site ? `${site}${base}og-image.png` : `${base}og-image.png`
  const tags = [
    `<title>${esc(page.title)}</title>`,
    `<meta name="description" content="${esc(page.description)}" />`,
    url && `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:title" content="${esc(page.title)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    url && `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="CivicaX dashboard showing flood risk for five zones of the Mandakini valley" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:locale:alternate" content="hi_IN" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ]
  if (page.path === '/') {
    tags.push(`<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: SITE_NAME,
      url: url || undefined,
      description: page.description,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Any (web browser)',
      inLanguage: ['en', 'hi'],
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
      areaServed: { '@type': 'Place', name: 'Kedarnath–Mandakini valley, Rudraprayag district, Uttarakhand, India' },
    })}</script>`)
  }
  return tags.filter(Boolean).join('\n    ')
}

function civicaxSeo() {
  let outDir, base
  const site = (process.env.VITE_SITE_URL || '').replace(/\/+$/, '')
  const SEO = /<!-- seo -->[\s\S]*?<!-- \/seo -->/
  return {
    name: 'civicax-seo',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir); base = config.base },
    transformIndexHtml(html) {
      return html.replace(SEO, `<!-- seo -->\n    ${seoHead(PUBLIC_PAGES[0], { site, base })}\n    <!-- /seo -->`)
    },
    closeBundle() {
      const index = path.join(outDir, 'index.html')
      if (!fs.existsSync(index)) return
      const html = fs.readFileSync(index, 'utf8')
      for (const page of PUBLIC_PAGES.slice(1)) {
        const dir = path.join(outDir, page.path.slice(1))
        fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(path.join(dir, 'index.html'), html.replace(SEO, `<!-- seo -->\n    ${seoHead(page, { site, base })}\n    <!-- /seo -->`))
      }
      if (!site) return
      const today = new Date().toISOString().slice(0, 10)
      const urls = PUBLIC_PAGES.filter((p) => p.sitemap).map((p) => `  <url><loc>${site}${base}${pagePath(p.path)}</loc><lastmod>${today}</lastmod></url>`)
      fs.writeFileSync(path.join(outDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`)
      fs.writeFileSync(path.join(outDir, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${site}${base}sitemap.xml\n`)
    },
  }
}

// VITE_BASE lets the same build be served from a sub-path (e.g. GitHub Pages: /CivicaX/)
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react(), tailwindcss(), civicaxServiceWorker(), civicaxSeo()],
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
