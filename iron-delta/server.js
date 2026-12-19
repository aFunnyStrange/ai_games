import { spawn } from 'node:child_process'
import http from 'node:http'
import os from 'node:os'
import fs from 'node:fs'
import { WebSocketServer } from 'ws'
import QRCode from 'qrcode'
import { Match } from './match.js'
import { clamp, fleet, maxLead } from './public/shared.js'
const port = Number(process.env.PORT || 8787)
const networks = Object.entries(os.networkInterfaces()).flatMap(([name, ips]) =>
  ips.filter((i) => !i.internal && i.family === 'IPv4').map((i) => ({ name, ip: i.address })),
)
const ip = networks.find((i) => /WLAN|Wi-Fi|无线/i.test(i.name))?.ip || networks[0]?.ip || 'localhost'
const url = 'http://' + ip + ':' + port
const qr = await QRCode.toDataURL(url, { margin: 2 })
const game = new Match()
const server = http.createServer((req, res) => {
  const path = req.url.split('?')[0]
  res.setHeader('Cache-Control', 'no-store')
  if (path === '/status' && ['127.0.0.1', '::1'].includes(req.socket.remoteAddress))
    return res.end(
      JSON.stringify({
        url,
        clients: [...wss.clients].map((c) => [c.ip, c.p?.name, c.p?.k, c.p?.variant, c.p?.lock, c.fps]),
        time: game.time,
      }),
    )
  if (path === '/join') return res.end(JSON.stringify({ url, qr }))
  const file = {
    '/': 'public/index.html',
    '/game.js': 'public/game.js',
    '/shared.js': 'public/shared.js',
    '/style.css': 'public/style.css',
    '/three.js': 'node_modules/three/build/three.module.js',
  }[path]
  if (!file || !fs.existsSync(file)) {
    res.writeHead(404)
    return res.end()
  }
  res.setHeader(
    'Content-Type',
    { js: 'text/javascript', css: 'text/css', html: 'text/html' }[file.split('.').pop()] + '; charset=utf-8',
  )
  fs.createReadStream(file).pipe(res)
})
const wss = new WebSocketServer({
  server,
  maxPayload: 1024,
  verifyClient: ({ req, origin }) => origin === 'http://' + req.headers.host,
})
function mode() {
  const message = JSON.stringify({ mode: game.heroes().length ? game.size : 0 })
  for (const c of wss.clients) if (c.readyState === 1 && !c.p) c.send(message)
}
function leave(c) {
  if (!c.p) return
  game.players = game.players.filter((b) => b !== c.p)
  c.p = null
  if (!game.heroes().some((b) => !b.bot)) Object.assign(game, new Match())
  else game.balance()
  mode()
}
wss.on('connection', (c, req) => {
  mode()
  c.ip = req.socket.remoteAddress
  c.alive = true
  c.on('pong', () => (c.alive = true))
  c.on('error', () => c.terminate())
  c.on('close', () => leave(c))
  c.on('message', (data) => {
    let u
    try {
      u = JSON.parse(data)
    } catch {
      return
    }
    if (!u || typeof u !== 'object') return
    if (u.leave) return leave(c)
    if (u.fps !== undefined) c.fps = Number(u.fps)
    if (Number.isInteger(u.join) && u.join >= 0 && u.join < 4 && !c.p) {
      if (!game.heroes().length) Object.assign(game, new Match(u.size === 5 ? 5 : 3))
      if (game.heroes().filter((b) => !b.bot).length >= game.size * 2) return c.send('{"full":true}')
      c.p = game.add(
        String(u.name || '车长').slice(0, 10),
        u.join,
        false,
        undefined,
        Number.isInteger(u.variant) && fleet[u.join][u.variant] ? u.variant : 0,
        u.skill === 1 ? 1 : 0,
      )
      game.balance()
      mode()
      c.send(JSON.stringify({ id: c.p.id, team: c.p.team, size: game.size }))
    } else if (c.p) {
      const n = (k) => (Number.isFinite(u[k]) ? u[k] : 0)
      const old = c.p.input
      c.p.input = {
        x: clamp(n('x'), -1, 1),
        z: clamp(n('z'), -1, 1),
        a: n('a'),
        range: clamp(n('range'), 4, 68),
        lock: n('lock'),
        fire: !!u.fire,
        lead: n('lead'),
        release:
          old.release ??
          (u.release === true ? { lead: clamp(n('lead'), -maxLead, maxLead), lock: n('lock') } : null),
        repair: old.repair || !!u.repair,
        ability: old.ability || !!u.ability,
        special: old.special || !!u.special,
      }
      c.last = Date.now()
    }
  })
})
setInterval(() => {
  for (const c of wss.clients) {
    if (!c.alive) c.terminate()
    else {
      c.alive = false
      c.ping()
    }
  }
}, 6000)
let tick = 0
setInterval(() => {
  if (!game.heroes().length) return
  for (const c of wss.clients) if (c.p && Date.now() - c.last > 600) c.p.input = {}
  game.step(1 / 40)
  if (++tick % 2) return
  const states = []
  for (const c of wss.clients)
    if (c.p && c.readyState === 1 && c.bufferedAmount < 64000)
      c.send((states[c.p.team] ??= game.snapshot(c.p.team)))
  game.fx = []
}, 25)
function openGame() {
  if (process.argv.includes('--open') && process.platform === 'win32')
    spawn('explorer.exe', ['http://localhost:' + port], { windowsHide: true })
}
server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') throw err
  console.log('Port ' + port + ' is already in use.')
  openGame()
  process.exitCode = 1
  process.exit(1)
})
server.listen(port, '0.0.0.0', () => {
  console.log('IRON DELTA  ' + url)
  openGame()
})
