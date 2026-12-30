/**
 * Game-night server: serves the built app and runs the show on one port.
 * With --online it also opens a public tunnel for players on other networks.
 */
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'
import { createApp, lanAddresses } from './app.ts'
import { ensureCloudflared, startTunnel } from './tunnel.ts'

const project = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(project, 'dist')
const practice = process.argv.includes('--practice')
const port = Number(process.env.PORT) || (practice ? 4174 : 4173)
const online = process.argv.includes('--online')

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}

if (!existsSync(join(dist, 'index.html'))) {
  console.error('Vispirms izveido lietotni: npm run build')
  process.exit(1)
}

const app = createApp({ contentDir: join(project, 'content'), dataDir: join(project, practice ? 'data-practice' : 'data'), port, practice })

const serve = (internet: boolean): Server => {
  const server = createServer((req, res) => {
    if (app.handle(req, res, internet)) return
    let path: string
    try {
      path = resolve(dist, `.${decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)}`)
    } catch {
      return void res.writeHead(400).end()
    }
    if (path !== dist && !path.startsWith(dist + sep)) return void res.writeHead(403).end()
    const file = existsSync(path) && statSync(path).isFile() ? path : join(dist, 'index.html')
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' })
    createReadStream(file).pipe(res)
  })
  server.on('upgrade', (req, socket, head) => {
    if (!app.upgrade(req, socket, head)) socket.destroy()
  })
  return server
}

const printHost = async (base: string) => {
  const host = `${base}/#/host`
  console.log(`\nVadītāja telefons:        ${host}    PIN: ${app.pin}`)
  console.log(`Spēlētāju telefoni:       ${base}/#/play`)
  console.log('\nNoskenē ar VADĪTĀJA telefonu (pirms logs ir uz TV):')
  console.log(await QRCode.toString(`${host}?pin=${app.pin}`, { type: 'terminal', small: true }))
}

const openTunnel = async () => {
  // A separate loopback-only port, so that tunnel traffic can never pass as this PC.
  const server = serve(true)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const binary = await ensureCloudflared(join(project, 'tools'))
  console.log('Veido interneta saiti…')
  const child = startTunnel(
    binary,
    (server.address() as AddressInfo).port,
    (url) => {
      app.setPublicUrl(url)
      console.log('\nInterneta režīms: der jebkurš tīkls, arī mobilie dati. Saite var sākt darboties pēc dažām sekundēm.')
      void printHost(url)
    },
    () => {
      app.setPublicUrl('')
      console.error('Interneta saite ir aizvērta. Palaid serveri no jauna.')
    },
  )
  process.on('exit', () => child.kill())
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const) process.on(signal, () => process.exit(0))
}

serve(false).listen(port, '0.0.0.0', async () => {
  if (practice) console.log('\nIzmēģinājuma spēle — 3 jautājumi katrā spēlē.')
  console.log(`\nTV ekrāns (šajā datorā):  http://localhost:${port}/`)
  if (online) {
    return openTunnel().catch((error) => console.error('Interneta režīms neizdevās:', (error as Error).message))
  }
  const addresses = lanAddresses()
  if (!addresses.length) return console.log(`Nav tīkla. Vadītāja panelis šajā datorā: http://localhost:${port}/#/host`)
  await printHost(`http://${addresses[0]}:${port}`)
  if (addresses.length > 1) console.log(`Ja neveras, izmēģini arī: ${addresses.slice(1).join(', ')}`)
  console.log('Ja Windows jautā par ugunsmūri, atļauj piekļuvi privātajos tīklos.')
  console.log('Spēlētāji nav vienā Wi-Fi? Palaid: npm run start:online\n')
})
