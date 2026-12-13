import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Public site origin, e.g. https://dotori-4cut.example.workers.dev
// Set it as a build variable in Cloudflare. Without it, canonical/og:url and
// sitemap.xml are skipped rather than pointing at a wrong address.
const SITE_URL = process.env.SITE_URL?.replace(/\/+$/, '') ?? ''

function seo(): Plugin {
  return {
    name: 'seo',
    transformIndexHtml(html) {
      const ogImage = `${SITE_URL}/og-image.png`
      let out = html.replaceAll('%OG_IMAGE%', ogImage)
      if (SITE_URL) {
        out = out.replace(
          '<meta property="og:type"',
          `<link rel="canonical" href="${SITE_URL}/" />\n    <meta property="og:url" content="${SITE_URL}/" />\n    <meta property="og:type"`,
        )
      }
      return out
    },
    generateBundle() {
      const robots = ['User-agent: *', 'Allow: /']
      if (SITE_URL) {
        robots.push(`Sitemap: ${SITE_URL}/sitemap.xml`)
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE_URL}/</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>
</urlset>
`,
        })
      }
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots.join('\n') + '\n' })
    },
  }
}

// onnxruntime-web (via transformers.js) points at its 26 MB wasm with new URL(), so
// Vite copies it into dist. transformers.js loads it from jsDelivr at runtime instead,
// and Cloudflare rejects any asset over 25 MiB, so drop the unused copy.
function dropOrtWasm(): Plugin {
  return {
    name: 'drop-ort-wasm',
    generateBundle(_, bundle) {
      for (const name of Object.keys(bundle)) if (/ort-wasm.*\.wasm$/.test(name)) delete bundle[name]
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), seo(), dropOrtWasm()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
})
