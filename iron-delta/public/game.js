import * as T from './three.js'
import {
  slideAngle,
  maxLead,
  skills,
  chargePerHit,
  fleet,
  spec,
  types,
  walls,
  clamp,
  delta,
  dist,
  ahead,
  visible,
  bearing,
} from './shared.js'
const $ = (id) => document.getElementById(id),
  touch =
    /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
if (!touch) $('app').classList.add('pc')
let W,
  H,
  variant = 0,
  ability = false,
  k = 0,
  size = 3,
  id = 0,
  team = 0,
  ps = [],
  shots = [],
  me,
  ws,
  yaw = 0,
  aim = 0,
  range = 32,
  lock = 0,
  fire = false,
  repair = false,
  special = false,
  moveX = 0,
  moveY = 0,
  keys = {},
  fps = 0,
  frames = 0,
  lastFPS = 0
const renderer = new T.WebGLRenderer({ canvas: $('world'), antialias: !touch, alpha: false })
const camera = new T.PerspectiveCamera(48, 2, 0.1, 180),
  scene = new T.Scene(),
  garage = new T.Group(),
  field = new T.Group()
scene.add(garage, field, new T.HemisphereLight(0xd9eeff, 0x808394, 1.68))
const light = new T.DirectionalLight(0xfff2d1, 2.85)
light.position.set(-30, 48, 18)
scene.add(light)
const rim = new T.DirectionalLight(0x90dfff, 2.25)
rim.position.set(-4, 3, 6)
garage.add(rim)
const keyLight = new T.PointLight(0xffcf91, 38, 12)
keyLight.position.set(3, 4, -3)
garage.add(keyLight)
const glow = new T.PointLight(0x3ddfff, 65, 15)
glow.position.set(-4, 3, 3)
garage.add(glow)
function resize() {
  W = $('app').clientWidth
  H = $('app').clientHeight
  renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.35 : 1.65))
  renderer.setSize(W, H, false)
  camera.aspect = W / H
  camera.updateProjectionMatrix()
}
new ResizeObserver(resize).observe($('app'))
resize()
const group = (parent) => {
  let o = new T.Group()
  parent.add(o)
  return o
}
const cube = new T.BoxGeometry(),
  cyl = new T.CylinderGeometry(1, 1, 1, 12),
  cone = new T.CylinderGeometry(0.25, 1, 1, 7),
  sphere = new T.SphereGeometry(1, 12, 8)
const mats = new Map()
function mesh(parent, geo, c, x, y, z, w, h, d) {
  if (!mats.has(c))
    mats.set(
      c,
      typeof c === 'number'
        ? new T.MeshStandardMaterial({ color: c, roughness: 0.68, metalness: 0.18 })
        : new T.MeshBasicMaterial({ color: c }),
    )
  const m = new T.Mesh(geo, mats.get(c))
  m.position.set(x, y, z)
  m.scale.set(w, h, d)
  parent.add(m)
  return m
}
const box = (p, ...args) => mesh(p, cube, ...args),
  disk = (p, c, x, y, z, r, h) => mesh(p, cyl, c, x, y, z, r, h, r)
const dark = 0x18252f,
  steel = 0x455764,
  white = 0xe1dcc8,
  blue = '#57eaff',
  red = '#ff5a42',
  gold = '#ffce56'
function tank(parent, k, accent, detail = false, v = 0) {
  const root = group(parent),
    body = group(root),
    gun = group(root),
    c = fleet[k][v].color,
    w = [1.5, 1.72, 1.27, 1.45][k] * [1, 1.08, 0.96, 1.045][v],
    l = (k === 2 ? 3.2 : 4) * [1, 0.98, 1.11, 1.05][v]

  box(body, dark, 0, 0.57, 0, w * 1.7, 0.73, l * 0.93)
  box(body, c, 0, 0.95, 0, w * 1.6, 0.58, l * 0.95)
  box(body, c, 0, 0.98, -l * 0.43, w * 1.5, 0.55, 0.72).rotation.x = -0.38
  for (let s of [-1, 1]) {
    box(body, dark, s * w * 0.83, 0.57, 0, 0.74, 1.02, l)
    box(body, c, s * w * 0.84, 1.1, 0.1, 0.79, 0.23, l * 0.94)
    box(body, accent, s * w * 0.84, 1.11, -l * 0.46, 0.5, 0.12, 0.15)
    box(body, red, s * w * 0.84, 1.02, l * 0.48, 0.43, 0.15, 0.14)
    box(body, white, s * w * 0.45, 1.27, -1.24, 0.15, 0.05, 0.8)
    if (detail) {
      for (let j = -2; j <= 2; j++) {
        const x = s * (w * 0.83 + 0.36)
        disk(body, steel, x, 0.55, j * 0.72, 0.34, 0.14).rotation.z = Math.PI / 2
        disk(body, dark, x + s * 0.07, 0.55, j * 0.72, 0.2, 0.18).rotation.z = Math.PI / 2
        box(body, c, x, 0.99, j * 0.74, 0.22, 0.3, 0.61)
      }
      for (let j = 0; j < 14; j++)
        box(body, steel, s * w * 0.83, 0.52, (j < 7 ? -1 : 1) * l * 0.5, 0.72, 0.06, 0.07).position.y =
          0.16 + (j % 7) * 0.126
      box(body, steel, s * 0.7, 1.32, 1.46, 0.5, 0.12, 0.58)
    }
  }
  disk(gun, steel, 0, 1.32, 0, 1, 0.24)
  box(gun, c, 0, 1.67, 0.12, w * 1.29, 0.75, k === 3 ? 2.4 : 1.83)
  for (let s of [-1, 1]) {
    box(gun, c, s * w * 0.6, 1.64, -0.22, 0.48, 0.64, 1.36).rotation.y = -s * 0.2
    box(gun, accent, s * w * 0.74, 1.7, 0.15, 0.06, 0.12, 0.74)
  }
  disk(gun, steel, 0.37, 2.09, 0.44, 0.38, 0.15)
  box(gun, dark, -0.4, 2.11, -0.3, 0.55, 0.23, 0.45)
  box(gun, accent, -0.4, 2.14, -0.54, 0.4, 0.1, 0.04)
  for (let s of (k === 2 && v !== 2) || (k === 0 && v === 1) || (k === 1 && v >= 2) || (k === 3 && v === 2)
    ? [-1, 1]
    : [0]) {
    const len = [2.7, 2.9, 1.75, 3.9][k] * [1, 0.86, 1.15, 1.04][v],
      r = [0.16, 0.25, 0.105, 0.21][k] * (v === 1 && k === 3 ? 1.6 : v === 2 && k === 0 ? 1.35 : 1),
      x = s * 0.36
    const barrel = group(gun)
    barrel.position.set(x, 1.7, -0.66)
    barrel.rotation.x = k === 3 ? 0.32 : 0
    disk(barrel, steel, 0, 0, -len / 2, r, len).rotation.x = Math.PI / 2
    disk(barrel, dark, 0, 0, -0.45, r * 1.64, 0.91).rotation.x = Math.PI / 2
    box(barrel, dark, 0, 0, -len, r * 2.6, r * 2.6, 0.58)
    box(barrel, accent, 0, 0, -len + 0.14, r * 2.7, r * 2.7, 0.07)
    disk(barrel, 0x05090b, 0, 0, -len - 0.3, r, 0.035).rotation.x = Math.PI / 2
  }
  if (detail) {
    box(gun, steel, -0.68, 2.55, 0.81, 0.035, 1.3, 0.035)
    for (let j = 0; j < 6; j++) box(body, dark, 0, 1.26, 1.15 + j * 0.12, 0.84, 0.06, 0.05)
  }
  for (let side of [-1, 1]) {
    const x = side * w * 0.86
    for (let j = 0; j < 5; j++) {
      const z = l * (j - 2) * 0.185
      box(body, j === 1 ? steel : c, x, 1.26, z, 0.79, 0.15, l * 0.16).rotation.z = -side * 0.14
      box(body, dark, x + side * 0.35, 1.14, z, 0.12, 0.22, l * 0.14)
      if (detail) box(body, white, x, 1.36, z, 0.08, 0.025, 0.11)
    }
    box(body, accent, x, 1.32, -l * 0.405, 0.62, 0.07, 0.095)
    box(gun, dark, side * w * 0.69, 1.89, 0.29, 0.32, 0.32, 1.23).rotation.y = side * 0.16
    box(gun, c, side * w * 0.51, 2, 0.16, 0.44, 0.17, 1.35).rotation.z = -side * 0.23
    box(gun, white, side * w * 0.48, 2.11, -0.22, 0.3, 0.025, 0.13)
    if (k === 1 || v === 1) {
      for (let n = 0; n < 3; n++)
        box(body, steel, side * (w + 0.18), 0.77, (n - 1) * 1.12, 0.34, 0.71, 1.04).rotation.z = side * 0.17
      box(gun, c, side * w * 0.79, 1.76, 0.38, 0.47, 0.68, 1.19).rotation.y = side * 0.24
    }
    if (k === 2 || v === 2) {
      box(body, dark, x, 1.41, 1.14, 0.64, 0.48, 0.8).rotation.x = -0.22
      box(body, accent, x, 1.45, 1.55, 0.42, 0.16, 0.08)
      box(gun, c, side * 0.91, 2.21, 0.69, 0.16, 0.68, 0.74).rotation.x = -0.44
    }
    if (k === 3 || v === 1) {
      box(gun, steel, side * 0.89, 2.13, 0.67, 0.6, 0.6, 1.1).rotation.x = 0.24
      for (let j of [-1, 1])
        disk(gun, dark, side * 0.89 + 0.135 * j, 2.25, 0.12, 0.12, 0.16).rotation.x = Math.PI / 2
    }
    box(body, steel, side * 0.34, 1.07, -l * 0.5, 0.41, 0.18, 0.19)
    box(body, '#ffeea0', side * 0.34, 1.09, -l * 0.5 - 0.11, 0.3, 0.1, 0.06)
  }
  for (let j = 0; j < 5; j++) box(gun, dark, -0.13, 2.06, 0.19 + j * 0.14, 0.46, 0.055, 0.08)
  disk(gun, c, 0.37, 2.19, 0.44, 0.29, 0.07)
  box(gun, steel, 0.49, 2.28, 0.39, 0.13, 0.12, 0.26)
  if (detail) {
    for (let j = 0; j < 9; j++) box(body, steel, 0, 0.68 + j * 0.054, -l * 0.5 - 0.02, 1.1, 0.026, 0.16)
    for (let j = 0; j < 6; j++) box(gun, steel, 0, 1.6 + j * 0.072, 1.09, 1.16, 0.034, 0.12)
  }
  if (!detail) {
    batch(body)
    batch(gun)
  }
  shadow(body, 5.3, 6.4)
  return { root, body, gun }
}
disk(garage, 0x152932, 0, -0.45, 0, 60, 0.5)
for (const [r, y, c] of [
  [5, -0.27, steel],
  [4.8, -0.21, dark],
  [4.23, -0.17, blue],
  [4.18, -0.12, 0x344c58],
  [3.55, -0.07, 0x192c38],
])
  disk(garage, c, 0, y, 0, r, 0.1)
for (let i = 0; i < 32; i++) {
  const a = (i * Math.PI) / 16,
    x = Math.sin(a),
    z = Math.cos(a)
  box(garage, 0x263e4b, x * 14, 3, z * 14, 2.69, 9, 1).rotation.y = a
  box(garage, i % 4 ? steel : blue, x * 13.4, 3, z * 13.4, 0.09, 8, 0.12).rotation.y = a
  box(garage, i % 4 ? steel : gold, x * 3.8, -0.045, z * 3.8, 0.1, 0.03, 0.36).rotation.y = a
}
for (let i = 0; i < 48; i++) {
  const a = (i * Math.PI) / 24,
    x = Math.sin(a),
    z = Math.cos(a)
  box(garage, steel, x * 6, -0.16, z * 6, 0.72, 0.14, 2.15).rotation.y = a
  box(garage, 0x162735, x * 10, 2, z * 10, 1.26, 5, 0.6).rotation.y = a
  box(garage, i % 3 === 0 ? blue : steel, x * 9.65, 1.44, z * 9.65, 1.14, 0.06, 0.12).rotation.y = a
  box(garage, dark, x * 9.6, 2, z * 9.6, 0.14, 6, 0.22).rotation.y = a
  if (i % 3 === 0) {
    box(garage, steel, x * 8.4, 2, z * 8.4, 0.56, 6, 0.9).rotation.y = a
    box(garage, '#caffff', x * 7.92, 2.2, z * 7.92, 0.23, 2.6, 0.12).rotation.y = a
    for (let j = 0; j < 3; j++)
      box(garage, gold, x * 7.92, 0.23 + j * 0.19, z * 7.92, 0.47, 0.085, 0.13).rotation.y = a
  }
}
let hero
const equipped = fleet.map((row) => row.map(() => 0))
function equip(n) {
  equipped[k][variant] = n
  const selected = skills[k][n]
  for (const [i, b] of [$('skillA'), $('skillB')].entries()) {
    b.textContent = skills[k][i].name
    b.setAttribute('aria-pressed', String(n === i))
    b.onclick = () => equip(i)
  }
  $('skillInfo').textContent = selected.info + ' · ' + selected.cd + 's 冷却'
}
function select(i, v = 0) {
  k = i
  variant = v
  equip(equipped[i][v])
  const t = fleet[i][v]
  $('variants').replaceChildren(
    ...fleet[i].map((a, n) => {
      let b = document.createElement('button')
      b.textContent = a.name + ' · ' + a.style
      b.className = v === n ? 'chosen' : ''
      b.onclick = () => select(i, n)
      return b
    }),
  )
  if (hero) garage.remove(hero.root)
  hero = tank(garage, k, blue, true, v)
  $('serial').textContent = 'UNIT  /  0' + (i + 1) + '      •      ' + t.role
  $('name').textContent = t.name
  $('stats').innerHTML = [
    ['装甲', t.hp],
    ['移速', t.v],
    ['伤害', t.d],
    ['转速', t.turn + '°'],
    ['装填', t.cd + 's'],
  ]
    .map(([a, b]) => '<div>' + a + '<b>' + b + '</b></div>')
    .join('')
  $('ult').textContent = t.ult
  $('detail').textContent = t.info + ' · 命中 +' + chargePerHit(t) + '%'
  Array.from($('choices').children).forEach((b, j) => b.classList.toggle('chosen', j === i))
}
types.forEach((t, i) => {
  let b = document.createElement('button')
  b.innerHTML = '<small>0' + (i + 1) + ' / ' + '× ' + fleet[i].length + '</small>' + t.role
  b.onclick = () => select(i)
  $('choices').appendChild(b)
})
$('nick').value = '车长' + Math.floor(Math.random() * 900 + 100)
$('guide').textContent = touch
  ? '左侧移动 · 右侧滑动瞄准 · 索敌切换目标 · 按住左右滑 · 松手开炮　｜　摧毁一座外塔后进攻核心'
  : 'WASD 移动　 鼠标转向 / 瞄准　 左键开火　 Q 索敌　 E 维修　 F 小技能　 R 大招　 Esc 释放鼠标　｜　摧毁一路外塔，再击破核心'
$('mode').onclick = () => {
  size = 8 - size
  $('mode').textContent = size + 'v' + size + ' · 双线推塔'
}
$('invite').onclick = async () => {
  let d = await (await fetch('/join')).json()
  $('qr').src = d.qr
  $('addr').textContent = d.url
  $('share').hidden = false
}
$('done').onclick = () => ($('share').hidden = true)
// Batch stationary scenery by geometry and paint.
// A single painted surface keeps the road markings and ground cover cheap on phones.
function terrain() {
  const c = document.createElement('canvas')
  c.width = c.height = 2048
  const g = c.getContext('2d')
  let seed = 71
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  g.scale(2048 / 98, 2048 / 98)
  g.translate(49, 49)
  g.fillStyle = '#748557'
  g.fillRect(-49, -49, 98, 98)
  for (let i = 0; i < 22000; i++) {
    const x = random() * 98 - 49,
      z = random() * 98 - 49,
      r = random() ** 5 * 2.6 + 0.04
    g.fillStyle = ['#39554125', '#cdb87532', '#203e3b20', '#ced37e22'][i % 4]
    g.beginPath()
    g.ellipse(x, z, r, r * 0.7, random() * 4, 0, 7)
    g.fill()
  }
  for (let i = 0; i < 2; i++) {
    g.rotate(Math.PI)
    g.fillStyle = '#444f50'
    g.fillRect(12, -49, 16, 98)
    for (let j = -48; j < 50; j += 4) {
      for (let n = 0; n < 4; n++) {
        g.fillStyle = n === 0 || n === 3 ? '#647375' : '#778282'
        g.fillRect(12 + n * 4 + 0.04, j + 0.04, 3.93, 3.93)
        g.fillStyle = '#4d5a5c'
        for (let t of [0.22, 3.78]) g.fillRect(12 + n * 4 + t, j + 0.2, 0.11, 0.11)
      }
      g.fillStyle = '#cbb472'
      g.fillRect(12.25, j, 0.22, 3.6)
      g.fillRect(27.5, j, 0.22, 3.6)
      g.fillStyle = '#3c484c'
      for (let t = 0; t < 8; t++) g.fillRect(12.75, j + 0.34 + t * 0.17, 1, 0.095)
      g.fillStyle = '#36444835'
      for (let t of [16, 18.5, 21.5, 24]) g.fillRect(t, j, 0.62, 4)
    }
    g.fillStyle = '#495b5b'
    g.fillRect(-12.1, 28, 24.2, 20)
    for (let j = -12; j < 12; j += 4)
      for (let z = 28; z < 48; z += 4) {
        g.fillStyle = '#798783'
        g.fillRect(j + 0.04, z + 0.04, 3.92, 3.92)
      }
    for (let x of [20, -20, 0]) {
      const z = x ? 22 : 40
      g.strokeStyle = '#d6c785'
      g.lineWidth = 0.22
      g.setLineDash([1, 0.25])
      g.beginPath()
      g.arc(x, z, 4.7, 0, 7)
      g.stroke()
      g.setLineDash([])
      g.fillStyle = '#46585a'
      g.beginPath()
      g.arc(x, z, 4.3, 0, 7)
      g.fill()
      g.fillStyle = '#e5e3bf88'
      g.font = 'bold 2px monospace'
      g.textAlign = 'center'
      g.fillText(x ? '0' + (x > 0 ? 1 : 2) : 'HQ', x, z - 5.5)
    }
    for (let x of [-20, 20])
      for (let z of [11, 12, 13, 30, 31]) {
        g.strokeStyle = '#e5e3bf99'
        g.lineWidth = 0.35
        g.beginPath()
        g.moveTo(x - 1.33, z)
        g.lineTo(x, z - 0.55)
        g.lineTo(x + 1.33, z)
        g.stroke()
      }
  }
  for (let o of walls) {
    g.fillStyle = '#1c353886'
    g.shadowColor = '#112626'
    g.shadowBlur = 20
    g.fillRect(o.x - o.w / 2 + 0.7, o.z - o.h / 2 - 0.5, o.w, o.h)
    g.shadowBlur = 0
  }
  const data = g.getImageData(0, 0, 2048, 2048)
  for (let i = 0; i < data.data.length; i += 4) {
    let f = (random() - 0.5) * 26
    for (let j = 0; j < 3; j++) data.data[i + j] += f
  }
  g.putImageData(data, 0, 0)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const ground = new T.Mesh(new T.PlaneGeometry(98, 98), new T.MeshStandardMaterial({ map }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  return ground
}
const ground = terrain()
const shadeCanvas = document.createElement('canvas')
shadeCanvas.width = shadeCanvas.height = 128
const brush = shadeCanvas.getContext('2d'),
  fade = brush.createRadialGradient(64, 64, 12, 64, 64, 64)
fade.addColorStop(0, '#040d17dc')
fade.addColorStop(0.6, '#040d1799')
fade.addColorStop(1, '#040d1700')
brush.fillStyle = fade
brush.fillRect(0, 0, 128, 128)
const shadeMaterial = new T.MeshBasicMaterial({
  map: new T.CanvasTexture(shadeCanvas),
  transparent: true,
  depthWrite: false,
})
const plane = new T.PlaneGeometry(1, 1)
function shadow(root, w, h) {
  const m = new T.Mesh(plane, shadeMaterial)
  m.rotation.x = -Math.PI / 2
  m.position.set(0.16, 0.04, -0.12)
  m.scale.set(w, h, 1)
  root.add(m)
}
select(0)
for (let s of [-1, 1]) {
  box(field, 0x465e63, s * 48, 1, 0, 1, 2, 97)
  box(field, 0x465e63, 0, 1, s * 48, 97, 2, 1)
  for (let j = -46; j <= 46; j += 4) {
    for (let [x, z] of [
      [s * 53, j],
      [j, s * 53],
    ]) {
      mesh(field, cone, 0x365955, x, 2, z, 3, 5 + Math.random() * 6, 3)
      mesh(field, cone, 0x5b7374, x * 1.22, 4, z * 1.22, 8, 10 + Math.random() * 9, 8)
    }
  }
}
for (let { x, z, w, h } of walls) {
  box(field, 0x3a5058, x, 1.28, z, w, 2.56, h)
  box(field, 0xaab5ad, x, 2.68, z, w + 0.1, 0.24, h + 0.1)
  box(field, 0x667981, x, 2.86, z, w - 0.8, 0.16, h - 0.8)
  for (let s of [-1, 1]) {
    for (let q of [-1, 1]) box(field, steel, x + s * (w / 2 - 0.43), 1.6, z + q * (h / 2 - 0.43), 1, 3.24, 1)
    for (let j = -1; j <= 1; j++) box(field, dark, x + j * 0.5, 2.97, z, 0.26, 0.08, h * 0.6)
    box(field, 0x9aaba6, x + s * (w / 2 - 0.27), 1.46, z, 0.65, 2.4, h * 0.68)
  }
  for (let s of [-1, 1]) box(field, gold, x + s * (w / 2 - 0.44), 2.96, z, 0.32, 0.05, h - 0.65)
}
for (let i = 0; i < 100; i++) {
  let x = (i % 2 ? 1 : -1) * (40 + Math.random() * 6),
    z = Math.random() * 92 - 46
  box(field, 0x514a38, x, 0.6, z, 0.42, 1.2, 0.42)
  mesh(field, cone, 0x31594c, x, 1.9, z, 1.32, 3.2, 1.32)
}
function batch(root) {
  const map = new Map()
  for (let o of [...root.children]) {
    if (!o.isMesh) continue
    const key = o.material.uuid + o.geometry.uuid
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(o)
    root.remove(o)
  }
  for (const a of map.values()) {
    const m = new T.InstancedMesh(a[0].geometry, a[0].material, a.length)
    a.forEach((o, i) => {
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    root.add(m)
  }
}
for (let i = 0; i < 160; i++) {
  const s = i % 2 ? 1 : -1,
    z = Math.sin(i * 35) * 46,
    x = s * (i % 3 ? 29 + Math.cos(23 * i) : 10 + Math.sin(i * 2))
  if (Math.abs(z) > 27 || Math.abs(z) < 4) continue
  const r = 0.33 + Math.abs(Math.sin(i * 3.9)) * 0.63
  mesh(field, cone, i % 2 ? 0x779640 : 0x4e7744, x, 0.46, z, r, 1.26 * r, r).rotation.z = Math.sin(i) * 0.32
  if (i % 5 === 0) mesh(field, sphere, 0x7c8175, x + 1, 0.13, z, 0.73, 0.56, 0.89)
}
batch(field)
batch(garage)
field.add(ground)
const models = new Map(),
  bullets = new Map(),
  effects = []
function disposeModel(o) {
  field.remove(o.root)
  o.tag.remove()
  o.bubble.material.dispose()
  o.root.traverse((m) => {
    if (m.isInstancedMesh) m.dispose()
  })
}
function build(p) {
  const color = p.team ? red : blue
  let o
  if (!p.kind) o = tank(field, p.k, color, false, p.variant)
  else {
    const root = group(field),
      gun = group(root)
    if (p.kind === 'drone') {
      box(root, steel, 0, 0.59, 0, 1.65, 1.04, 1.8)
      box(gun, color, 0, 1.22, 0, 1, 0.36, 1)
      box(gun, dark, 0, 1.16, -0.78, 0.4, 0.4, 1.3)
    } else {
      const base = p.kind === 'base'
      disk(root, dark, 0, 0.4, 0, 3, 0.8)
      disk(root, steel, 0, 1.72, 0, 2.26, 2.2)
      disk(root, color, 0, 2.88, 0, 2.35, 0.25)
      if (base) mesh(gun, cube, color, 0, 4.84, 0, 2.2, 2.2, 2.2).rotation.z = 0.78
      else {
        box(gun, dark, 0, 3.65, 0, 3, 1.45, 2.8)
        box(gun, steel, 0, 3.8, -2, 0.83, 0.83, 3)
      }
    }
    if (p.kind === 'drone') {
      for (let a of [-1, 1]) box(root, dark, a * 0.83, 0.46, 0, 0.32, 0.8, 1.88)
      shadow(root, 3.7, 3.7)
    } else {
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4,
          x = Math.cos(a),
          z = Math.sin(a)
        box(root, steel, x * 2.36, 1.48, z * 2.36, 0.76, 2.45, 1).rotation.y = -a
        box(root, color, x * 2.76, 1.63, z * 2.76, 0.12, 1.34, 0.32).rotation.y = -a
        box(root, dark, x * 2.68, 0.63, z * 2.68, 1.2, 0.89, 1.18).rotation.y = -a
      }
      disk(root, dark, 0, 3.07, 0, 2.14, 0.24)
      if (p.kind !== 'base')
        for (let a of [-1, 1]) {
          box(gun, steel, a * 1.24, 3.92, 0.1, 0.64, 1.44, 2.7)
          box(gun, color, a * 1.24, 4.65, 0.1, 0.29, 0.05, 1.67)
        }
      batch(root)
      shadow(root, 10, 10)
    }
    o = { root, gun }
  }
  const tag = document.createElement('div')
  tag.className = 'tag'
  $('battle').appendChild(tag)
  const title = document.createElement('span'),
    bar = document.createElement('b')
  tag.append(title, bar)
  bar.style.background = color
  if (p.kind === 'drone') tag.style.width = '2em'
  const bubble = mesh(o.root, sphere, blue, 0, 1, 0, 2.8, 2.8, 2.8)
  bubble.material = new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.19, depthWrite: false })
  o.root.position.set(p.x, 0, p.z)
  return { ...o, tag, title, bar, bubble, ref: p.kind ?? p.k }
}
const ctx = $('map').getContext('2d')
function radar() {
  ctx.fillStyle = '#061722ed'
  ctx.fillRect(0, 0, 200, 200)
  ctx.save()
  ctx.translate(100, 100)
  ctx.rotate(-yaw)
  ctx.scale(1.43, 1.43)
  ctx.fillStyle = '#354d52'
  ctx.fillRect(-48, -48, 96, 96)
  ctx.fillStyle = '#627778'
  for (let i of [-27, 13]) ctx.fillRect(i, -48, 14, 96)
  ctx.fillStyle = '#13252e'
  for (let o of walls) ctx.fillRect(o.x - o.w / 2, o.z - o.h / 2, o.w, o.h)
  ctx.strokeStyle = '#adffcf8a'
  ctx.beginPath()
  ctx.arc(me.x, me.z, [32, 27, 48, 25][k] + (k === 2 && !me.skill && me.skillTime ? 16 : 0), 0, 7)
  ctx.stroke()
  for (let p of ps)
    if (p.hp) {
      ctx.fillStyle = p.id === id ? 'white' : p.team === team ? '#50dafe' : '#ff6445'
      if (p.kind && p.kind !== 'drone') ctx.fillRect(p.x - 3, p.z - 3, 6, 6)
      else {
        ctx.beginPath()
        ctx.arc(p.x, p.z, p.kind ? 1.35 : 2.9, 0, 7)
        ctx.fill()
      }
    }
  ctx.restore()
}
let timer
function note(s) {
  $('tip').textContent = s
  clearTimeout(timer)
  timer = setTimeout(() => ($('tip').textContent = ''), 2100)
}
function update(d) {
  ps = d.ps
  shots = d.shots
  me = ps.find((p) => p.id === id)
  if (!me) return
  if (!me.hp || d.result) endSlide(false)
  if (lock && !ps.some((p) => p.id === lock && visible(me, p))) {
    lock = 0
    aim = yaw
    endSlide(false)
    note('失去目标')
  }
  for (let [n, o] of models)
    if (!ps.some((p) => p.id === n && p.hp && o.ref === (p.kind ?? p.k))) {
      disposeModel(o)
      models.delete(n)
    }
  for (let p of ps)
    if (p.hp) {
      if (!models.has(p.id)) models.set(p.id, build(p))
      const o = models.get(p.id)
      o.title.textContent =
        p.kind === 'drone'
          ? ''
          : (me.mark === p.id ? '×2 ' : p.id === lock ? '◆ ' : '') +
            p.name +
            (p.guard ? ' ◇' : p.hidden ? ' · 隐' : '')
      o.bar.style.width = (100 * p.hp) / (p.max || spec(p).hp) + '%'
      o.bubble.visible = !!(p.shield || p.guard || p.buff)
    }
  for (let [n, m] of bullets)
    if (!shots.some((s) => s.id === n)) {
      field.remove(m)
      bullets.delete(n)
    }
  for (let s of shots) {
    if (!bullets.has(s.id))
      bullets.set(
        s.id,
        mesh(
          field,
          sphere,
          s.source === 'twin' ? '#ff9632' : s.team === team ? gold : red,
          0,
          0,
          0,
          0.29,
          0.29,
          0.66,
        ),
      )
    const b = bullets.get(s.id)
    b.position.set(s.x, 1.3 + (s.arc ? 12 * Math.sin((Math.PI * s.left) / s.len) : 0), s.z)
    b.rotation.y = -s.a
  }
  for (let e of d.fx) {
    if (e.d && e.owner === id) {
      const txt = document.createElement('div')
      txt.className = 'damage'
      txt.textContent = e.kill ? '击毁' : '−' + e.d
      const [x, y] = screen(e.x, 3, e.z)
      txt.style.left = x + 'px'
      txt.style.top = y + 'px'
      $('battle').appendChild(txt)
      setTimeout(() => txt.remove(), 720)
    }
    if (e.id === id) {
      $('pain').style.opacity = '.85'
      setTimeout(() => ($('pain').style.opacity = 0), 160)
    }
    effects.push({
      obj: mesh(field, sphere, e.kill ? red : gold, e.x, 1, e.z, 1, 1, 1),
      life: 0.27,
      r: e.blast ? 5 : e.kill ? 3 : 1.2,
    })
  }
  $('timer').textContent = Math.floor(d.time / 60) + ':' + String(Math.floor(d.time % 60)).padStart(2, '0')
  $('rank').textContent =
    (team ? '红方' : '蓝方') +
    ' · ' +
    size +
    'v' +
    size +
    '\n' +
    ps
      .filter((p) => p.kind === 'base')
      .map((p) => (p.team === team ? '我' : '敌') + ' ' + Math.ceil((100 * p.hp) / p.max) + '%')
      .join('  ')
  $('center').textContent = d.result
    ? d.result + '\n下一局 ' + Math.ceil(d.time)
    : me.hp
      ? ''
      : '重新部署 ' + Math.ceil(me.dead)
  const t = spec(me)
  $('hp').textContent = t.name + '  ' + me.hp + ' / ' + t.hp + '　击毁 ' + me.score
  $('bar').style.width = (me.hp / t.hp) * 100 + '%'
  $('state').textContent = me.hidden
    ? '隐蔽中 · 当心侦察'
    : me.shield
      ? '出生保护'
      : me.buff
        ? t.ult + ' ' + me.buff.toFixed(1) + 's'
        : k === 3
          ? '射程 ' + Math.round(me.range) + ' m · 静止 3 秒隐蔽'
          : k === 2
            ? '强化侦察 · 反隐 32 m'
            : ''
  $('repair').textContent = (touch ? '' : 'E\n') + (me.heal ? Math.ceil(me.heal) + 's' : '维修')
  const active = skills[k][me.skill]
  $('ability').textContent =
    (touch ? '' : 'F ') + active.name + (me.skillCd ? '\n' + Math.ceil(me.skillCd) + 's' : '')
  $('special').textContent =
    (touch ? '' : 'R ') + t.ult + '\n' + (me.charge >= 100 ? '就绪' : me.charge + '%')
  $('special').classList.toggle('ready', me.charge >= 100)
  $('special').style.setProperty('--charged', me.charge + '%')
  if (me.skillTime) $('state').textContent = active.name + ' ' + me.skillTime.toFixed(1) + 's'
  if (ps.some((p) => p.mark === id && p.hp)) $('state').textContent = '被标记 · 小心双倍伤害'
  $('fire').textContent = me.cd ? me.cd.toFixed(1) : slide ? '松开' : '开火'
  $('lock').textContent = lock ? '换目标' : '索敌'
  $('lock').classList.toggle('locked', !!lock)
  $('focus').textContent = lock ? '锁定 · ' + ps.find((p) => p.id === lock)?.name : ''
  radar()
}
function send(data) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(data))
}
function reset() {
  endSlide(false)
  keys = {}
  moveX = moveY = 0
  fire = ability = repair = special = false
  lock = 0
  $('stick').firstElementChild.style.transform = ''
}
function lobby() {
  id = 0
  me = null
  reset()
  document.exitPointerLock?.()
  for (let o of models.values()) {
    disposeModel(o)
  }
  models.clear()
  for (let b of bullets.values()) field.remove(b)
  bullets.clear()
  $('battle').hidden = true
  $('lobby').hidden = false
}
function connect() {
  ws = new WebSocket('ws://' + location.host)
  ws.onopen = () => {
    $('go').disabled = false
    $('go').textContent = '加入战场  ›'
  }
  ws.onclose = () => {
    lobby()
    $('go').disabled = true
    $('go').textContent = '重连中'
    setTimeout(connect, 1500)
  }
  ws.onmessage = (e) => {
    const d = JSON.parse(e.data)
    if ('mode' in d) {
      $('mode').disabled = !!d.mode
      if (d.mode) size = d.mode
      $('mode').textContent = size + 'v' + size + (d.mode ? ' · 对局中' : ' · 双线推塔')
      return
    }
    if (d.full) {
      lobby()
      $('go').textContent = '房间已满'
      return
    }
    if (d.id) {
      id = d.id
      team = d.team
      size = d.size
      aim = yaw = team ? Math.PI : 0
      $('mode').textContent = size + 'v' + size + ' · 双线推塔'
      $('battle').hidden = false
      $('lobby').hidden = true
      note('跟随兵线摧毁外塔，再攻击敌方核心')
    } else if (id) update(d)
  }
}
connect()
$('go').onclick = () => {
  send({ join: k, variant, skill: equipped[k][variant], name: $('nick').value, size })
  if (!touch) world.requestPointerLock?.()?.catch(() => {})
  else if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {})
}
$('exit').onclick = () => {
  send({ leave: true })
  lobby()
}
function input(release = false) {
  if (!me) return
  const x = moveX + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0),
    z = moveY + (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0)
  send({
    x: x * Math.cos(yaw) - z * Math.sin(yaw),
    z: z * Math.cos(yaw) + x * Math.sin(yaw),
    a: aim,
    lock,
    fire,
    lead,
    release,
    ability,
    repair,
    special,
    range,
    fps,
  })
  ability = repair = special = false
}
setInterval(input, 40)
function acquire() {
  endSlide(false)
  if (!me) return
  const cost = (b) => dist(me, b) + (b.kind ? (b.kind === 'drone' ? 160 : 80) : 0)
  const targets = ps.filter((b) => visible(me, b)).sort((a, b) => cost(a) - cost(b))
  lock = targets[(targets.findIndex((b) => b.id === lock) + 1) % targets.length]?.id || 0
  if (!lock) note('范围内没有可锁定目标')
  input()
}
$('lock').onpointerdown = acquire
$('repair').onpointerdown = () => {
  repair = true
  input()
}
function useAbility() {
  if (!me?.hp || me.skillCd) return
  if (k === 1 && me.skill === 1) {
    const target = ps.find((p) => p.id === lock)
    if (!target || target.kind) return note(touch ? '请先索敌锁定敌方战车' : '请先按 Q 锁定敌方战车')
    if (target.shield) return note('目标处于出生保护')
  }
  if (!me.skill && k === 0 && !me.cd) return note('主炮已装填')
  if (
    !me.skill &&
    k === 3 &&
    (me.hidden || moveX || moveY || keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD)
  )
    return note('请在停车且未隐蔽时使用')
  ability = true
  input()
}
$('ability').onpointerdown = useAbility
$('special').onpointerdown = () => {
  if (me?.charge < 100) return note('主炮命中充能 · ' + me.charge + '%')
  special = true
  input()
}
let slide = null,
  lead = 0
const trigger = $('fire')
function moveSlide(e) {
  if (slide?.id !== e.pointerId) return
  lead = slideAngle(local(e)[0] - slide.start, trigger.clientWidth * 0.78)
  $('slideBar').style.setProperty('--offset', 50 + (lead / maxLead) * 48 + '%')
}
function endSlide(shoot) {
  if (!slide) return
  if (shoot && me?.hp) {
    if (me.cd) note('装填中')
    else input(true)
  }
  slide = null
  lead = 0
  $('slideBar').hidden = $('leadSight').hidden = true
  trigger.classList.remove('aiming')
}
trigger.onpointerdown = (e) => {
  if (slide || !me?.hp) return
  trigger.setPointerCapture(e.pointerId)
  if (!touch) {
    fire = true
    input()
    return
  }
  slide = { id: e.pointerId, start: local(e)[0] }
  moveSlide(e)
  $('slideBar').hidden = $('leadSight').hidden = false
  trigger.classList.add('aiming')
}
trigger.onpointermove = moveSlide
trigger.onpointerup = (e) => {
  if (slide?.id !== e.pointerId) return
  moveSlide(e)
  endSlide(true)
}
trigger.onpointercancel = trigger.onlostpointercapture = (e) => {
  if (slide?.id === e.pointerId) endSlide(false)
  if (!touch) {
    fire = false
    input()
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) reset()
})
window.onkeydown = (e) => {
  if (!id) return
  keys[e.code] = true
  if (e.repeat) return
  if (e.code === 'KeyE') repair = true
  if (e.code === 'KeyF') return useAbility()
  if (e.code === 'KeyR') return $('special').onpointerdown()
  if (e.code === 'KeyQ') acquire()
  if (e.code === 'KeyB') {
    send({ leave: true })
    lobby()
  }
  input()
}
window.onkeyup = (e) => (keys[e.code] = false)
window.onblur = reset
function local(e) {
  const r = $('app').getBoundingClientRect()
  return Math.abs(r.width - W) > 2
    ? [e.clientY - r.top, r.right - e.clientX]
    : [e.clientX - r.left, e.clientY - r.top]
}
const stick = $('stick')
let origin
stick.onpointerdown = (e) => {
  stick.setPointerCapture(e.pointerId)
  origin = local(e)
}
stick.onpointermove = (e) => {
  if (!stick.hasPointerCapture(e.pointerId)) return
  const [x, y] = local(e),
    dx = x - origin[0],
    dy = y - origin[1],
    r = stick.clientWidth * 0.38,
    f = Math.max(r, Math.hypot(dx, dy))
  moveX = dx / f
  moveY = dy / f
  stick.firstElementChild.style.transform = 'translate(' + moveX * r + 'px,' + moveY * r + 'px)'
}
stick.onlostpointercapture = () => {
  moveX = moveY = 0
  stick.firstElementChild.style.transform = ''
}
const world = $('world')
let drag
function rotate(x, y) {
  if (lock) {
    aim = yaw
    lock = 0
  }
  aim = delta(aim + x)
  range = clamp(range - y, 4, 68)
}
world.onpointerdown = (e) => {
  if (!id) return
  if (e.pointerType === 'mouse') {
    if (!document.pointerLockElement) world.requestPointerLock?.()?.catch(() => {})
    if (e.button === 0) {
      fire = true
      input()
    }
  } else {
    world.setPointerCapture(e.pointerId)
    drag = local(e)
  }
}
world.onpointermove = (e) => {
  if (!me || !world.hasPointerCapture(e.pointerId) || !drag) return
  const pos = local(e)
  rotate(((pos[0] - drag[0]) * 5) / W, ((pos[1] - drag[1]) * 80) / H)
  drag = pos
}
document.onmousedown = (e) => {
  if (me && document.pointerLockElement && e.button === 0) {
    fire = true
    input()
  }
}
document.onmousemove = (e) => {
  if (me && (document.pointerLockElement || (!touch && e.target === world)) && (e.movementX || e.movementY))
    rotate(e.movementX * 0.004, e.movementY * 0.095)
}
document.onmouseup = () => (fire = false)
document.onpointerlockchange = () => {
  if (!document.pointerLockElement) fire = false
}
const vec = new T.Vector3()
function screen(x, y, z) {
  vec.set(x, y, z).project(camera)
  return [((1 + vec.x) * W) / 2, ((1 - vec.y) * H) / 2, vec.z < 1]
}
let last = 0
scene.background = new T.Color(0x8ca5ad)
scene.fog = new T.Fog(0x8ca5ad, 50, 105)
function draw(now) {
  requestAnimationFrame(draw)
  const dt = Math.min(0.08, (now - last) / 1000)
  last = now
  frames++
  if (now - lastFPS >= 1000) {
    fps = frames
    frames = 0
    lastFPS = now
    if (!id) send({ fps })
  }
  garage.visible = !me
  field.visible = !!me
  camera.clearViewOffset()
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i]
    e.life -= dt
    if (e.life <= 0) {
      field.remove(e.obj)
      effects.splice(i, 1)
    } else e.obj.scale.setScalar(e.r * Math.sin((e.life / 0.27) * Math.PI))
  }
  if (!me) {
    camera.position.set(5.6, 4.2, -7)
    camera.lookAt(0, 1, 0)
    camera.setViewOffset(W, H, -W * 0.17, -H * 0.07, W, H)
    hero.root.rotation.y = 0.12 + 0.24 * Math.sin(now * 0.00045)
  } else {
    const f = 1 - Math.exp(-dt * 19)
    for (const p of ps) {
      const o = models.get(p.id)
      if (!o) continue
      o.root.position.x += (p.x - o.root.position.x) * f
      o.root.position.z += (p.z - o.root.position.z) * f
      o.gun.rotation.y += delta(-p.a - o.gun.rotation.y) * f
      if (o.body) o.body.rotation.y += delta(-p.hull - o.body.rotation.y) * f
    }
    const self = models.get(id),
      pos = self ? self.root.position : me
    yaw = lock ? delta(yaw + delta(me.track - yaw) * f) : aim
    if (lock) aim = yaw
    const arty = k === 3,
      back = ahead(pos, yaw, arty ? -10 : -13),
      front = ahead(pos, yaw, arty ? 14 : 7)
    camera.position.set(back.x, arty ? 53 : 16, back.z)
    camera.lookAt(front.x, 0, front.z)
    camera.updateMatrixWorld()
    for (const p of ps) {
      const o = models.get(p.id)
      if (!o) continue
      const [x, y, ok] = screen(
        o.root.position.x,
        p.kind === 'base' ? 7 : p.kind === 'tower' ? 5 : p.kind ? 2 : 3,
        o.root.position.z,
      )
      o.tag.hidden = !ok || p.id === id
      o.tag.style.left = x + 'px'
      o.tag.style.top = y + 'px'
    }
    const sightDistance = arty ? me.range : lock ? Math.min(32, me.range) : 16
    if (slide) {
      const goal = ahead(pos, yaw + lead, sightDistance)
      const [sx, sy] = screen(goal.x, arty ? 0.2 : 1.3, goal.z)
      $('leadSight').style.left = sx + 'px'
      $('leadSight').style.top = sy + 'px'
    }
    const point = ahead(pos, self ? -self.gun.rotation.y : me.a, sightDistance)
    const [x, y] = screen(point.x, arty ? 0.2 : 1.3, point.z)
    $('reticle').style.left = x + 'px'
    $('reticle').style.top = y + 'px'
    $('reticle').textContent = arty ? '◎' : '＋'
  }
  renderer.render(scene, camera)
}
requestAnimationFrame(draw)
