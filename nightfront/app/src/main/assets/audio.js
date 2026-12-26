(() => {
  "use strict";
  let ctx, master, noise;
  let enabled = localStorage.getItem("sound") !== "off";
  const last = {};
  function unlock() {
    if (!enabled || !window.AudioContext) return;
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = .45;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -13;
      compressor.knee.value = 9;
      compressor.ratio.value = 7;
      compressor.attack.value = .002;
      compressor.release.value = .18;
      master.connect(compressor);
      const output = ctx.createGain();
      output.gain.value = .66; // Leave headroom for simultaneous impacts after automatic makeup gain.
      compressor.connect(output);
      output.connect(ctx.destination);
      noise = ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
      const data = noise.getChannelData(0);
      for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
    }
    if(ctx.state==="suspended") ctx.resume().catch(()=>{});
  }
  function voice(start,end,volume,length,delay=0,kind="sine") {
    const time=ctx.currentTime+delay;
    const gain=ctx.createGain();
    gain.gain.setValueAtTime(0,time);
    gain.gain.linearRampToValueAtTime(volume,time+.006);
    gain.gain.exponentialRampToValueAtTime(.001,time+length);
    gain.connect(master);
    let source, pitch;
    if(kind==="noise") {
      source=ctx.createBufferSource();
      source.buffer=noise;
      const filter=ctx.createBiquadFilter();
      filter.type="lowpass";
      source.connect(filter);
      filter.connect(gain);
      pitch=filter.frequency;
    } else {
      source=ctx.createOscillator();
      source.type=kind;
      source.connect(gain);
      pitch=source.frequency;
    }
    pitch.setValueAtTime(start,time);
    pitch.exponentialRampToValueAtTime(end,time+length);
    source.start(time);
    source.stop(time+length);
  }
  // Build short, mono PCM clips once on first use. Playback is one source per
  // layer even for a whole spray of embers or a multi-arc electric discharge.
  const bank = new Map();
  const hz = 24000;
  const tau = Math.PI * 2;
  function render(seconds, mix) {
    const buffer = ctx.createBuffer(1, Math.ceil(hz * seconds), hz);
    const out = buffer.getChannelData(0);
    // Separate the fast transient from the slower air and debris bands. The
    // low cutoff removes DC, the second low-pass rolls off the upper harmonics.
    function rush(at, attack, decay, low, high, level) {
      const from = Math.round(at * hz);
      const onset = Math.max(1, attack * hz);
      const end = Math.min(out.length, from + Math.ceil(onset + 6 * decay * hz));
      const top = 1 - Math.exp(-tau * high / hz);
      const bottom = 1 - Math.exp(-tau * low / hz);
      const fade = Math.exp(-1 / (decay * hz));
      let a = 0, b = 0, c = 0, gain = level / Math.sqrt(top);
      for (let i = from; i < end; i++) {
        a += top * (Math.random() * 2 - 1 - a);
        b += top * (a - b);
        c += bottom * (b - c);
        out[i] += (b - c) * gain * Math.min(1, (i - from) / onset);
        if (i - from >= onset) gain *= fade;
      }
    }
    function tone(at, start, end, slide, decay, level) {
      const from = Math.round(at * hz);
      const until = Math.min(out.length, from + Math.ceil(6 * decay * hz));
      const fade = Math.exp(-1 / (decay * hz)), sweep = Math.exp(-1 / (slide * hz));
      let phase = 0, delta = start - end;
      for (let i = from; i < until; i++) {
        phase += tau * (end + delta) / hz;
        out[i] += Math.sin(phase) * level * Math.min(1, (i - from) / 36);
        delta *= sweep;
        level *= fade;
      }
    }
    // Irregular fragments, crackles or sparks dispersed throughout the tail.
    function scatter(at, span, count, pitch, level) {
      for (let n = 0; n < count; n++) {
        const t = Math.random();
        const f = pitch * (.45 + Math.random());
        rush(at + span * t, .0004, .002 + Math.random() * .012, f * .21, f, level * (1 - .7 * t));
      }
    }
    mix(rush, tone, scatter);
    // Soften outlying impulses before summing different weapons on the bus.
    for (let i = 0; i < out.length; i++) {
      out[i] = Math.tanh(out[i]) * Math.min(1, (out.length - i - 1) / 280);
    }
    return buffer;
  }

  function explosion(size) {
    return render(1.65 * size, (rush,tone,scatter) => {
      rush(0, .0008, .026, 220, 6600, 1.35);
      rush(.004, .004, .083 * size, 100, 1480, 1.6);
      tone(.002, 205 / size, 54 / size, .021, .095 * size, .81);
      tone(.005, 305 / size, 92 / size, .033, .063 * size, .31);
      // Staggered low-mid pressure waves keep weight on small phone speakers.
      rush(.014, .009, .24 * size, 35, 320, 1.9);
      rush(.065, .023, .17 * size, 60, 760, .72);
      rush(.13 * size, .015, .26 * size, 29, 205, 1.08);
      rush(.218 * size, .05, .22 * size, 58, 430, .43);
      rush(.265 * size, .005, .092 * size, 83, 650, .34);
      scatter(.044, .5 * size, 32, 4700, .26);
    });
  }

  const samples = {
    shell: () => explosion(.85),
    heavy: () => explosion(1.16),
    grenade: () => explosion(.57),
    cannon: () => render(.64, (rush,tone) => {
      rush(0, .0005, .013, 320, 7800, 1.7);
      rush(.002, .003, .06, 100, 1850, 1.35);
      tone(0, 235, 68, .023, .073, .82);
      rush(.032, .004, .11, 43, 440, 1.36);
      rush(.099, .006, .081, 110, 1060, .47);
    }),
    armor: () => render(.27, (rush,tone,scatter) => {
      rush(0, .0005, .019, 370, 7700, .84);
      tone(0, 535, 460, .01, .045, .48);
      tone(0, 1455, 1410, .007, .045, .42);
      tone(.001, 2380, 2300, .014, .038, .19);
      tone(.048, 935, 880, .005, .024, .23);
      scatter(.015, .072, 5, 6600, .19);
    }),
    build: () => render(.43, (rush,tone,scatter) => {
      rush(0, .0007, .036, 180, 2100, 1.02);
      tone(0, 240, 108, .014, .047, .33);
      rush(.021, .001, .06, 350, 4500, .47);
      scatter(.018, .32, 25, 3400, .55);
    }),
    flame: () => render(.9, (rush,tone,scatter) => {
      tone(0, 137, 52, .026, .044, .45);
      rush(0, .009, .07, 55, 810, 1.2);
      rush(.009, .05, .18, 40, 284, 1.14);
      for (let i = 0; i < 6; i++) {
        const t = i * .078 + .02 * Math.random();
        rush(t, .043, .109, 65, 430 + Math.random() * 235, .72);
        rush(t + .023, .052, .081, 280, 1140 + 153 * i, .31);
      }
      scatter(.015, .65, 96, 5750, .29);
    }),
    tesla: () => render(.56, (rush,tone,scatter) => {
      for (const at of [0,.034,.059,.134,.191,.207]) {
        rush(at, .00025, .012, 780, 8900, .98);
        tone(at, 3150, 210, .005, .022, .26);
        tone(at + .002, 450, 91, .014, .039, .29);
      }
      for (let n = 1; n <= 7; n++) tone(.003, 148*n, 99*n, .14, .115, .31/n);
      scatter(.014, .39, 57, 6300, .48);
    }),
    laser: () => render(.24, (rush,tone) => {
      tone(0, 1450, 307, .052, .065, .56);
      tone(.002, 1500, 321, .044, .052, .28);
      rush(0, .002, .038, 1100, 5250, .38);
    }),
    prism: () => render(.65, (rush,tone) => {
      for (const [i, f] of [1,1.5,2.25].entries()) {
        tone(.032*i, 345*f, 835*f, .018, .095, .38/(i+1));
        tone(.058+.032*i, 1100*f, 572*f, .079, .124, .22/(i+1));
      }
      rush(.09, .006, .082, 470, 4120, .28);
    }),
    frost: () => render(.72, (rush,tone,scatter) => {
      rush(0, .062, .14, 1400, 7600, .55);
      scatter(.043, .38, 42, 7600, .6);
      for (let i=0; i<7; i++) {
        const f=1520+Math.random()*2100;
        tone(.042*i, f*1.15, f, .02, .053, .123);
      }
    }),
    missile: () => render(.55, (rush,tone) => {
      rush(0, .003, .045, 48, 910, 1.23);
      rush(.018, .033, .085, 310, 5100, .71);
      rush(.091, .038, .092, 90, 1430, .59);
      tone(.01, 210, 780, .1, .116, .13);
    }),
    volley: () => render(.29, (rush,tone) => {
      rush(0, .0005, .022, 180, 4000, .94);
      rush(.016, .018, .062, 205, 2650, 1.08);
      tone(.01, 180, 940, .072, .052, .21);
    }),
    fire: () => render(.28, (rush,tone) => {
      rush(0, .0004, .016, 530, 7200, 1.03);
      rush(.005, .001, .029, 105, 1640, 1.11);
      tone(.002, 230, 95, .015, .032, .55);
      rush(.06, .004, .039, 300, 2050, .33);
    }),
    auto: () => render(.147, (rush,tone) => {
      rush(0, .00045, .011, 650, 7400, 1.15);
      rush(.004, .0009, .018, 151, 1540, 1.07);
      tone(.001, 290, 118, .008, .021, .61);
      rush(.035, .001, .019, 335, 2000, .38);
    }),
  };

  function sample(name, level, delay=0) {
    if (!bank.has(name)) bank.set(name, samples[name]());
    const source = ctx.createBufferSource();
    source.buffer = bank.get(name);
    source.playbackRate.value = .93 + Math.random() * .14;
    const gain = ctx.createGain();
    gain.gain.value = level;
    source.connect(gain);
    gain.connect(master);
    source.start(ctx.currentTime + delay);
  }
  // Cooldowns use real audio time. Rapid fire still rattles, while a volley
  // landing in one frame produces one pressure wave and one surface response.
  const clips = {
    fire:    ["fire", .65, .055], auto: ["auto", .63, .041],
    cannon:  ["cannon", .84, .063], missile: ["missile", .77, .081],
    volley:  ["volley", .64, .057], flame: ["flame", 1.06, .31],
    tesla:   ["tesla", .87, .16], frost: ["frost", .79, .17],
    prism:   ["prism", .88, .24], laser: ["laser", .63, .079],
    shell:   ["shell", 1.19, .072], heavy: ["heavy", 1.31, .09],
    grenade: ["grenade", .91, .054], strike: ["heavy", .89, .078],
    armor:   ["armor", .57, .12], build: ["build", .61, .14],
    wreck:   ["heavy", .82, .19, .073],
  };
  function combat(e, d) {
    if (e.type === "shot") {
      if (e.automatic || d?.automatic) play("auto");
      else if (e.id === "bomber" || e.id === "veil" || e.id === "zeppelin") play("bomb");
      else if (d?.effect) play(d.effect);
      else if (e.id === "grenadier") play("fire");
      else if (d?.blast || e.id === "antitank") play("cannon");
      else play(d?.missile ? "missile" : "fire");
      if (d?.flyby) play("pass");
    } else if (e.type === "hit") {
      if (e.id === "cruise" || e.id === "bomber" || e.id === "veil" || e.id === "zeppelin") play("strike");
      else if (!e.automatic && (e.radius || d?.blast)) {
        if (d?.effect === "volley" || e.id === "grenadier") play("grenade");
        else play(d?.damage >= 80 ? "heavy" : "shell");
      } else if (!e.automatic && (d?.effect === "missile" || (d?.missile && !d.effect))) {
        play("grenade");
      }
      // Energy beams and burning fuel have their own timbre, even versus steel.
      if ((!d?.effect || ["missile","volley","rail"].includes(d.effect)) &&
          (e.surface === "armor" || e.surface === "build")) play(e.surface);
    } else if (e.type === "death" && d?.kind !== "inf") play("wreck");
  }

  function play(id) {
    if(!enabled || !ctx || ctx.state==="suspended") return;
    const clip=clips[id];
    const interval=clip?.[2] || ({pass:2.2,bomb:.11})[id] || .07;
    if((last[id]??-3)+interval>ctx.currentTime) return;
    last[id]=ctx.currentTime;
    if(clip)return sample(clip[0],clip[1],clip[3]);
    switch(id) {
      case "retreat":
        voice(554,494,.26,.25,0,"triangle");
        voice(370,330,.3,.38,.1,"triangle");
        voice(247,220,.35,.48,.22,"triangle");
        break;
      case "start": case "attack":
        voice(185,130,.46,.42,0,"triangle");
        voice(370,370,.31,.38,.05,"triangle");
        voice(554,554,.31,.53,.17,"triangle");
        break;
      case "supply":
        voice(840,840,.15,.18);voice(1260,1260,.16,.23,.1);voice(1680,1680,.16,.3,.21);break;
      case "skill":voice(263,790,.28,.35,0,"triangle");voice(526,1180,.24,.45,.09,"triangle");break;
      case "emp":
        sample("tesla",1);
        voice(1400,70,.25,.65,.1,"triangle");
        voice(350,48,.23,.9,.14,"noise");
        break;
      case "shield":
        voice(132,264,.42,.63,0,"triangle");
        for(const [i,hz] of [528,660,792].entries())voice(hz*.88,hz,.18,.65,i*.07);
        break;
      case "buy": voice(780,950,.22,.09);voice(1318,1318,.19,.23,.06); break;
      case "spawn": voice(440,880,.12,.19);break;
      case "error":voice(154,75,.25,.18,0,"triangle"); break;
      case "pass":
        voice(190,965,.22,.9,0,"noise");
        voice(196,85,.13,.94,.27,"triangle");
        voice(2700,265,.48,.93,.26,"noise");
        break;
      case "aircall":
        voice(530,1040,.21,.19,0,"triangle");
        voice(530,1040,.21,.19,.2,"triangle");
        voice(3400,230,.49,.99,.76,"noise");
        voice(190,66,.24,1.62,1.04,"triangle");
        voice(1800,390,.51,.99,1.68,"noise");
        break;
      case "bomb":voice(740,160,.1,.48,0,"triangle");break;
      case "psychic":voice(1230,340,.16,.39);voice(480,740,.15,.38,.07);break;
      case "acid":voice(4400,1050,.42,.39,0,"noise");voice(1350,380,.34,.32,.11,"noise");break;
      case "net":voice(3700,260,.34,.22,0,"noise");voice(260,115,.16,.26,.12,"triangle");break;
      case "rail":voice(1150,52,.3,.31,0,"triangle");voice(6400,155,.57,.34,0,"noise");break;
      case "sonic":voice(220,53,.48,.6);voice(280,67,.31,.44,.05);break;
      case "win": case "loss":
        (id==="win"?[330,392,494,659]:[330,294,247,165]).forEach((hz,i)=>
          voice(hz,hz,.42,.91,i*.17,"triangle"));
        break;
      default:voice(640,430,.21,.085);
    }
  }
  function toggle() {
    enabled=!enabled;
    localStorage.setItem("sound",enabled?"on":"off");
    if(!enabled) ctx?.suspend();
    else unlock();
  }
  globalThis.Sfx={play,combat,unlock,toggle,enabled:()=>enabled,suspend:()=>ctx?.suspend()};
})();
