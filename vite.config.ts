import { createHash } from 'node:crypto'
import { execSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { markdown } from './plugins/markdown'

// Short content hash of the CV, appended to its URL so a replaced PDF is never
// served from a stale cache.
const cvVersion = createHash('md5')
  .update(readFileSync(new URL('./public/cv/firhan-ramadhani-cv.pdf', import.meta.url)))
  .digest('hex')
  .slice(0, 8)

// Every content/{projects,experience}/<slug>.md becomes a /work/<slug> page.
const detailPages = ['projects', 'experience'].flatMap((dir) =>
  readdirSync(new URL(`./src/content/${dir}`, import.meta.url))
    .filter((file) => file.endsWith('.md'))
    .map((file) => ({
      path: `/work/${file.replace(/\.md$/, '')}`,
      sources: [`src/content/${dir}/${file}`],
    })),
)
const detailPaths = detailPages.map((page) => page.path)

const SITE_URL = 'https://firhan.id'

// Each page lists its template plus the content data it renders, so editing an
// experience or project entry also moves that page's <lastmod>.
const sitemapPages = [
  {
    path: '/',
    sources: ['src/pages/Home.vue', 'src/content/experience.ts', 'src/content/projects.ts'],
  },
  { path: '/about', sources: ['src/pages/About.vue', 'src/content/experience.ts'] },
  {
    path: '/work',
    sources: ['src/pages/Work.vue', 'src/content/experience.ts', 'src/content/projects.ts'],
  },
  ...detailPages,
  // /writing is noindex until it has content, so it stays out of the sitemap.
]

// <lastmod> is the date of the newest commit touching any of the page's sources.
function lastModified(files: string[]) {
  const fallback = new Date().toISOString().slice(0, 10)
  try {
    return execSync(`git log -1 --format=%cs -- ${files.join(' ')}`, { encoding: 'utf8' }).trim() || fallback
  } catch {
    return fallback
  }
}

function buildSitemap() {
  const urls = sitemapPages
    .map(
      ({ path, sources }) =>
        `  <url>\n    <loc>${SITE_URL}${path}</loc>\n    <lastmod>${lastModified(sources)}</lastmod>\n  </url>`,
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}

export default defineConfig({
  plugins: [vue(), markdown()],
  ssgOptions: {
    includedRoutes: (paths) => [...paths.filter((p) => !p.includes(':')), ...detailPaths],
    // Beasties preloads every @font-face file it finds, ignoring unicode-range,
    // so Cyrillic/Vietnamese/latin-ext subsets were fetched on every page and
    // competed with the LCP image. The inlined critical CSS already declares the
    // fonts, and the browser fetches only the subsets the page actually uses.
    beastiesOptions: { preloadFonts: false },
    onFinished() {
      writeFileSync(fileURLToPath(new URL('./dist/sitemap.xml', import.meta.url)), buildSitemap())
    },
  },
  define: {
    __CV_VERSION__: JSON.stringify(cvVersion),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
