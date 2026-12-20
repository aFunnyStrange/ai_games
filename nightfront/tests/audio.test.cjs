const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const scripts = ["tactics.js", "sim.js", "audio.js"].map(file =>
  new vm.Script(fs.readFileSync(path.join(__dirname, "../app/src/main/assets", file), "utf8"), { filename: file }));

function param(value = 0) {
  function change(v, t) {
    assert.ok(Number.isFinite(v) && Number.isFinite(t));
    this.value = v;
    return this;
  }
  return { value, setValueAtTime: change, linearRampToValueAtTime: change,
    exponentialRampToValueAtTime: change, setTargetAtTime: change, cancelScheduledValues() {} };
}

// Keep the generated samples and record actual source starts. No system audio is opened.
function audio({ supported = true, muted = false } = {}) {
  let now = 10, seq = 0;
  const starts = [], buffers = [], contexts = [];
  const storage = new Map([["sound", muted ? "off" : "on"]]);
  const node = fields => ({
    connect(next) { this.output = next; return next; },
    disconnect() { this.output = null; },
    ...fields,
  });
  const source = fields => node({
    ...fields, detune: param(),
    start(time = now) {
      assert.ok(Number.isFinite(time) && time >= 0);
      assert.ok(!this.started, "Web Audio sources are single-use");
      this.started = true;
      starts.push(this);
    },
    stop() {},
  });
  class AudioContext {
    constructor() {
      this.sampleRate = 24000;
      this.state = "running";
      this.destination = node();
      contexts.push(this);
    }
    get currentTime() { return now; }
    async suspend() { this.state = "suspended"; }
    async resume() { this.state = "running"; }
    createGain() { return node({ gain: param(1) }); }
    createBiquadFilter() { return node({ frequency: param(), Q: param(), gain: param() }); }
    createDynamicsCompressor() {
      return node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() });
    }
    createOscillator() { return source({ frequency: param() }); }
    createBufferSource() { return source({ playbackRate: param(1), buffer: null }); }
    createBuffer(channels, length, sampleRate) {
      const pcm = Array.from({ length: channels }, () => new Float32Array(length));
      const buffer = { numberOfChannels: channels, sampleRate, length, duration: length / sampleRate,
        getChannelData: i => pcm[i], copyToChannel: (data, i, start = 0) => pcm[i].set(data, start) };
      buffers.push(buffer);
      return buffer;
    }
  }
  const game = vm.createContext({
    AudioContext: supported ? AudioContext : undefined,
    localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
    performance: { now: () => now * 1000 },
  });
  game.window = game;
  for (const script of scripts) script.runInContext(game);
  const { Sfx, Sim } = game;
  function combat(type, id, extra = {}) {
    const before = starts.length;
    const d = Sim.catalog[id];
    const event = { type, id, seq: ++seq, uid: seq, side: 0, time: now, x: 550, y: 24,
      automatic: !!d?.automatic, ...extra };
    Sfx.combat(event, d);
    const batch = starts.slice(before);
    for (const source of batch) {
      let end = source;
      for (let i = 0; i < 10 && end.output; i++) end = end.output;
      assert.equal(end, contexts[0].destination, "sound does not reach the output");
    }
    return batch;
  }
  return { Sfx, Sim, combat, storage, starts, buffers, contexts, advance(seconds = 4) { now += seconds; } };
}

test("gameplay and sound controls remain usable without Web Audio", () => {
  const { Sfx, contexts, combat } = audio({ supported: false });
  Sfx.unlock();
  Sfx.play("buy");
  for (const type of ["shot", "hit", "death"]) assert.equal(combat(type, "base").length, 0);
  Sfx.toggle();
  Sfx.toggle();
  Sfx.suspend();
  assert.equal(contexts.length, 0);
});

test("saved mute blocks playback, toggling resumes one context, background suspension stays quiet", () => {
  const { Sfx, contexts, storage, starts, combat, advance } = audio({ muted: true });
  Sfx.unlock();
  assert.equal(Sfx.enabled(), false);
  assert.equal(contexts.length, 0);
  assert.equal(combat("shot", "tank").length, 0);
  Sfx.toggle();
  assert.equal(storage.get("sound"), "on");
  assert.ok(combat("shot", "tank").length);
  Sfx.toggle();
  assert.equal(storage.get("sound"), "off");
  const previous = starts.length;
  advance();
  Sfx.unlock();
  Sfx.play("attack");
  combat("hit", "tank", { radius: 64, surface: "armor" });
  assert.equal(starts.length, previous);
  Sfx.toggle();
  Sfx.suspend();
  assert.equal(combat("death", "tank").length, 0);
  Sfx.unlock();
  assert.ok(combat("death", "tank").length);
  assert.equal(contexts.length, 1);
});

test("cannon, flame and electric weapons play distinct, non-silent cached PCM buffers", () => {
  const { Sfx, combat, buffers, advance } = audio();
  Sfx.unlock();
  function samples(id) {
    advance();
    const clips = combat("shot", id).map(source => source.buffer).filter(Boolean);
    assert.ok(clips.length, id);
    for (const clip of clips) {
      const pcm = clip.getChannelData(0);
      assert.ok(pcm.every(Number.isFinite) && pcm.some(v => Math.abs(v) > .001), id);
    }
    return clips;
  }
  const ids = ["tank", "flame", "coil"];
  const clips = ids.map(samples);
  const allocated = buffers.length;
  for (const [i, id] of ids.entries()) {
    const others = clips.filter((_, j) => j !== i).flat();
    assert.ok(clips[i].some(clip => others.every(other =>
      !Buffer.from(clip.getChannelData(0).buffer).equals(Buffer.from(other.getChannelData(0).buffer)))),
    id + " must have its own waveform");
    assert.ok(samples(id).some(clip => clips[i].includes(clip)), id + " should reuse a cached clip");
  }
  assert.equal(buffers.length, allocated, "repeated shots should not resynthesize samples");
});

test("armor and masonry add short impact layers absent on bare ground and infantry", () => {
  const { Sfx, combat, advance } = audio();
  Sfx.unlock();
  function impact(surface) {
    advance();
    return combat("hit", "tank", { radius: 64, surface }).map(s => s.buffer).filter(Boolean);
  }
  const ground = impact(undefined);
  assert.ok(ground.length, "explosions should sound even if the target moved away");
  for (const surface of ["inf", "air"]) assert.deepEqual(impact(surface), ground);
  const layers = new Set();
  for (const surface of ["armor", "build"]) {
    const clips = impact(surface);
    assert.ok(ground.every(clip => clips.includes(clip)), "material should not replace the explosion");
    const extra = clips.filter(b => !ground.includes(b));
    assert.equal(extra.length, 1);
    assert.ok(extra[0].duration < .5);
    layers.add(extra[0]);
  }
  assert.equal(layers.size, 2, "metal and masonry must sound different");
});

test("a simulated shell clipping a tank with splash only does not play a direct metal strike", () => {
  const { Sfx, Sim, combat, advance } = audio();
  Sfx.unlock();
  for (const offset of [0, 52]) {
    const s = Sim.create({ ai: false, seed: 7 });
    s.units = s.units.filter(u => u.id === "tank");
    const [gun, target] = s.units;
    gun.x = 900;
    gun.cooldown = 0;
    target.x = 1070;
    target.cooldown = 99;
    Sim.updateVision(s);
    Sim.step(s, 1 / 30);
    assert.equal(s.shots.length, 1);
    target.x += offset;
    Sim.step(s, .4);
    const hit = s.events.find(e => e.type === "hit");
    assert.ok(target.hp < target.maxHp);
    assert.equal(hit.surface, offset ? undefined : "armor");
    advance();
    assert.equal(combat(hit.type, hit.id, hit).length, offset ? 1 : 2);
  }
});

test("automatic fire and simultaneous explosions are rate limited and recover after a quiet period", () => {
  const { Sfx, combat, starts, advance } = audio();
  Sfx.unlock();
  for (const [type, id, options] of [
    ["shot", "heavy", { automatic: true }], ["hit", "tank", { radius: 64, surface: "build" }],
    ["death", "tank"], ["shot", "base"],
  ]) {
    advance();
    const first = combat(type, id, options).length;
    assert.ok(first > 0, type + " " + id);
    const before = starts.length;
    for (let i = 0; i < 256; i++) combat(type, id, { ...options, time: i / 30 });
    assert.equal(starts.length, before, "a burst of events delivered in one audio frame must be coalesced");
    advance();
    assert.ok(combat(type, id, options).length, "limiter did not release");
  }
});
