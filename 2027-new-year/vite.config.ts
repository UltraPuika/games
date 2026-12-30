import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { createApp } from './server/app.ts'
import type { Pack } from './src/domain/types.ts'

const game = (): Plugin => ({
  name: 'game-night-server',
  configureServer(server) {
    // Vitest also loads this config; tests create their own servers.
    // The website build has no server: the TV's tab runs the game.
    if (process.env.VITEST || server.config.mode === 'pages') return
    const app = createApp({ contentDir: 'content', dataDir: 'data' })
    console.log(`Vadītāja PIN: ${app.pin}`)
    server.middlewares.use((req, res, next) => {
      if (!app.handle(req, res)) next()
    })
    // Other upgrades belong to Vite's hot reload.
    server.httpServer?.on('upgrade', (req, socket, head) => app.upgrade(req, socket, head))
  },
})

/** The website has no server, so it publishes the pack and its pictures, answers included. */
const pagesContent = (): Plugin => ({
  name: 'pages-content',
  generateBundle() {
    const source = readFileSync('content/pack.json', 'utf8')
    this.emitFile({ type: 'asset', fileName: 'content/pack.json', source })
    for (const { image } of (JSON.parse(source) as Pack).mystery) {
      const file = `content/media/${basename(image)}`
      this.emitFile({ type: 'asset', fileName: file, source: readFileSync(file) })
    }
  },
})

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), game(), ...(mode === 'pages' ? [pagesContent()] : [])],
  // Relative paths, as GitHub Pages serves the site from a subfolder.
  ...(mode === 'pages' ? { base: './', build: { outDir: 'dist-pages' } } : {}),
  // The pack and saved games hold every answer: they are never served as files.
  server: { fs: { deny: ['.env', '.env.*', '**/content/**', '**/data/**'] } },
}))
