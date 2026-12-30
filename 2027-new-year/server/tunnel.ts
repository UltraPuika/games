/**
 * Cloudflare quick tunnel: a temporary public https address for players who are not on
 * the same network. No account is needed; the address changes on every start.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const ASSETS: Partial<Record<string, string>> = {
  'win32-x64': 'cloudflared-windows-amd64.exe',
  'win32-arm64': 'cloudflared-windows-amd64.exe',
  'linux-x64': 'cloudflared-linux-amd64',
  'linux-arm64': 'cloudflared-linux-arm64',
}

/** Downloads Cloudflare's official binary once and checks it against the published hash. */
export const ensureCloudflared = async (directory: string): Promise<string> => {
  const file = join(directory, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared')
  if (existsSync(file)) return file
  const name = ASSETS[`${process.platform}-${process.arch}`]
  // Other systems (such as macOS) need cloudflared installed separately.
  if (!name) return 'cloudflared'
  console.log('Lejupielādē cloudflared (vienu reizi, ap 60 MB)…')
  const release = await fetch('https://api.github.com/repos/cloudflare/cloudflared/releases/latest', {
    headers: { 'User-Agent': 'game-night' },
  })
  if (!release.ok) throw new Error(`GitHub atbildēja ${release.status}`)
  const asset = ((await release.json()) as { assets: { name: string; browser_download_url: string; digest?: string }[] }).assets.find(
    (a) => a.name === name,
  )
  if (!asset?.digest?.startsWith('sha256:')) throw new Error('Nav atrasts cloudflared fails ar kontrolsummu.')
  const data = Buffer.from(await (await fetch(asset.browser_download_url)).arrayBuffer())
  if (createHash('sha256').update(data).digest('hex') !== asset.digest.slice(7)) throw new Error('cloudflared kontrolsumma nesakrīt.')
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, data, { mode: 0o755 })
  return file
}

export const startTunnel = (binary: string, port: number, onUrl: (url: string) => void, onExit: () => void) => {
  const child = spawn(binary, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'pipe', 'pipe'] })
  let found = false
  let log = ''
  const read = (chunk: Buffer) => {
    if (found) return
    log = (log + chunk.toString()).slice(-4000)
    const url = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(log)?.[0]
    if (url) {
      found = true
      onUrl(url)
    }
  }
  child.stdout.on('data', read)
  child.stderr.on('data', read)
  child.on('error', (error) => console.error('Neizdevās palaist cloudflared:', error.message))
  child.on('close', () => {
    if (!found) console.error(`Tunelis netika izveidots.\n${log.slice(-800)}`)
    onExit()
  })
  return child
}
