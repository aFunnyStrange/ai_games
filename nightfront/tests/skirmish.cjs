// Equal-budget field tests. Mirror each encounter and vary spacing and weapon phase.
const path = require("node:path");
const dir = path.resolve(process.argv[2] || path.join(__dirname, "../app/src/main/assets"));
require(path.join(dir, "tactics.js"));
require(path.join(dir, "sim.js"));
const { create, catalog, step, WIDTH } = globalThis.Sim;
const matches = [
  ["rifle rifle rifle rifle","tank"],
  ["smg smg smg","tank"],
  ["rifle rifle rifle rifle","heli"],
  ["rocket rocket rocket","behemoth"],
  ["rocket rocket rocket","carrier"],
  ["rocket rocket rocket rocket","fortress"],
  ["hunter hunter","behemoth"],
  ["heavy heavy","gunship"],
  ["rifle rifle rifle rifle","inferno"],
  ["smg smg smg","inferno"],
  ["rifle rifle rifle","flame"],
  ["rifle rifle rifle rifle rifle rifle rifle","prismTank"],
  ["smg smg smg smg smg","prismTank"],
  ["rifle rifle rifle rifle rifle","prism"],
  ["heavy heavy heavy heavy","apocalypse"],
  ["tank rifle rocket","behemoth"],
  ["tank heavy rocket","fortress"],
  ["tank rocket hunter heavy rifle","behemoth carrier"],
  ["tank rocket hunter heavy rifle","inferno prismTank tank"],
];
function encounter(armies, gap, phase, reverse) {
  const s = create({sandbox:true,ai:false,seed:71});
  s.units = [];
  for (let team=0; team<2; team++) {
    const side = team ^ reverse;
    let depth = 0;
    for (const id of armies[team]) {
      const d = catalog[id];
      const group = s.nextUid;
      for (let i=0; i<(d.squad || 1); i++) {
        const x = WIDTH/2 + (side ? 1 : -1)*(gap/2 + depth);
        s.units.push({ id, uid:s.nextUid++, squadId:d.squad ? group : undefined,
          side, x, y:d.altitude, hp:d.hp, maxHp:d.hp, guard:!d.speed,
          holding:false, moving:false, cooldown:phase*(team ? .3 : .1)+i*.1 });
        depth += d.width * (phase ? .75 : 1.12);
      }
    }
  }
  for (let tick=0; tick<900; tick+=3) {
    step(s,.1);
    if (!s.shots.length && (!s.units.some(u=>u.side===0) || !s.units.some(u=>u.side===1))) break;
  }
  const health = [0, 0];
  for (const u of s.units) health[u.side ^ reverse] += u.hp;
  return { win:!health[1] && !!health[0], damage:s.teams[reverse].stats.damage, health:health[0], duration:s.time };
}
for (const match of matches) {
  const armies = match.map(m=>m.split(" "));
  const prices = armies.map(a=>a.reduce((cost,id)=>cost+catalog[id].cost,0));
  const cases = [];
  for (const gap of [175,320,510]) for (const phase of [0,1]) for (const side of [0,1])
    cases.push(encounter(armies,gap,phase,side));
  const avg = key => Math.round(cases.reduce((n,c)=>n+c[key],0)/cases.length*10)/10;
  console.log(match.join(" vs "), prices.join("/"), cases.filter(c=>c.win).length+"/12", "damage",avg("damage"),"left",avg("health"),"time",avg("duration"));
}
