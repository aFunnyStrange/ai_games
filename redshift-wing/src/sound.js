"use strict";
const Sound = (() => {
  let ctx, enabled=true, beat=0;
  function wake(){if(!ctx && window.AudioContext)ctx=new AudioContext();if(ctx?.state==="suspended")ctx.resume().catch(()=>{});}
  function note(f,end,dur,vol,type="triangle",delay=0){
    if(!ctx||!enabled||ctx.state!=="running")return;
    const start=ctx.currentTime+delay,o=ctx.createOscillator(),g=ctx.createGain();o.type=type;
    o.frequency.setValueAtTime(f,start);o.frequency.exponentialRampToValueAtTime(end,start+dur);
    g.gain.setValueAtTime(.0001,start);g.gain.exponentialRampToValueAtTime(vol,start+.008);
    g.gain.exponentialRampToValueAtTime(.0001,start+dur);o.connect(g);g.connect(ctx.destination);o.start(start);o.stop(start+dur+.01);
  }
  function effect(kind){
    if(kind==="fire")note(740,320,.06,.018);
    if(kind==="burst")note(115,30,.25,.09,"sawtooth");
    if(kind==="phase"){note(230,960,.23,.065);note(480,1200,.22,.04,"sine",.10);}
    if(kind==="salvo"){for(let i=0;i<3;i++)note(410,90,.19,.045,"sawtooth",i*.07);}
    if(kind==="lock")note(720,1080,.16,.038,"sine");
    if(kind==="beam")note(830,140,.30,.06,"sawtooth");
    if(kind==="pulse")note(180,950,.38,.085,"sine");
    if(kind==="hurt")note(240,48,.28,.085,"square");
    if(kind==="heal"){note(440,660,.15,.06);note(660,880,.18,.055,"triangle",.12);}
  }
  function music(stage){const bass=[110,87.31,130.81,98][Math.floor(beat/8)%4];
    if(beat%2===0)note(bass,bass,.21,.045);
    const f=bass*[2,3,4,3,2.5,3,4.5,4][beat%8]*(stage===2?1.5:1);
    note(f,f,.18,.025,"sine");beat++;}
  return {wake,effect,music,toggle(){wake();enabled=!enabled;return enabled;}};
})();