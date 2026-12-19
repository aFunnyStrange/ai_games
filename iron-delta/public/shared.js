export const types = [
  {
    name: '隼式',
    role: '主战坦克',
    hp: 125,
    v: 9,
    turn: 135,
    d: 24,
    cd: 0.86,
    ult: '过载',
    info: '6 秒内装填速度翻倍',
    color: 0x47958b,
  },
  {
    name: '壁垒',
    role: '重型坦克',
    hp: 185,
    v: 6.6,
    turn: 85,
    d: 44,
    cd: 1.65,
    ult: '铁幕',
    info: '5 秒内减伤 65%',
    color: 0xd88939,
  },
  {
    name: '疾电',
    role: '突击战车',
    hp: 88,
    v: 13,
    turn: 205,
    d: 8,
    cd: 0.23,
    ult: '突袭',
    info: '5 秒加速并强化火力',
    color: 0xc65048,
  },
  {
    name: '长弓',
    role: '远程火炮',
    hp: 96,
    v: 7.5,
    turn: 100,
    d: 70,
    cd: 2.75,
    ult: '弹幕',
    info: '向目标区域追加四发炮弹',
    color: 0x7887b7,
  },
]
export const walls = []
for (let s of [-1, 1]) {
  for (let [x, z, w, h] of [
    [8, 12, 6, 7],
    [32, 11, 6, 13],
    [38, -27, 9, 4],
    [0, 24, 6, 4],
  ]) {
    walls.push({ x: s * x, z: s * z, w, h })
  }
}
export const clamp = (v, l, h) => Math.max(l, Math.min(h, v))
export const delta = (a) => Math.atan2(Math.sin(a), Math.cos(a))
export const dist = (a, b) => Math.hypot(b.x - a.x, b.z - a.z)
export const bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z)
export const ahead = (p, a, d) => ({ x: p.x + d * Math.sin(a), z: p.z - d * Math.cos(a) })
export const solid = (p, r = 0) =>
  Math.max(Math.abs(p.x), Math.abs(p.z)) + r > 48 ||
  walls.some((o) => Math.abs(p.x - o.x) < o.w / 2 + r && Math.abs(p.z - o.z) < o.h / 2 + r)
export function clear(a, b) {
  const n = Math.ceil(dist(a, b) / 0.5)
  for (let i = 1; i < n; i++)
    if (solid({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }, 0.2)) return false
  return true
}
export const visible = (p, b) =>
  b.team !== p.team &&
  !b.guard &&
  b.hp > 0 &&
  dist(p, b) < (p.k === 3 ? 68 : p.k === 2 ? 30 : 50) &&
  (p.k === 3 || clear(p, b))
export const vision = [32, 27, 48, 25]
export const detection = [11, 9, 32, 10]
export function spots(p, b) {
  if (!p.hp || p.team === b.team) return false
  const radius = p.kind ? (b.hidden ? 7 : p.kind === 'drone' ? 13 : 20) : (b.hidden ? detection : vision)[p.k]
  return dist(p, b) <= radius + (p.k === 2 && p.skillTime && p.skill === 0 ? 16 : 0)
}

export const fleet = [
  [
    ['隼式', '均衡', 125, 9, 135, 24, 0.86, 0x419c88],
    ['霜狼', '速射', 112, 10, 150, 16, 0.56, 0x6999bd],
    ['赤岩', '重炮', 142, 8, 112, 38, 1.42, 0xb95336],
  ],
  [
    ['壁垒', '均衡', 185, 6.6, 85, 44, 1.65, 0xd88939],
    ['玄武', '重甲', 220, 5.5, 72, 51, 2.12, 0x4f776c],
    ['雷锤', '突破', 162, 7.7, 99, 34, 1.21, 0x8a839f],
    ['雷犀', '双管', 178, 7, 94, 40, 1.55, 0x4c87a6],
  ],
  [
    ['疾电', '双枪', 88, 13, 205, 8, 0.23, 0xc65048],
    ['雨燕', '极速', 76, 15, 235, 6, 0.19, 0xe8bd3c],
    ['幽灵', '游击', 99, 12, 180, 18, 0.52, 0x459aaf],
  ],
  [
    ['长弓', '均衡', 96, 7.5, 100, 70, 2.75, 0x7887b7],
    ['熔星', '重弹', 104, 6.3, 82, 94, 3.8, 0xb06435],
    ['飞羽', '快炮', 81, 9, 118, 46, 1.85, 0x87a263],
  ],
].map((row, k) =>
  row.map(([name, style, hp, v, turn, d, cd, color], variant) => ({
    ...types[k],
    name,
    style,
    hp,
    v,
    turn,
    d,
    cd,
    color,
    variant,
  })),
)
export const spec = (p) => fleet[p.k][p.variant ?? 0]

export const skills = [
  [
    { name: '快装', cd: 12, info: '立即装好一发主炮' },
    { name: '装甲', cd: 14, info: '3 秒内受到的伤害降低 35%' },
  ],
  [
    { name: '双炮', cd: 12, info: '双管齐射，两枚炮弹各造成 4 米范围伤害' },
    { name: '标记', cd: 16, info: '标记锁定的敌车 4 秒，自己的主炮伤害翻倍' },
  ],
  [
    { name: '扫描', cd: 14, info: '4 秒内侦察和反隐半径增加 16 米' },
    { name: '疾驰', cd: 11, info: '3 秒内移速提高 35%' },
  ],
  [
    { name: '急隐', cd: 14, info: '静止时立即隐蔽，移动或射击解除' },
    { name: '校准', cd: 12, info: '5 秒内炮塔转速翻倍' },
  ],
]
export const chargePerHit = (t) => Math.ceil(t.d / 2)

export const maxLead = Math.PI / 10
export function slideAngle(dx, width) {
  const amount = clamp(dx / width, -1, 1)
  return ((Math.sign(amount) * Math.max(0, Math.abs(amount) - 0.055)) / 0.945) * maxLead
}
