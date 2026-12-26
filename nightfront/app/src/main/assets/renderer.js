(() => {
  "use strict";
  const canvas = document.querySelector("#view");
  const c = canvas.getContext("2d",{alpha:false});
  const tr=globalThis.Locale?.text || (s=>s);
  const {glow,disk} = Scenery;
  const color = ["#52f5d0","#ff7867"];
  let scene, menu, pan = 0, zoom = 1;
  const {sin,cos,PI} = Math;
  const limit = (a,min,max) => Math.max(min,Math.min(a,max));

  // Original stencilled title. Each character occupies a 100-unit square.
  function title() {
    const t = document.querySelector("#title").getContext("2d");
    t.globalCompositeOperation="source-over";
    t.clearRect(0,0,1440,372);
    const glyphs = [
      "M37 2H58L62 10H96V22H3V10H41Z M21 25H38L29 43V98H13V60L2 70V49L13 38Z M50 25H68L65 30H94L90 48L85 61L75 74L86 80L98 83V99L79 94L63 85L47 94L33 98V83L43 80L52 74L41 60L33 65V47L42 40Z M57 43L51 50L64 65L72 56L77 43Z M59 46H70L72 52L65 59Z",
      "M22 2H38V7H62V2H78V7H97V17H78V20H62V17H38V20H22V17H3V7H22Z M10 22H90V52H45L42 55H97V65H81L88 69L98 72V84L86 80V92L81 97H66V87H71V80H58V99H42V80H29V97H14V80L2 84V72L12 69L19 65H3V55H24L28 52H10Z M25 30V33H75V30Z M25 41V44H75V41Z M34 65L28 70H42V66H58V70H72L66 65Z",
      "M15 1H31V14H47V28H31V46H46V96H2V46H15Z M17 60V81H31V60Z M52 1H68L70 26L97 22V37L71 41L73 55L80 44H96L80 71L85 80H88L98 69V90L91 98H79L69 85L49 99V80L62 70L56 43L48 44V30L54 29Z M73 2H89L95 18H79Z",
      "M20 2H37L19 31L26 30L31 22H47L20 62L37 59V73L2 79V65L17 44L3 46V31Z M2 85L38 79V92L2 99Z M49 1H65L66 17L76 16L71 3H86L92 15L97 14V27L67 31L68 39L97 35V48L70 52L73 63L80 52H96L80 76L85 84L98 73V91L90 98H79L69 86L55 95L41 99V84L54 78L62 72L55 54L40 56V43L52 41L51 33L41 34V21L50 19Z"
    ];
    t.save();
    t.fillStyle="#f3f7f3";
    if(globalThis.Locale?.english){
      t.setTransform(1,0,-.12,1.5,0,0);
      t.font="1000 253px Arial Black,Arial,sans-serif";
      t.fillText("NIGHTFRONT",40,213,1380);
    } else {
      t.setTransform(3.28,0,-.53,3.45,55,10);
      for(const glyph of glyphs){
        t.fill(new Path2D(glyph),"evenodd");
        t.translate(106,0);
      }
    }
    t.restore();
    t.globalCompositeOperation="destination-out";
    for(let i=0;i<3800;i++) {
      t.globalAlpha=.24+Math.random()*.68;
      t.fillRect(Math.random()*1440,Math.random()*365,Math.random()**6*10+1,Math.random()*4);
    }
    t.globalAlpha=1;
    for(const [x,y,dx] of [[0,79,285],[275,292,260],[576,158,138],[880,240,375],[1254,97,230]]) {
      t.beginPath();
      t.moveTo(x,y);
      t.lineTo(x+dx,y-7);
      t.lineTo(x+dx*.25,y+4);
      t.fill();
    }
  }

  function resize(onMenu) {
    const ratio = Math.min(devicePixelRatio,2160/innerWidth,1200/innerHeight);
    canvas.width = Math.round(innerWidth*ratio);
    canvas.height = Math.round(innerHeight*ratio);
    menu=onMenu;
    scene=Scenery.paint(canvas.width*(onMenu?1:1.28),canvas.height,onMenu);
    scene.sky?.addEventListener?.("contextrestored",restoreScene);
    scene.w=canvas.width*800/canvas.height;
    if(!menu)center(pan);
    c.setTransform(canvas.height/800,0,0,canvas.height/800,0,0);
  }

  function stroke(x,y,tx,ty,ink,size) {
    c.beginPath(); c.moveTo(x,y); c.lineTo(tx,ty);
    c.strokeStyle=ink; c.lineWidth=size; c.stroke();
  }

  function drawAt(x,y,id,side,w,t,move=false,flash=0,aim,barrel,deck) {
    c.save(); c.translate(x,y);
    Art.draw(c,id,side,w,t,move,flash,false,"#03060d",aim,barrel,deck);
    c.restore();
  }

  function wind(t) {
    for(let i=1;i<=64;i++) {
      let x = (i*167 + t*(10+i%11))%scene.w;
      let y = (i*353+sin(i+t*.7)*3)%scene.h;
      c.globalAlpha=(1+sin(i*352+t*.91))*.36;
      disk(c,x,y,i%3*.43+.62,i%9===0?"#ffcd6c":"#dffeff");
    }
    c.globalAlpha=1;
  }

  function panorama(t) {
    const {w,ridge}=scene;
    // A slow patrol crosses the disk, with two distant escorts.
    for(let i=2;i>=0;i--) {
      let x = w*(.714+i*.099)-sin(t*.074)*w*.045;
      let y = [314,215,176][i]+sin(t*.9+i)*6;
      const size = Math.min(w*.17,274)/(1+i*1.3);
      if(i===0) {
        c.save();
        const g=c.createLinearGradient(0,0,0,300);
        g.addColorStop(0,"#fffad9a3");g.addColorStop(1,"#effcff00");
        c.translate(x-size*.185,y-size*.047);
        c.rotate(.46+.16*sin(t*.7));
        c.fillStyle=g;
        c.beginPath();c.moveTo(0,0);c.lineTo(50,315);c.lineTo(-52,315);c.fill();
        c.restore();
      }
      drawAt(x,y,i===0?"heli":"fighter",1,size,t+i,true);
    }
    for(const [id,p,size] of [["sniper",.25,124],["rocket",.365,126],["tank",.647,495],["rifle",.865,161]]) {
      const x=w*p, width=Math.min(w*.29,size*(w<1450?.8:1));
      const y=ridge(x)+4;
      c.fillStyle="#03060d";
      c.beginPath();
      c.moveTo(x-width*.7,800);
      c.lineTo(x-width*.46,y-6);
      c.lineTo(x+width*.33,y-6);
      c.lineTo(x+width*.58,800);
      c.fill();
      drawAt(x,y,id,0,width,t+p);
    }
    // Red signal flares rising in the valley.
    for(let i=1;i<=56;i++) {
      const age=(i*.385+t*.114)%1;
      const x=((i*253)%w)+age*92+13*sin(i+age*6);
      const y=838-age*(147+i%7*36);
      c.globalAlpha=Math.sin(age*PI)*.95;
      const r=1+(i%4)*.43;
      glow(c,x,y,6*r,"#ff661ed1");
      stroke(x,y,x-1,y+1.4*r,"#ffd184",r);
    }
    c.globalAlpha=1;
  }

  // Keep the air corridor below the HUD, including the endpoints of projectile paths.
  function elevation(y) {
    const scale=fieldWidth()/viewport();
    return y<=78?y:78+(y-78)*Math.min(1,Math.max(.4,(349/scale-78)/163));
  }

  const depthOf=u=>12*Sim.visualFile(u);
  const turrets={tower:[4,66,22],flak:[-2,24,34],flakTower:[-5,33,35],fortress:[37,44,21]};
  function firingAngle(e) {
    const dir=e.side?-1:1;
    const [px,py]=turrets[e.id]||[0,e.y];
    return Math.atan2(py+elevation(e.platformY||0)-elevation(e.ty),(e.tx-(e.platformX??e.x))*dir-px);
  }

  // Project both ends of the fuselage through the same altitude compression
  // as its flight path. Crossing the low-altitude boundary stays continuous.
  function divePitch(y,angle=0) {
    const dy=30*sin(angle);
    return Math.atan2(elevation(y+dy)-elevation(y-dy),60*cos(angle));
  }

  function machineGun(e,age) {
    const dir=e.side?-1:1;
    let x=e.x,y=-elevation(e.y)-depthOf(e);
    if(turrets[e.id]){
      const angle=firingAngle(e);
      const [px,py,length]=turrets[e.id];
      x=(e.platformX??e.x)+dir*(px+cos(angle)*length);
      y=-py-elevation(e.platformY||0)+sin(angle)*length-depthOf(e);
    }else if(Sim.catalog[e.id]?.rammer && e.platformX!=null && e.platformY!=null){
      // The cannon is 23 forward and 4 below the centre of rotation.
      const angle=divePitch(e.platformY,e.diveAngle);
      x=e.platformX+dir*(23*cos(angle)-4*sin(angle));
      y=-elevation(e.platformY)-13+23*sin(angle)+4*cos(angle);
    }
    const p=age/e.duration, spread=sin(e.seq*379);
    const dx=e.tx-x+spread*5,dy=-elevation(e.ty)-(e.targetFile||0)*12-y+spread*6;
    const back=Math.max(0,p-.24);
    const a=x+p*dx,b=y+p*dy;
    const hue=e.seq%3===0?"#ffef9f":"#ff9828";
    stroke(x+back*dx,y+back*dy,a,b,"#ff800963",5);
    stroke(x+back*dx,y+back*dy,a,b,hue,2.15);
    stroke(a-dx*.055,b-dy*.055,a,b,"#fffce0",1.45);
    if(age<.061){
      glow(c,x,y,20+spread*6,"#ffba41");
      stroke(x,y,x+dx*.06,y+dy*.06,"#fff1ae",3.5);
    }
  }

  function fallingBomb(x,y,dx,dy,p) {
    const a=x+dx*p,b=y+dy*p*p;
    const behind=Math.max(0,p-.12);
    stroke(x+behind*dx,y+dy*behind*behind,a,b,"#fff5cd7e",2);
    c.translate(a,b);
    c.rotate(Math.atan2(2*p*dy,dx));
    c.fillStyle="#03070f";
    c.beginPath();
    c.ellipse(0,0,7,3.2,0,0,2*PI);c.fill();
    c.beginPath();c.moveTo(-5,0);c.lineTo(-10,-4);c.lineTo(-10,4);c.fill();
    c.fillStyle="#ffbd54";c.fillRect(2,-2.8,1.5,5.6);
    glow(c,-8,0,5,"#ffaf4b");
  }

  function engineTrail(x,y,team,id,t) {
    const dir=team?-1:1;
    const jet=id==="fighter";
    const a=x-dir*(jet?34:26), b=y-(jet?10:9);
    const g=c.createLinearGradient(a,b,a-dir*132,b);
    g.addColorStop(0,"#fff7dfe0");g.addColorStop(.22,"#d8eeff6c");g.addColorStop(1,"#d8eeff00");
    for(const m of [-1,1])stroke(a,b+m*2,a-132*dir,b+7*m,g,1.7);
    glow(c,a,b,16,"#ff9d22cf");
    stroke(a,b,a-dir*(12+4*sin(52*t)),b,"#ffcf74",3.3);
  }

  function divingJet(u,x,y,team,t,flash) {
    const pitch=divePitch(u.y,u.diveAngle);
    const dir=team?-1:1;
    c.save();
    c.translate(x,y-13);
    c.rotate(dir*pitch);
    // A propeller aircraft leaves wingtip vapour without a jet plume.
    const vapour=c.createLinearGradient(0,0,-92*dir,0);
    vapour.addColorStop(0,"#d7eeff99");
    vapour.addColorStop(1,"#a9dfff00");
    for(const h of [-1,1])stroke(0,h*12,-92*dir,h*15,vapour,1.35);
    drawAt(0,13,u.id,team,Art.widths[u.id],t,true,flash);
    c.restore();
  }

  function shot(e,age,side) {
    // Older snapshots also mark takeoff. Only draw actual wing ordnance.
    if(e.id==="carrier" && !e.flyover)return;
    const d=Sim.catalog[e.id];
    const effect=d?.effect;
    if(e.automatic || d?.automatic){
      if(age<e.duration)machineGun(e,age);
      return;
    }
    const duration=Math.max(e.duration,
      ({flame:.46,tesla:.27,laser:.29,rail:.32,sonic:.46,frost:.31,prism:.32,psychic:.48,net:.35,acid:.39})[effect]||0);
    if(age>=duration)return;
    const x=e.x,y=-elevation(e.y)-depthOf(e),tx=e.tx,ty=-elevation(e.ty)-(e.targetFile||0)*12,dx=tx-x,dy=ty-y;
    const p=age/duration;
    c.save();
    if(e.flyover || (e.id==="bomber"||e.id==="veil") || e.id==="zeppelin"){
      fallingBomb(x,y,dx,dy,p);
    }else if(effect==="flame"){
      // Moving tongues of flame taper at the nozzle and spread along the ground.
      const front=Math.min(1,p*2.7), tail=Math.max(0,p*2.4-1.4);
      for(let j=0;j<4;j++) {
        const length=(front-tail)*(1-.1*j);
        c.fillStyle=["#e9431099","#ff590a","#ffb11b","#fff5b3"][j];
        c.globalAlpha=Math.min(1,4*(1-p));
        c.beginPath();
        for(const dir of [-1,1]){
          for(let i=0;i<=26;i++){
            const u=dir<0?i/26:1-i/26;
            const f=tail+length*u;
            const turbulence=sin(25*f-22*p+dir)+.6*sin(51*f-19*p+dir);
            const width=(3+22*f)*(1-j*.235)*Math.sin(PI*u)**.36*(1+turbulence*.31);
            const curl=sin(f*16-p*13)*f*7-8*f;
            c.lineTo(x+f*dx,y+f*dy+dir*width+curl);
          }
        }
        c.fill();
      }
      for(let i=0;i<13;i++){
        const f=(p*1.9+i*.378)%1;
        if(f<tail||f>front)continue;
        const a=x+dx*f, b=y+dy*f-6*f+sin(i*13)*f*31;
        stroke(a,b,a+6*Math.sign(dx),b-1,"#ffc54d",1.6);
      }
      glow(c,x,y,33,"#ffd25b");
    }else if(effect==="tesla") {
      c.globalAlpha=1-p*.86;
      c.beginPath();
      c.moveTo(x,y);
      const n=Math.ceil(Math.hypot(dx,dy)/19)+2;
      for(let i=1;i<n;i++){
        const f=i/n,offset=sin(e.seq+i*7.7+Math.floor(age*25))*11;
        c.lineTo(x+dx*f+offset,y+dy*f+offset*1.23);
      }
      c.lineTo(tx,ty);
      for(const [width,ink] of [[12,"#573cff46"],[5,"#8283ff"],[2,"#effaff"]]){
        c.strokeStyle=ink;c.lineWidth=width;c.stroke();
      }
      glow(c,tx,ty,35,"#c5b3ff");
    }else if(effect==="prism"){
      c.globalAlpha=1-p*.9;
      const len=Math.max(1,Math.hypot(dx,dy));
      for(const i of [-1,1]) {
        const v=i*(1.4+3*p);
        stroke(x,y,tx+dy/len*v,ty-dx/len*v,i<0?"#fb63ff":"#5defff",2.8);
      }
      stroke(x,y,tx,ty,"#a38aff69",14);
      stroke(x,y,tx,ty,"#fff9ff",2.7);
      glow(c,tx,ty,31,"#f1baff");
    }else if(effect==="psychic"){
      c.translate(x,y);c.rotate(Math.atan2(dy,dx));
      const len=Math.hypot(dx,dy);
      for(let i=0;i<5;i++){
        const k=p*1.7-i*.16;
        if(k<=0 || k>=1)continue;
        c.strokeStyle=i%2?"#febbff":"#dd60ff";c.lineWidth=2.8;
        c.beginPath();c.ellipse(k*len,0,4+k*6,6+k*17,0,0,PI*2);c.stroke();
      }
      glow(c,len,0,43*(1-p),"#bd32ffbf");
    }else if(effect==="acid" || effect==="net"){
      const net=effect==="net", ink=net?"#8feeff":"#a8ff62";
      const a=x+p*dx,b=y+p*dy;
      glow(c,a,b,29,ink);
      if(net){
        c.translate(a,b);c.rotate(p*PI*1.6);c.scale(.25+p,.25+p);
        for(let j=-2;j<=2;j++){
          stroke(j*8,-16,j*8,16,ink,1.6);
          stroke(-16,j*8,16,j*8,ink,1.6);
        }
      }else{
        disk(c,a,b,6,"#dfff8d");
        for(let j=1;j<6;j++)disk(c,a-j*6*Math.sign(dx),b+sin(j*9+p*9)*5,5-j*.7,ink);
      }
    }else if(effect==="rail" || effect==="laser"){
      const rail=effect==="rail", ink=rail?"#4cfcff":"#ff4059";
      const width=rail?8:2+(e.focus||1);
      c.globalAlpha=rail?1-p:1-p*.5;
      stroke(x,y,tx,ty,ink+"52",width*2.8);
      stroke(x,y,tx,ty,ink,width);
      stroke(x,y,tx,ty,"white",width*.31);
      glow(c,x,y,width*6,ink);
      glow(c,tx,ty,width*5,ink);
    }else if(effect==="sonic"){
      c.globalAlpha=1-p*.7;
      c.translate(x,y);c.rotate(Math.atan2(dy,dx));
      for(let i=0;i<4;i++) {
        const k=p-.095*i;
        if(k<=0)continue;
        c.strokeStyle=i%2?"#fff4a2":"#fffbe4";c.lineWidth=4-i*.6;
        c.beginPath();c.arc(k*Math.hypot(dx,dy)-70,0,70,-.27-k*.45,.27+k*.45);c.stroke();
      }
    }else {
      const missile=d?.missile, ice=effect==="frost";
      // Only indirect weapons supply an arc. Direct rounds stay on the
      // muzzle-to-impact line regardless of calibre, splash or guidance.
      const arc=e.arc||0;
      const tip=q=>[x+q*dx,y+q*dy-4*q*(1-q)*arc];
      const [a,b]=tip(p),[m,n]=tip(Math.max(0,p-(missile?.16:.57)));
      if(missile && arc>45){
        for(let i=1;i<=8;i++){
          const f=p-.038*i;
          if(f<=0)break;
          disk(c,...tip(f),2+i*.57,"#e5f1f72d");
        }
      }
      stroke(m,n,a,b,ice?"#42d9ff":missile?"#ff9539":"#ffcc72",ice?7:missile?4:2);
      stroke(m,n,a,b,"#fffbdc",missile||ice?1.8:1);
      glow(c,a,b,missile||ice?21:8,ice?"#b4ffff":"#ffac22e3");
      if(ice)disk(c,a,b,6,"#c5ffff");
      if(age<.09)glow(c,x,y,21,ice?"#97f6ff":"#ffb75d");
    }
    c.restore();
  }

  function explosion(e,age) {
    if(age>.66)return;
    const r=e.radius, f=Math.min(1,age/.24);
    const x=e.x, y=-elevation(e.y);
    c.save();
    c.globalAlpha=1-age/.66;
    for(let i=0;i<7;i++){
      const drift=sin(e.seq*21+i*9.34);
      const a=x+drift*r*.52*f, b=y-age*(47+6*i);
      disk(c,a,b,(.06+.16*f)*r,"#2431468a");
    }
    if(f<1) {
      const shock=r*(1-(1-f)**3);
      c.globalAlpha=1-f;
      c.strokeStyle="#ffe6ae";c.lineWidth=2.2;
      c.beginPath();c.ellipse(x,-3,shock,Math.max(2,shock*.19),0,0,PI*2);c.stroke();
      glow(c,x,y,r*.88,"#ffaf21f8");
      for(let i=0;i<12;i++) {
        const a=sin(e.seq*171+i*7.11), b=cos(i*11.2);
        const dx=r*a*(.23+f*.72), dy=r*f*(.15+Math.abs(b)*.53);
        disk(c,x+dx*.5,y-dy*.54,r*(1-f)*.21,i%2?"#ff7821":"#ffe8a4");
        stroke(x+dx*.75,y-dy*.75,x+dx,y-dy,"#ffda86",1.9);
      }
      disk(c,x,y,r*.18*(1-f),"#fff5d3");
    }
    c.restore();
  }

  function effects(s,side,events) {
    const center=local(pan,side), radius=viewport()/2+145;
    let clouds;
    // At the army limit a single wave can release 720 bombs. Coalesce
    // simultaneous, overlapping effects only. Never edit the simulation queue.
    const clusters=s.events.length>160?new Set():null;
    for (const e of events) {
      if (Math.abs(e.x-center)>radius && (e.tx==null ||
          (e.tx-center)*(e.x-center)>0 && Math.abs(e.tx-center)>radius)) continue;
      const age=s.time-e.time;
      const x=e.x, y=-elevation(e.y);
      if(age<0 || !Sim.eventVisible(s,side,e)) continue;
      if(e.type==="hit" && Sim.catalog[e.id]?.suicide && !e.automatic)continue;
      // A chain reaction can destroy a whole packed formation in a tick.
      // Merge overlapping clouds without culling nearby airborne bursts.
      if(e.charge && s.events.length>24) {
        const key=[e.id,Math.round(x/32),Math.round(y/24),Math.round(e.time*8)].join("/");
        clouds??=new Set();
        if(clouds.has(key))continue;
        clouds.add(key);
      }else if(clusters && (e.type==="shot" || e.type==="hit" || e.type==="death" || e.type==="wingLoss")){
        const key=[e.type,e.id,e.side,Math.round(x/16),Math.round(y/16),
          Math.round((e.tx??x)/16),Math.round((e.ty??0)/16),Math.round(e.time*15)].join("/");
        if(clusters.has(key))continue;
        clusters.add(key);
      }
      if(e.type==="shot") shot(e,age,side);
      if(e.type==="wingLoss" && age<.4) {
        const p=age/.4;
        c.save();
        c.globalAlpha=1-p;
        glow(c,x,y,20-11*p,"#ff9124");
        disk(c,x,y,4*(1-p),"#fff5c4");
        for(let i=0;i<6;i++) {
          const a=(e.seq??x)+i*2.4;
          const dx=cos(a)*(18+i*2),dy=sin(a)*20;
          const fall=21*p*p;
          stroke(x+dx*p,y+dy*p+fall,x+dx*(p+.2),y+dy*(p+.2)+fall,i%2?"#ff9634":"#ffe7a4",1.6);
        }
        c.restore();
      }
      if((e.type==="sell"||e.type==="income") && age<.84 && side===e.side) {
        c.save();
        c.translate(x,y-68-age*30);
        if(side)c.scale(-1,1);
        c.globalAlpha=Math.min(1,(.84-age)*3);
        c.fillStyle="#ffdc74";c.strokeStyle="#1a202e";
        c.font="bold 17px Arial";c.textAlign="center";c.lineWidth=3;
        c.strokeText("+"+e.amount,0,0);c.fillText("+"+e.amount,0,0);
        c.restore();
      }
      if(e.type==="merge" && age<1.1) {
        c.save();
        c.translate(x,y-96-age*28);
        if(side)c.scale(-1,1);
        c.globalAlpha=Math.min(1,(1.1-age)*3);
        c.fillStyle="#ffe08c";c.strokeStyle="#0b1b31";c.lineWidth=3;
        c.font="bold 17px Arial";c.textAlign="center";
        const label=tr("合并 ↑ "+e.level+" 级");
        c.strokeText(label,0,0);c.fillText(label,0,0);
        c.restore();
      }
      if(e.type==="spawn" && age<.8) {
        c.globalAlpha=1-age/.8;
        c.strokeStyle=color[e.side^side];
        c.lineWidth=2;
        c.beginPath(); c.ellipse(x,y-4,14+age*36,5+age*7,0,0,PI*2); c.stroke();
      }
      if(e.type==="heal" && age<.55) {
        c.globalAlpha=1-age/.55;
        stroke(x,y,e.tx,-elevation(e.ty),"#55fbc4",2);
        c.fillStyle="#6affb8";
        c.fillRect(e.tx-7,-elevation(e.ty)-28-age*22,14,4);
        c.fillRect(e.tx-2,-elevation(e.ty)-33-age*22,4,14);
      }
      if(e.type==="death" || e.type==="hit") {
        // LAN frames retain deaths even when trimming duplicate impacts.
        if(e.charge){Art.chargeCloud(c,e,age,elevation(e.y),Sim.catalog[e.id]?.ramRadius);continue;}
        if(e.radius){explosion(e,age);continue;}
        const death=e.type==="death";
        const effect=Sim.catalog[e.id]?.effect;
        if(!death && (e.automatic || Sim.catalog[e.id]?.automatic)) {
          if(age<=.17){
            c.save();
            c.globalAlpha=1-age/.17;
            glow(c,x,y,17,"#ffc659");
            for(let i=0;i<4;i++){
              const a=e.seq*13+i*2.1;
              stroke(x+cos(a)*age*112,y+sin(a)*age*112,x+cos(a)*age*161,y+sin(a)*age*161,"#ffecb7",1.65);
            }
            c.restore();
          }
          continue;
        }
        if(!death && ((e.id==="bomber"||e.id==="veil")||e.id==="zeppelin")){
          if(age<1.2){
            c.save();
            const k=(e.id==="bomber"||e.id==="veil")?1:1.35;
            c.translate(x,y);c.scale(k,k);
            c.globalAlpha=(1-age/1.2)*.73;
            for(let i=0;i<9;i++){
              const dir=e.seq+i*2.17, h=6+age*(38+i*7);
              disk(c,cos(dir)*h*.49,-h,9+age*17,"#172439ae");
            }
            if(age<.43){
              const f=1-age/.43;
              c.globalAlpha=f;
              glow(c,0,-18,100,"#ff8d17");
              for(let i=0;i<13;i++) {
                const dx=sin(i*7+e.seq),dy=.52+.4*cos(i*5);
                const h=(1-f)*78*dy;
                disk(c,dx*h*.7,-h,(17+dy*10)*f,"#ff6719bd");
                disk(c,dx*h*.7,-h,17*f,"#fff191");
              }
            }
            c.restore();
          }
          continue;
        }
        if(!death && (effect==="frost" || effect==="sonic")){
          if(age<.54){
            c.save();
            c.globalAlpha=1-age/.54;
            c.strokeStyle=effect==="frost"?"#83faff":"#fff4a2";c.lineWidth=3;
            c.beginPath();c.ellipse(x,y,190*age,63*age,0,0,2*PI);c.stroke();c.restore();
          }
          continue;
        }
        const strength=death?(Sim.catalog[e.id]?.kind==="inf"?.53:1.1):(Sim.catalog[e.id]?.missile?.48:.2);
        const p=age/(strength+.10);
        if(p>=1) continue;
        if(death) {
          c.globalAlpha=(1-p)*.62;
          for(let i=0;i<6;i++) disk(c,x+sin(i*8)*27*p,y-14-p*(30+9*i),8+p*26,"#17202d");
        }
        c.globalAlpha=1-p;
        glow(c,x,y,102*strength,"#ff8526");
        if (p<.46) {
          disk(c,x,y,34*strength*(1-p),"#ff932f");
          disk(c,x,y,23*strength*(1-p),"#fff4b2");
        }
        for(let i=0;i<10;i++) {
          const dir=e.seq+i*2.39;
          const len=(i+3)*9*strength;
          const a=cos(dir)*len, b=-Math.abs(sin(dir))*len;
          stroke(x+a*p,y+b*p+54*p*p*strength,x+a*(p+.06),y+b*(p+.06)+54*p*p*strength,
            i%3?"#ffd35b":"#ff601c",2*strength+1);
        }
      }
      c.globalAlpha=1;
    }
  }

  const fieldWidth=()=>800*innerWidth/innerHeight;
  const viewport=()=>zoom===1?Math.max(910,fieldWidth()/1.65):Math.max(695,fieldWidth()/2.02);
  const local=(x,side)=>side?Sim.WIDTH-x:x;
  const worldAt=clientX=>pan+(clientX/innerWidth-.5)*viewport();
  let inset=0,farInset=0;
  function bounds(s,side){
    inset=s?.range?Sim.WIDTH/2-2600:Sim.mapStart(s,side);
    farInset=s?.range?inset:Sim.mapStart(s,1-side);
  }
  function center(x,s,side){
    if(s)bounds(s,side);
    const half=viewport()/2;
    pan=limit(x,inset+half,Sim.WIDTH-farInset-half);
  }
  function drag(dx) {
    center(pan-dx*viewport()/innerWidth);
  }
  function magnify(pos) {
    const target=pos===null?0:worldAt(pos*innerWidth);
    zoom=zoom===1 && pos!==null?2:1;
    center(target);
    return zoom>1;
  }
  // Positions read from the field use the player's local axis on both phones.
  function hitSite(id,position,clientX,clientY) {
    const width=Art.widths[id];
    const height=(scene.h+1-clientY*800/innerHeight)*viewport()/scene.w;
    return Math.abs(worldAt(clientX)-position)<=width/2+10 &&
      height>=-18 && height<=Math.max(52,width*Art.ratios[id])+14;
  }
  function pickBuildings(s,side,clientX,clientY) {
    const x=worldAt(clientX);
    return s.units.filter(u=>u.side===side && !Sim.catalog[u.id].speed &&
      hitSite(u.id,local(u.x,side),clientX,clientY))
      .sort((a,b)=>Math.abs(local(a.x,side)-x)-Math.abs(local(b.x,side)-x) || a.uid-b.uid);
  }

  function hitBounds(u,side) {
    const factor=innerWidth/viewport();
    const x=innerWidth/2+(local(u.x,side)-pan)*factor;
    const y=(scene.h+1)*innerHeight/800-(elevation(u.y)+depthOf(u))*factor;
    const w=Art.widths[u.id]*factor, h=w*Art.ratios[u.id];
    return {x,y:y-h/2,w:w/2,h:h/2};
  }

  function pickUnit(s,side,x,y,enemy) {
    let closest, best=Infinity;
    for(const u of s.units) {
      if((u.side!==side)!==enemy || u.returning || !Sim.visible(s,side,u) || (!enemy && (u.convoy || !Sim.catalog[u.id].speed)))continue;
      const b=hitBounds(u,side);
      const dx=Math.abs(b.x-x),dy=Math.abs(b.y-y);
      const score=dx+dy;
      if(dx<=b.w+11 && dy<=b.h+12 && score<best){closest=u;best=score;}
    }
    return closest;
  }
  function inBox(s,side,box) {
    const {x1,y1,x2,y2}=box;
    const row=Math.abs(y2-y1)<18;
    return s.units.filter(u=>{
      if(u.convoy || u.side!==side || u.returning || !Sim.catalog[u.id].speed)return false;
      const b=hitBounds(u,side);
      return b.x+b.w*.65>=Math.min(x1,x2) && b.x-b.w*.65<=Math.max(x1,x2) &&
        b.y+b.h+(row?15:4)>=Math.min(y1,y2) && b.y-b.h-(row?15:4)<=Math.max(y1,y2);
    }).map(u=>u.uid);
  }

  function construction(s,side,plan) {
    for(const q of s.teams[side].queue) {
      if(!Number.isFinite(q.position) || Math.abs(q.position-pan)>viewport()/2+90) continue;
      const d=Sim.catalog[q.id], x=q.position;
      c.save();
      c.globalAlpha=.45;
      drawAt(x,0,q.id,0,d.width,0);
      c.globalAlpha=1;
      const y=-d.width*Art.ratios[q.id]-10;
      c.fillStyle="#10192e"; c.fillRect(x-17,y,34,6);
      c.fillStyle="#ffcb59"; c.fillRect(x-16,y+1,32*(1-q.left/q.time),4);
      c.restore();
    }
    if(!plan)return;
    const {id,position:x,error}=plan, d=Sim.catalog[id];
    const ink=error?"#ff6955":color[0];
    const lo=Sim.mapStart(s,side)+Sim.BUILD_MIN, hi=s.teams[side].buildEdge;
    const spots=s.units.filter(u=>!Sim.catalog[u.id].speed && u.side===side)
      .map(u=>({id:u.id,position:local(u.x,side)})).concat(s.teams[side].queue);
    c.fillStyle="#1dffb327";
    c.fillRect(lo,-72,hi-lo,72);
    stroke(lo,-6,hi,-6,"#53ffd9",3);
    stroke(hi,0,hi,-95,"#53ffd9",2);
    c.fillStyle="#53ffd9";
    c.beginPath();c.moveTo(hi,-95);c.lineTo(hi+20,-88);c.lineTo(hi,-81);c.fill();
    const stops=[];
    for(const p of spots){
      if(!Number.isFinite(p.position) || Math.abs(p.position-pan)>viewport()/2+100) continue;
      const margin=Sim.spacing(id,p.id);
      const min=Math.max(lo,p.position-margin), max=Math.min(hi,p.position+margin);
      c.fillStyle="#ff482740";
      c.fillRect(min,-72,max-min,72);
      stroke(min,-6,max,-6,"#ff5849",4);
      for(const edge of [p.position-margin,p.position+margin]){
        if(edge>=lo && edge<=hi && spots.every(q=>!Number.isFinite(q.position) ||
          Math.abs(q.position-edge)+1e-8>=Sim.spacing(id,q.id)))stops.push(edge);
      }
    }
    for(const edge of stops){
      stroke(edge,-13,edge,-1,"#04282f",6);
      stroke(edge,-12,edge,-2,"#8affdd",3);
    }
    if(x===null)return;
    c.fillStyle=ink+"40";c.fillRect(x-d.width/2,-98,d.width,98);
    c.setLineDash([5,4]);
    if(d.range>0){
      stroke(x-d.range,-83,x+d.range,-83,ink,1.7);
      for(const edge of [x-d.range,x+d.range])stroke(edge,-85,edge,-3,ink,2);
    }
    c.setLineDash([]);
    stroke(x-d.width/2,-3,x+d.width/2,-3,ink,5);
    c.save(); c.translate(x,0);
    if(!plan.dragging) {
      const half=d.width/2+12;
      for(const dir of [-1,1]){
        stroke(dir*half,-29,dir*(half+8),-37,ink,3);
        stroke(dir*half,-45,dir*(half+8),-37,ink,3);
      }
    }
    Art.draw(c,id,0,d.width,0,false,0,true,ink);
    c.fillStyle=ink;
    c.beginPath();c.moveTo(-8,-105);c.lineTo(0,-97);c.lineTo(8,-105);c.fill();
    c.restore();
  }

  // Support flights are a visual formation, outside both armies' target lists.
  // The 13 impacts share the simulation's fixed strip, even when the camera moves.
  function strikePass(area,age,team) {
    const span=area.right-area.left;
    const hue=team?"#ff7058":"#ffce59";
    c.save();
    const facing=team?-1:1;
    const base=team?Sim.WIDTH-area.right:area.left;
    c.translate(base+team*span,0);
    c.scale(facing,1);
    c.globalAlpha=Math.min(1,age*5,Math.max(0,(3.8-age)*2.5));
    const haze=c.createLinearGradient(0,-92,0,0);
    haze.addColorStop(0,hue+"00");
    haze.addColorStop(1,hue+"55");
    c.fillStyle=haze;
    c.fillRect(0,-92,span,92);
    c.setLineDash([8,8]);
    stroke(0,-5,span,-5,hue,2);
    for(const x of [0,span])stroke(x,-4,x,-78,hue,2);
    c.setLineDash([]);
    const step=span/13;
    const drift=1.6/12;
    const jets=[
      {x:4,y:176},
      {x:-95,y:209},
      {x:-115,y:136},
    ];
    const front=step*.5+(age-1.4)*step/drift+158;
    for(let i=0;i<13;i++){
      const since=age-1.4-i*drift;
      const x=(i+.5)*step;
      const jet=jets[i%3];
      if(since<0){
        c.save();
        c.globalAlpha*=.4+.45*Math.cos(since*8)**2;
        c.beginPath();c.ellipse(x,-5,24,5,0,0,PI*2);
        c.strokeStyle=hue;c.lineWidth=1.8;c.stroke();
        stroke(x-6,-15,x,-9,hue,2);stroke(x,-9,x+6,-15,hue,2);
        c.restore();
      }
      if(since<0 && since>=-.57){
        const dx=.57*step/drift-158-jet.x-8;
        const height=elevation(jet.y)+9;
        c.save();
        fallingBomb(x-dx,-height,dx,height,1+since/.57);
        c.restore();
      }
      if(since<0 || since>.95)continue;
      c.save();
      c.translate(x,-3);
      c.globalAlpha*=1-since/.95;
      for(let j=0;j<10;j++){
        const a=sin(i*72+j*4.71);
        const h=since*(47+j*8);
        disk(c,a*h*.45,-h*.9,10+since*16,"#19223685");
      }
      if(since<.42){
        const f=since/.42;
        glow(c,0,-17,96,"#ff8b29");
        c.globalAlpha*=1-f;
        for(let j=0;j<12;j++){
          const a=i*3+j*2.3;
          const sect=sin(a)*(.6+cos(j)*.36);
          const h=(36+31*Math.abs(cos(a)))*f;
          const b=sect*h;
          disk(c,b,-h,22-f*9,"#ff8321cd");
          disk(c,b,-h,15-f*10,"#fff1a4");
          stroke(b*1.8,-h*1.55,b*2,-h*1.8,"#ffe296",1.6);
        }
      }
      c.restore();
    }
    for(const jet of jets){
      const x=front+jet.x,y=-elevation(jet.y);
      const g=c.createLinearGradient(x-33,y,x-210,y);
      g.addColorStop(0,"#c0edffbf");
      g.addColorStop(1,"#bdeaff00");
      stroke(x-34,y-21,x-208,y-20,g,2.5);
      stroke(x-30,y-11,x-211,y-8,g,1.8);
      c.save();
      c.translate(x,y);
      c.scale(facing,1);
      Art.draw(c,"strike",team,112,age+jet.x,true);
      c.restore();
    }
    c.restore();
  }

  // A dim, wind-blown cloud bank sits behind visible units. Its edge is
  // cosmetic only. The simulator decides which objects and sounds exist.
  function fogBands(s,side) {
    if(s.winner!==null)return [];
    const result=[];
    // Render vacant building plots without granting scouting information.
    let x=s.attacker===side?Math.min(s.shortMap?12*Sim.SCREEN:6*Sim.SCREEN,s.teams[side].buildEdge):0;
    const end=Sim.WIDTH-Sim.keepEdge(s,1-side);
    for(const band of s.teams[side].sightBands){
      if(band.left>=end)break;
      if(band.left>x)result.push({left:x,right:band.left});
      x=Math.max(x,band.right);
    }
    if(x<end)result.push({left:x,right:end});
    return result;
  }

  function fog(left,right,t) {
    if(left>pan+viewport()/2+95 || right<pan-viewport()/2-95)return;
    c.save();
    const width=right-left;
    const g=c.createLinearGradient(left-24,0,right+24,0);
    const fade=Math.min(.5,110/(width+48));
    g.addColorStop(0,"#07132a00");
    g.addColorStop(fade,"#061026dd");
    if(right<Sim.WIDTH) {
      g.addColorStop(1-fade,"#061026dd");
      g.addColorStop(1,"#07132a00");
    }
    c.fillStyle=g;c.fillRect(left-24,-590,width+48,598);
    const stripe=c.createLinearGradient(0,-160,0,0);
    stripe.addColorStop(0,"#b6d5ff00");stripe.addColorStop(1,"#c0e2ff8f");
    for(const edge of [left,right]) {
      if(edge===Sim.WIDTH || Math.abs(edge-pan)>viewport()/2+150)continue;
      c.setLineDash([5,6]);stroke(edge,-160,edge,0,stripe,1.2);
      c.setLineDash([]);
      for(let i=0;i<10;i++) {
        const x=edge+(edge===left?1:-1)*(75+sin(t*.7+i*17)*24+23*sin(i*.4+t*.2));
        const radius=Math.min(91+sin(i*236)*19,width*.66);
        if(radius>5)glow(c,x,-i*36,radius,"#17284196");
      }
    }
    c.beginPath();c.rect(left,-590,width,598);c.clip();
    for(let i=0;i<width/38;i++){
      const x=left+((i*161+t*6)%width),y=-5-(i*73)%223;
      if(Math.abs(x-pan)>viewport()/2+34)continue;
      stroke(x,y,x+8+(i%4)*7,y-1,"#a7cafa1f",1.6);
    }
    c.restore();
  }

  function canopy(x,y,ink,t,w) {
    c.save();
    c.translate(x,y);
    c.rotate(sin(t*3+x)*.11);
    c.scale(w/32,w/32);
    for(const a of [-31,-11,11,31])stroke(0,0,a,-32,"#ddf1fccc",1.15);
    c.fillStyle="#061224";c.strokeStyle=ink;c.lineWidth=1.35;
    c.beginPath();c.moveTo(-32,-32);c.bezierCurveTo(-29,-68,29,-68,32,-32);
    for(let i=0;i<4;i++)c.quadraticCurveTo(24-i*16,-38,16-i*16,-32);
    c.closePath();c.fill();c.stroke();
    c.fillStyle=ink;c.beginPath();c.moveTo(-14,-34);c.quadraticCurveTo(-10,-58,0,-58);
    c.quadraticCurveTo(10,-58,14,-34);c.quadraticCurveTo(0,-38,-14,-34);c.fill();
    c.restore();
  }

  const aimColor={cruise:"#ffae50",repair:"#79ffaf",shield:"#ffdb78",emp:"#d8acff"};

  function symbol(id,x,y,ink,r) {
    c.save();c.translate(x,y);c.scale(r/12,r/12);
    c.fillStyle=ink;
    if(id==="cruise"){
      c.beginPath();c.arc(0,0,6,0,2*PI);c.strokeStyle=ink;c.lineWidth=2;c.stroke();
      stroke(-9,0,9,0,ink,1.5);stroke(0,-9,0,9,ink,1.5);
    }else if(id==="shield"){
      c.beginPath();c.moveTo(0,-8);c.lineTo(7,-5);c.quadraticCurveTo(7,4,0,8);
      c.quadraticCurveTo(-7,4,-7,-5);c.closePath();c.fill();
    }else if(id==="emp"){
      c.beginPath();c.moveTo(2,-9);c.lineTo(-7,2);c.lineTo(-1,2);
      c.lineTo(-3,9);c.lineTo(7,-2);c.lineTo(1,-2);c.closePath();c.fill();
    }else{
      stroke(-7,0,7,0,ink,4);stroke(0,-7,0,7,ink,4);
    }
    c.restore();
  }

  // The area is only used for targeting. Once cast, badges follow the
  // captured IDs even when the troops move out of the original area.
  function aimField(s,side,preview,scale) {
    if(!aimColor[preview?.id] || !Number.isFinite(preview.position))return null;
    const {id, position}=preview;
    const area=Tactics.zone(s,side,id,position);
    const left=local(side?area.right:area.left,side), width=area.right-area.left;
    const right=left+width, top=-Math.min(234,(scene.h-202)/scale);
    const valid=preview.valid;
    const ink=valid?aimColor[id]:"#ff7867";
    c.save();
    // A light wash behind the silhouettes leaves both ground and air readable.
    const wash=c.createLinearGradient(0,top,0,0);
    wash.addColorStop(0,ink+"08");
    wash.addColorStop(.65,ink+"20");
    wash.addColorStop(1,ink+"54");
    c.fillStyle=wash;c.fillRect(left,top,width,-top);
    c.setLineDash([6,5]);
    stroke(left,top,right,top,ink+"9c",1.5);
    for(const x of [left,right])stroke(x,top,x,0,ink+"ee",2);
    c.restore();
    const ids=new Set(Tactics.aimTargets(s,side,id,position).map(u=>u.uid));
    return {id,left,right,top,ink,valid,ids,position};
  }

  // Public ground warning. Incoming direction mirrors on the guest screen.
  function cruisePass(m,now,side){
    const p=limit((now-m.start)/(m.due-m.start),0,1);
    const x=local(m.x,side),dir=m.side===side?1:-1;
    const a=local(side?m.right:m.left,side),b=a+m.right-m.left;
    const ink=dir===1?"#ffca65":"#ff6354";
    c.save();
    const h=10+8*(1-p);
    c.fillStyle=ink+"38";c.strokeStyle=ink;c.lineWidth=2;
    c.beginPath();c.ellipse((a+b)/2,-4,(b-a)/2,h,0,0,PI*2);c.fill();c.stroke();
    for(const edge of [a,b])stroke(edge,-4,edge,-28,ink,3);
    stroke(x,-42,x,0,ink,2);
    disk(c,x,-50,18,"#07192c");
    c.beginPath();c.arc(x,-50,17,-PI/2,PI*2*(1-p)-PI/2);c.stroke();
    c.font="bold 15px Arial";c.fillStyle="#fff";c.textAlign="center";
    c.fillText(Math.max(0,m.due-now).toFixed(1),x,-45);
    // Shallow approach and terminal dive. Trail samples follow the same path.
    const path=t=>[x-dir*(1-t)*560,-6-175*(1-t**4)];
    for(let i=1;i<=14;i++){
      const t=p-i*.012;
      if(t>=0)stroke(...path(t),...path(t+.012),i<4?"#ffe795":"#d6e7ff60",5-i*.22);
    }
    c.translate(...path(p));c.scale(dir,1);c.rotate(Math.atan2(700*p**3,560));
    glow(c,-13,0,15,"#ff8729");stroke(-23,0,-9,0,"#fff1ad",3);
    c.fillStyle="#061324";c.strokeStyle=ink;c.lineWidth=1.4;
    c.beginPath();c.moveTo(15,0);c.lineTo(6,-4);c.lineTo(-7,-4);c.lineTo(-13,-8);
    c.lineTo(-11,0);c.lineTo(-13,8);c.lineTo(-7,4);c.lineTo(6,4);c.closePath();c.fill();c.stroke();
    c.restore();
  }

  function aimBounds(s,side,r) {
    const {left,right,top,ink}=r;
    c.save();
    // The front line is wider than the draggable selection area.
    const front=Sim.strikeZone(s,side);
    const a=local(side?front.right:front.left,side), b=a+front.right-front.left;
    stroke(a,-4,b,-4,"#05221e",5);
    const base=aimColor[r.id];
    stroke(a,-4,b,-4,base,2);
    for(let x=a;x<b;x+=26)stroke(x,-4,x,-10,base,1.6);
    for(const edge of [a,b]) {
      stroke(edge,top,edge,-3,base+"a6",2);
      stroke(edge,-29,edge,-3,base,4);
    }
    for(const [x,dir] of [[left,1],[right,-1]]) {
      for(const [y,dy] of [[top,1],[0,-1]]){
        stroke(x,y,x+dir*18,y,ink,3);
        stroke(x,y,x,y+dy*18,ink,3);
      }
    }
    stroke(left,1,right,1,ink,4);
    const x=r.id==="cruise"?r.position:(left+right)/2, y=top+2;
    if(r.id==="cruise")stroke(x,top,x,0,ink,1.4);
    disk(c,x,y,13,"#031722ee");
    c.beginPath();c.arc(x,y,12,0,2*PI);
    c.lineWidth=2.5;c.strokeStyle=ink;c.stroke();
    if(r.valid){
      symbol(r.id,x,y,ink,12);
    } else {
      stroke(x-5,y-5,x+5,y+5,ink,3);stroke(x-5,y+5,x+5,y-5,ink,3);
    }
    c.restore();
  }

  function aimMarker(s,u,x,y,height,preview,locked,enemy) {
    const marked=preview?.ids.has(u.uid);
    if(locked || marked) {
      const cx=x+17, cy=y-height-21;
      const ink=marked?preview.ink:aimColor.repair;
      disk(c,cx,cy,8.5,"#051922ed");
      symbol(marked?preview.id:"repair",cx,cy,ink,8);
      if(locked){
        const remaining=limit((locked.end-s.time)/(locked.end-locked.start),0,1);
        c.beginPath();c.arc(cx,cy,7.7,-PI/2,2*PI*remaining-PI/2);
        c.strokeStyle=ink;c.lineWidth=1.8;c.stroke();
      }
    }
    // Use the actual restored HP, including the last tick after the field ends.
    if(enemy || !(u.repairUntil>s.time && u.repairAmount>0))return;
    const k=limit((u.repairUntil-s.time)/.85,0,1);
    const cy=u.y>=110?y+15+k*12:y-height-53+k*20;
    c.save();
    c.globalAlpha=Math.min(1,k*3);
    c.font="bold 16px Arial";c.textAlign="center";c.lineWidth=3;
    c.strokeStyle="#03251e";c.fillStyle="#a0ffbf";
    c.strokeText("+"+u.repairAmount,x,cy);c.fillText("+"+u.repairAmount,x,cy);
    c.restore();
  }

  function reinforcements(s,side,t,preview) {
    const map=x=>local(x,side);
    if(typeof preview==="string") {
      const zone=Tactics.zone(s,side,preview);
      const start=map(side?zone.right:zone.left), width=zone.right-zone.left;
      c.fillStyle="#73fff435";c.fillRect(start,-88,width,88);
      stroke(start,-7,start+width,-7,color[0],3);
    }
    for(const team of s.teams){
      const teamIndex=side^team.side;
      if(team.drop)for(const u of team.drop.units) {
        const x=map(u.x), y=-elevation(u.y);
        if(teamIndex && !Sim.visible(s,side,u))continue;
        canopy(x,y-24,color[teamIndex],t,28);
        drawAt(x,y,u.id,teamIndex,Art.widths[u.id],t);
        if(u.hp<u.maxHp) {
          c.fillStyle="#020a16";c.fillRect(x-16,y+2,32,5);
          c.fillStyle=color[teamIndex];c.fillRect(x-15,y+3,30*u.hp/u.maxHp,3);
        }
      }
    }
    const box=s.supply;
    if(!box)return;
    const x=map(box.x), y=-elevation(box.y), r=Tactics.SUPPLY_RADIUS;
    if(Math.abs(x-pan)>viewport()/2+r+12)return;
    const ink=box.contested?"#ff796f":box.blockedSide===side?"#a2adca":
      box.kind==="guard"?"#80f2e6":box.kind==="assault"?"#ffa468":"#ffd36c";
    const carrier=box.side===null?ink:color[side^box.side];
    c.save();
    c.translate(x,0);
    c.fillStyle=ink+"21";c.fillRect(-r,-32,2*r,32);
    c.setLineDash([7,6]);stroke(-r,-3,r,-3,ink,2);c.setLineDash([]);
    for(const m of [-1,1]){
      stroke(m*r,-2,m*r,-21,ink,2.5);
      stroke(m*r,-21,m*(r-8),-21,ink,2.5);
    }
    c.translate(0,y);
    if(box.y>0)canopy(0,-24,ink,t,40);
    else {
      const dy=-56+sin(5*t)*4;
      stroke(-9,dy,0,dy+7,ink,3);stroke(0,dy+7,9,dy,ink,3);
    }
    glow(c,0,-17,49,ink+"ba");
    c.fillStyle="#101a25";c.fillRect(-19,-26,38,26);
    c.strokeStyle=ink;c.lineWidth=1.8;c.strokeRect(-19,-26,38,26);
    for(const j of [-14,14])stroke(j,-25,j,-1,ink,2.5);
    if(box.kind==="guard"){
      c.beginPath();c.moveTo(0,-22);c.lineTo(8,-19);c.quadraticCurveTo(8,-8,0,-4);
      c.quadraticCurveTo(-8,-8,-8,-19);c.closePath();c.fillStyle=ink;c.fill();
    }else if(box.kind==="assault"){
      for(const y of [-15,-7]){stroke(-7,y,0,y-5,ink,3);stroke(0,y-5,7,y,ink,3);}
    }else{
      stroke(-7,-13,7,-13,ink,4);stroke(0,-20,0,-6,ink,4);
    }
    if(box.y<=0){
      c.fillStyle="#080f1b";c.fillRect(-37,-39,74,7);
      c.fillStyle=carrier;c.fillRect(-36,-38,72*Math.min(1,box.progress),5);
    }
    c.restore();
  }

  function markers(u,x,y,height,team,s,t,picked) {
    if(u.shieldHp>0 && u.shieldUntil>s.time) {
      const r=Art.widths[u.id]*.58+2, h=height+7;
      c.save();c.translate(x,y-2);
      c.beginPath();c.moveTo(-r,0);c.lineTo(-r*.98,-h*.64);
      c.lineTo(-r*.62,-h);c.lineTo(0,-h-5);c.lineTo(r*.62,-h);
      c.lineTo(r*.98,-h*.64);c.lineTo(r,0);
      c.fillStyle="#ffcf5a1c";c.fill();
      c.strokeStyle="#ffda77";c.lineWidth=1.8;
      c.globalAlpha=.63+.22*sin(8*t+u.uid);c.stroke();
      c.globalAlpha=1;
      c.fillStyle="#111a27";c.fillRect(-16,-h-10,32,4);
      c.fillStyle=aimColor.shield;c.fillRect(-15,-h-9,30*u.shieldHp/Tactics.shieldPower(u),2);
      c.restore();
    }
    if(!team && Sim.coverActive(s,u) && s.units.some(v=>v.side===u.side && Sim.catalog[v.id]?.suicide)){
      c.save();c.translate(x,y-height-32);
      c.fillStyle="#04222bf2";c.fillRect(-19,-10,38,20);
      c.fillStyle="#88ffe0";c.font="bold 13px system-ui";c.textAlign="center";
      c.fillText(tr("掩护"),0,4,36);
      c.fillRect(-19,8,38*(u.coverUntil-s.time)/Sim.ESCORT.seconds,2);
      c.restore();
    }
    if(u.line || u.outpost || u.level>0) {
      const sealed=u.line && (u.line>s.teams[u.side].line || s.teams[u.side].forward || u.sealed);
      const ink=u.line || u.outpost?(sealed?"#a4c7f0":color[team]):"#ffdd82";
      const label=u.line?["","Ⅰ","Ⅱ","Ⅲ"][u.line]:u.outpost?"哨":"Lv."+u.level;
      const w=u.line || u.outpost?20:34, cy=y-height-21;
      c.save();c.translate(x,cy);
      c.fillStyle="#051122dd";c.fillRect(-w/2,-8,w,16);
      c.strokeStyle=ink;c.lineWidth=.9;c.strokeRect(-w/2,-8,w,16);
      c.fillStyle=ink;c.font="bold 12px Arial";c.textAlign="center";
      c.fillText(tr(label),0,4,w-2);
      if(sealed)symbol("shield",w/2+7,0,ink,8);
      c.restore();
    }
    if(picked || (!team && u.guard)) {
      const r=Art.widths[u.id]/2+5;
      c.save();c.strokeStyle=picked?"#8dffdc":"#9ed3ff";c.lineWidth=picked?2.6:1.8;
      c.fillStyle=picked?"#52f5d046":"#a1d3ff22";
      c.beginPath();c.ellipse(x,y-3,r,7,0,0,2*PI);c.fill();c.stroke();
      if(picked)for(const m of [-1,1]) {
        const a=x+r*m, b=y-height-6;
        stroke(a,b,a-9*m,b,color[0],2.2);stroke(a,b,a,b+9,color[0],2.2);
      }
      c.restore();
    }
    if(u.empUntil>s.time) {
      const width=Art.widths[u.id]*.48;
      c.save();
      c.translate(x,y-height*.53);
      c.strokeStyle="#be94ff";c.lineWidth=1.65;
      c.beginPath();c.ellipse(0,0,width,height*.62,0,0,2*PI);c.stroke();
      const r=Math.floor(14*t)+u.uid;
      for(let i=0;i<2;i++) {
        const start=i?width:-width;
        c.beginPath();c.moveTo(start,0);
        for(let n=1;n<=6;n++)c.lineTo(start*(1-n/6),sin(r*31+i*9+n*5)*height*.5);
        c.stroke();
      }
      disk(c,0,0,10,"#29124b");symbol("emp",0,0,"#f6e8ff",10);
      c.restore();
    } else if(u.stoppedUntil>s.time) {
      // A frozen soldier has an ice shell above the normal slowing shards.
      c.save();
      c.translate(x,y);
      c.fillStyle="#82eaff42";c.strokeStyle="#c1faff";c.lineWidth=1.4;
      c.beginPath();c.moveTo(-11,-1);c.lineTo(-14,-height*.62);
      c.lineTo(-5,-height-3);c.lineTo(9,-height*.92);c.lineTo(14,-height*.42);
      c.lineTo(9,-1);c.closePath();c.fill();c.stroke();
      c.beginPath();c.moveTo(-5,-height-3);c.lineTo(1,-height*.62);
      c.lineTo(14,-height*.42);c.stroke();c.restore();
    } else if(u.disabledUntil>s.time) {
      c.save();c.strokeStyle="#ea88ff";c.lineWidth=2;
      for(const k of [-1,1]){
        c.beginPath();c.ellipse(x,y-height*.8,15,5,t*k*2,0,PI*2);c.stroke();
      }
      c.restore();
    }
    if(u.corrodedUntil>s.time){
      for(let i=0;i<5;i++)disk(c,x+sin(i*31)*14,y-5-((t+i*.13)%1)*height,2.4,"#affd46");
    }
    if(!team && s.teams[u.side].hasteUntil>s.time && Sim.catalog[u.id]?.speed && Sim.catalog[u.id]?.damage) {
      const b=y-height-19;
      for(const i of [0,5]) {
        stroke(x-5,b+i,x,b+i-4,"#ffe272",2);
        stroke(x,b+i-4,x+5,b+i,"#ffe272",2);
      }
    }
  }

  // World signs and the navigation panel read the same public control state.
  function sectors(s,side,t,half) {
    const width=Sim.SCREEN;
    if(s.sandbox || !width)return;
    const first=Math.max(0,Math.floor((pan-half-80)/width));
    const end=Sim.SECTORS-1;
    const last=Math.min(end,Math.floor((pan+half+80)/width));
    for(let i=first;i<=last;i++) {
      if(s.shortMap && (i*width<inset || i*width>=Sim.WIDTH-farInset))continue;
      if(s.relay && (i===7 || i<4 || i>10))continue;
      const {kind,line,owner,towers}=Sim.sectorStatus(s,side,i);
      const held=kind==="fixed" || kind==="outpost", team=owner===side?0:1;
      const ink=owner!==null?color[team]:kind==="contested"?"#ffd180":"#b3c7db";
      const center=(i+.5)*width;
      const x=line?center+(team?1:-1)*297:kind==="base"?center:center-247;
      const h=held?110:78;
      const tag=line?(s.shortMap?"末线":["","一线","二线","三线"][line]):
        ({entry:"增援区",outpost:"前哨防线",base:"基地",empty:"无人空地",occupied:"驻军",contested:"交火区"})[kind];
      let sign=(owner===null?"":team?"敌方":"我方")+tag;
      if(!held && kind!=="entry" && kind!=="base" && kind!=="contested" && s.teams[side].buildEdge>=i*width)
        sign+=" · "+towers+"/3";
      if(s.teams[side].paved[i])sign+=" · 已通行";
      sign=tr(sign);
      c.save();c.translate(x,0);
      c.globalAlpha=.84;
      stroke(-8,0,-2,-h,"#122338",3);stroke(8,0,2,-h,"#122338",3);
      for(let j=0;j<4;j++) {
        const a=j*h/4,b=a+h/4;
        stroke(-8+j*1.5,-a,6.5-j*1.5,-b,"#122338",1.5);
        stroke(8-j*1.5,-a,-6.5+j*1.5,-b,"#122338",1.5);
      }
      c.font="bold 13px sans-serif";
      const w=Math.max(74,c.measureText(sign).width+17);
      c.fillStyle="#0a1b30";c.fillRect(-w/2,-h-21,w,22);
      stroke(-w/2,-h-21,w/2,-h-21,ink,1.5);
      c.fillStyle=ink;c.font="bold 13px sans-serif";c.textAlign="center";
      c.fillText(sign,0,-h-5);
      if(held) {
        stroke(0,-h-22,0,-h-34,"#0a1b30",2);
        glow(c,0,-h-34,8+3*cos(t*4),ink+"ba");disk(c,0,-h-34,2,ink);
      }
      c.restore();
    }
  }

  function scoutingMarks(s,side,half) {
    if (s.sandbox || s.relay || s.attacker===1-side || !s.teams[side].scouting) return;
    for(const [i,gap] of Sim.GAPS.entries()) {
      if (s.teams[1-side].line<=i+1 || gap.left>pan+half || gap.right<pan-half) continue;
      const me=s.teams[side], progress=me.scouting[i]/gap.ticks;
      const done=Sim.routeClear(me,i), reached=me.scoutReach[i]>=gap.required;
      const ink=reached?color[0]:"#ffd180";
      const x=gap.mark;
      c.save();
      if(!done) {
        const wash=c.createLinearGradient(0,0,0,-105);
        wash.addColorStop(0,"#ffc85c30");
        wash.addColorStop(1,"#ffc85c00");
        c.fillStyle=wash;c.fillRect(gap.left,-105,gap.right-gap.left,105);
        c.setLineDash([7,5]);
        stroke(gap.left,-103,gap.left,-2,"#faca79cc",2);
        stroke(x,-127,x,-2,ink,2);c.setLineDash([]);
        c.fillStyle="#071b2bec";c.fillRect(gap.left-2,-126,116,25);
        c.textAlign="left";c.font="bold 14px sans-serif";
        c.fillStyle=progress>=1?color[0]:"#ffd180";
        c.fillText(tr(progress>=1?"驻留已完成":"驻留计时起点"),gap.left+6,-109,105);
        stroke(gap.left-2,-100,gap.left+114,-100,"#49607b",2);
        if(progress)stroke(gap.left-2,-100,gap.left-2+116*progress,-100,c.fillStyle,3);
      }
      c.fillStyle="#071b2bec";
      c.fillRect(x-2,-146,116,25);
      c.textAlign="left"; c.font="bold 14px sans-serif";c.fillStyle=ink;
      c.fillText(tr(done?"路线已探明":gap.required+"% · "+(reached?"已到达":"推进目标")),x+6,-129,105);
      stroke(x-2,-121,x+114,-121,"#49607b",2);
      if(me.scoutReach[i])stroke(x-2,-121,x-2+116*me.scoutReach[i]/gap.required,-121,ink,3);
      c.restore();
    }
  }

  // Wings are combat effects for input purposes. Keep them outside the unit
  // list used for picking, formations and selection bounds.
  // Four tiny, transparent sprites replace hundreds of path builds. Keep
  // bank angle, position and heading per plane; only the silhouette is shared.
  const wingSprites=[];
  function wingSprite(team,back){
    const key=team*2+Number(!!back);
    if(wingSprites[key])return wingSprites[key];
    const sprite=document.createElement("canvas");
    sprite.width=96;sprite.height=64;
    const ctx=sprite.getContext("2d");
    ctx.setTransform(2,0,0,2,56,48);
    ctx.strokeStyle=back?"#94caffbf":"#ffe9b69c";
    ctx.lineWidth=1.6;
    ctx.beginPath();ctx.moveTo(-7,-5);ctx.lineTo(-25,-4);ctx.stroke();
    Art.draw(ctx,"fighter",0,32,0,true,0,true);
    disk(ctx,2,-4,1.9,color[team]);
    return wingSprites[key]=sprite;
  }
  function carrierWings(s,side,t,half) {
    if(!s.wings?.length)return;
    const overlap=s.wings.length>24?new Set():null;
    const dense=s.wings.length>=100 && document.createElement;
    for(const u of s.wings) {
      const x=local(u.x,side);
      if(u.hp<=0 || Math.abs(x-pan)>half+32 || !Sim.visible(s,side,u))continue;
      const y=-elevation(u.y), team=u.side^side, dir=side?-u.dir:u.dir;
      if(overlap) {
        const group=team*4+(dir>0?2:0)+(u.back?1:0);
        const key=(group*16384+Math.round(x/(dense?10:5)))*4096+Math.round(y/(dense?7:4));
        if(overlap.has(key))continue;
        overlap.add(key);
      }
      c.save();
      c.translate(x,y);
      c.scale(dir,1);
      if(u.bank){
        c.rotate(-.63*u.bank);
        c.scale(1-.58*u.bank,1);
      }
      if(dense)c.drawImage(wingSprite(team,u.back),-28,-24,48,32);
      else {
        stroke(-7,-5,-25,-4,u.back?"#94caffbf":"#ffe9b69c",1.6);
        Art.draw(c,"fighter",0,32,t+u.uid*.52,true,0,true);
        disk(c,2,-4,1.9,color[team]);
      }
      c.restore();
    }
  }

  // A separate strip below the hull leaves health, shield and order markers
  // clear. Slots in flight are still owned, so only real losses start a refill.
  function hangarStock(u,x,y) {
    const {droneCap}=Sim.catalog.carrier;
    const left=x-droneCap*6, top=y+8;
    const total=u.drones+u.inFlight;
    c.fillStyle="#041323ee";
    c.fillRect(left-1,top-2,droneCap*12+2,10);
    for(let i=0;i<droneCap;i++){
      const a=left+1+i*12;
      c.fillStyle=i<u.drones?color[0]:"#34485e";
      c.fillRect(a,top,10,6);
      if(i>=u.drones && i<total){
        stroke(a+1,top+5,a+5,top+1,"#9fceff",2);
        stroke(a+5,top+1,a+9,top+5,"#9fceff",2);
      }
    }
    if(u.refit){c.fillStyle="#ffce63";c.fillRect(left,top+8,droneCap*12*limit(u.rebuild/u.refit,0,1),3);}
  }

  function battlefield(s,side,t,selected,plan,squad,preview) {
    const {w,h}=scene;
    c.save();
    const scale=w/viewport();
    c.translate(w/2,h+1);
    c.scale(scale,scale);
    c.translate(-pan,0);
    const map=x=>local(x,side);
    const half=viewport()/2;
    if(!s.range)for(const b of fogBands(s,side))fog(b.left,b.right,t);
    if(s.relay){
      const r=s.relay,x=Sim.RELAY.center,w=Sim.RELAY.radius;
      const ink=r.contested?"#ffcf63":r.owner===null?"#9ccbf6":r.owner===side?"#50ffce":"#ff8165";
      c.save();c.translate(x,0);
      const glow=c.createLinearGradient(0,0,0,-145);
      glow.addColorStop(0,ink+"50");glow.addColorStop(1,ink+"00");
      c.fillStyle=glow;c.fillRect(-w,-145,2*w,145);
      c.strokeStyle=ink;c.lineWidth=2;c.setLineDash([5,5]);
      for(const p of [-w,w]){c.beginPath();c.moveTo(p,0);c.lineTo(p,-118);c.stroke();}
      c.setLineDash([]);c.fillStyle="#071626";c.fillRect(-54,-134,108,8);
      c.fillStyle=ink;c.fillRect(-52,-132,104*Math.min(1,r.progress/120),4);
      c.textAlign="center";c.font="bold 14px sans-serif";c.fillText(tr("中继站"),0,-142);
      c.beginPath();c.moveTo(-16,0);c.lineTo(0,-110);c.lineTo(16,0);c.stroke();
      for(let k=0;k<3;k++){c.beginPath();c.arc(0,-106,4+((t*12+8*k)%24),0,Math.PI*2);c.stroke();}
      c.restore();
    }
    if(s.units.some(u=>Sim.visualFile(u) && Math.abs(map(u.x)-pan)<half+90 && Sim.visible(s,side,u))){
      const verge=c.createLinearGradient(0,-29,0,0);
      verge.addColorStop(0,"#18263500");verge.addColorStop(.28,"#142332e0");verge.addColorStop(1,"#030914");
      c.fillStyle=verge;c.fillRect(pan-half,-29,half*2,30);
    }
    sectors(s,side,t,half);
    scoutingMarks(s,side,half);
    const aim=aimField(s,side,preview,scale);
    const {repair,earlierRepairs}=s.teams[side];
    const repairing=repair?.end>s.time?new Map():null;
    if(repairing) {
      for(const area of earlierRepairs || [])for(const id of area.ids)repairing.set(id,area);
      for(const id of repair.ids)repairing.set(id,repair);
    }
    const picked=squad?.box?Sim.groupIds(s,side,inBox(s,side,squad.box)):squad?.ids;
    // Draw shorter buildings in front of taller ones, then troops. A chosen
    // building comes forward so the player can identify the exact demolition target.
    const buildings=[], troops=[];
    let inspected;
    for(const u of s.units){
      if(u.returning || Math.abs(map(u.x)-pan)>half+90 || !Sim.visible(s,side,u))continue;
      if(u.uid===selected)inspected=u;
      else if(Sim.catalog[u.id].speed)troops.push(u);
      else buildings.push(u);
    }
    const heightOf=u=>Art.widths[u.id]*Art.ratios[u.id];
    buildings.sort((a,b)=>heightOf(b)-heightOf(a) || map(a.x)-map(b.x));
    troops.sort((a,b)=>depthOf(b)-depthOf(a));
    const bases=s.teams.filter(t=>t.side!==s.attacker).map(t=>{
      if(Sim.visible(s,side,t) || !Sim.keepEdge(s,t.side))return t;
      // Use only public HQ data. Hidden firing and status effects stay hidden.
      const {id,uid,side:owner,x,y,hp,maxHp}=t;
      return {id,uid,side:owner,x,y,hp,maxHp};
    });
    const units=[...bases,...buildings,...troops];
    if(inspected)units.push(inspected);
    const firing=new Map();
    const events=Sim.displayEvents(s,side);
    for(const e of events){
      if(e.type==="shot" && s.time-e.time<.52 && Math.abs(map(e.x)-pan)<half+185 && Sim.eventVisible(s,side,e) &&
          !["tesla","prism"].includes(Sim.catalog[e.id]?.effect)){
        firing.set(e.uid,e);
      }
    }
    if(picked?.length || selected!=null){
      const group=s.units.filter(u=>u.uid===selected || picked?.includes(u.uid));
      const spans=group.map(u=>[map(u.x)-Sim.sight(u),map(u.x)+Sim.sight(u)]).sort((a,b)=>a[0]-b[0]);
      const regions=[];
      for(const span of spans){
        const last=regions[regions.length-1];
        if(last && span[0]<=last[1])last[1]=Math.max(last[1],span[1]);
        else regions.push(span);
      }
      for(const [left,right] of regions){
        c.fillStyle="#7bdeff1b";c.fillRect(left,-100,right-left,100);
        c.setLineDash([6,6]);stroke(left,-100,right,-100,"#97e3ff",1.5);
        for(const edge of [left,right])stroke(edge,-100,edge,-2,"#97e3ff",2);
        c.setLineDash([]);
      }
    }
    for(const p of s.smoke||[]){
      if(p.until<=s.time || !Sim.visible(s,side,p))continue;
      c.save();
      const cx=map(p.x);
      if(p.start>s.time){
        const f=limit((p.start-s.time)/.4,0,1);
        const x=cx+(p.side===side?-1:1)*144*f,y=-elevation(163)*(2*f-f*f);
        stroke(x-3,y-6,x+3,y+6,color[p.side^side],6);
        glow(c,x,y,15,"#a7e6ff99");
        c.restore();
        continue;
      }
      c.globalAlpha=Math.min(1,(p.until-s.time)*2);
      for(let i=0;i<10;i++)glow(c,cx-85+18*i+6*sin(t+i),-38-13*sin(t*.9+i*2),58,"#b4cee959");
      stroke(cx-100,-4,cx+100,-4,p.airdrop?color[p.side^side]:"#d6eafa",3);
      c.restore();
    }
    const echo=s.teams[side].echo;
    if(echo?.until>s.time){
      c.save();
      const cx=map(echo.x);
      c.fillStyle="#ffb63a26";c.fillRect(cx-120,-155,240,155);
      c.setLineDash([9,5]);c.strokeStyle="#ffc85a";c.strokeRect(cx-120,-155,240,155);
      c.fillStyle="#ffd579";c.textAlign="center";c.font="bold 20px sans-serif";c.fillText("◉  ±120",cx,-165);
      c.restore();
    }
    if(selected!=null){
      const tower=s.units.find(u=>u.uid===selected);
      if(tower) {
        const card=Sim.catalog[tower.id];
        const range=tower.groundRange||tower.range||card.groundRange||card.range||32;
        const x=map(tower.x);
        if(tower.groundRange || (!tower.range && card.groundRange)){
          const reach=tower.range||card.range;
          c.setLineDash([7,5]);
          stroke(x-reach,-110,x+reach,-110,"#91ceff",1.5);
          for(const edge of [x-reach,x+reach])stroke(edge,-121,edge,-99,"#91ceff",2);
          c.setLineDash([]);
        }
        c.fillStyle="#4effd729";
        c.fillRect(x-range,-82,2*range,82);
        c.setLineDash([7,5]);
        stroke(x+range,-86,x+range,0,color[0],2);
        stroke(x-range,-86,x-range,0,color[0],2);
        c.setLineDash([]);
        stroke(x-range,-82,x+range,-82,color[0],1);
        glow(c,x,-30,70,"#67ffddc2");
      }
    }
    const aircraft=troops.length>24?new Set():null;
    for(const u of units) {
      const x=map(u.x);
      const b=u.id==="base";
      if(b && (Math.abs(x-pan)>half+450 || (!Sim.keepEdge(s,u.side) && !Sim.visible(s,side,u))))continue;
      const team=u.side^side;
      const height=heightOf(u);
      const bob=u.y && !u.ramming?sin(t*2.1+u.uid)*3:0;
      const y=-elevation(u.y)+bob-depthOf(u);
      if(b) {
        c.save();
        c.translate(x+(team?-1:1)*24,-95);
        c.rotate((team?-1:1)*(.63+.33*sin(t*.53)));
        const g=c.createLinearGradient(0,0,0,-310);
        g.addColorStop(0,"#d3f8ff98");g.addColorStop(1,"#ccefff00");
        c.fillStyle=g;
        c.beginPath();c.moveTo(0,0);c.lineTo(-64,-310);c.lineTo(58,-310);c.fill();
        c.restore();
      }
      const d=Sim.catalog[u.id], burst=firing.get(u.uid);
      const age=burst?s.time-burst.time:1;
      const flash=burst?Math.max(0,1-age*17):
        u.cooldown>0&&!d?.automatic?Math.max(0,1-((d?.reload||.8)-u.cooldown)*7):0;
      const barrelAngle=burst && turrets[u.id]?firingAngle(burst):undefined;
      const pullingBack=u.retreating && (team || (u.destination!==undefined && map(u.destination)<x));
      if(aircraft && (d?.flyby || d?.rammer) && !u.parachute && u.uid!==selected){
        const key=[team,u.id,pullingBack,!!u.holding,Math.round(x/5),Math.round(y/7),
          u.ramming?Math.round((u.diveAngle||0)*8):""].join("/");
        if(aircraft.has(key)){
          markers(u,x,y,height,team,s,t,picked?.includes(u.uid));
          continue;
        }
        aircraft.add(key);
      }
      if(d?.flyby && !u.holding)engineTrail(x,y,pullingBack?1-team:team,u.id,t);
      if(!team && u.destination!==undefined && !u.retreating){
        const dest=map(u.destination);
        c.setLineDash([6,6]);stroke(x,y-5,dest,y-5,"#93ffe8b0",1.9);c.setLineDash([]);
        stroke(dest,y-3,dest,y-26,color[0],2);
        c.fillStyle=color[0];c.beginPath();c.moveTo(dest,y-26);c.lineTo(dest+13,y-21);c.lineTo(dest,y-16);c.fill();
      }
      const goal=Sim.travelGoal(u);
      const reverse=u.convoy || pullingBack || !u.y && !b && !turrets[u.id] && (burst ?
        (burst.tx-u.x)*(u.side?-1:1)<0 : !team && goal!==undefined && map(goal)<x);
      if(reverse){c.save();c.translate(x*2,0);c.scale(-1,1);}
      if(!b && !d.speed){
        c.save();
        c.translate(x,y);
        const active=u.uid===selected;
        Art.draw(c,u.id,team,d.width+(active?4:1.6),t+u.uid*.52,false,0,true,active?color[0]:"#325268",barrelAngle);
        c.restore();
      }
      if(d?.rammer && u.ramming)divingJet(u,x,y,team,t+u.uid*.52,Math.min(1,flash));
      else drawAt(x,y,u.convoy?"convoy":u.id,team,Art.widths[u.id],t+u.uid*.52,u.moving,Math.min(1,flash),barrelAngle,burst?.barrel,
        team?undefined:u.drones);
      if(reverse)c.restore();
      if(u.convoy || u.depart || u.setup>=2.999){
        c.save();c.textAlign="center";c.font="bold 21px sans-serif";c.fillStyle=u.convoy?"#ffd269":"#74ffe1";
        c.fillText(u.convoy?"◆":u.depart?"+"+Math.ceil((u.depart-s.tick)/30)+"s":"◉",x,y-height-22);
        c.restore();
      }
      if(d?.blockBurst && !team){
        const vent=u.heat===d.blockBurst;
        for(let slot=0;slot<d.blockBurst;slot++){
          const left=x-14+slot*7;
          stroke(left,y-height-7,left+5,y-height-7,vent?"#ff9552":slot<(u.heat||0)?"#385161":"#8afcff",3);
        }
      }
      if(u.blockAt && s.time-u.blockAt<.28){
        const tx=map(u.blockX);
        c.save();c.globalAlpha=1-(s.time-u.blockAt)/.28;
        if(d?.blockBurst)stroke(x,y-height,tx,-85,"#31d6ff66",7);
        stroke(x,y-height,tx,-85,"#adffff",2);
        glow(c,tx,-85,35,"#92ffff");c.restore();
      }
      if(!b)markers(u,x,y,height,team,s,t,u.uid===selected || picked?.includes(u.uid));
      if(u.burnUntil>s.time) {
        for(let i=0;i<5;i++){
          const f=(t*2+i*.21)%1;
          glow(c,x+sin(i*13+t)*12,y-7-f*height,13-f*6,"#ff761e");
          disk(c,x+sin(i*13+t)*12,y-7-f*height,(1-f)*4,"#ffc94e");
        }
      }
      if(u.slowUntil>s.time) {
        glow(c,x,y-8,31,"#50cdffcc");
        for(let i=-2;i<3;i++)stroke(x+7*i,y-3,x+9*i,y-11-i%2*4,"#aeffff",3);
      }
      if(!b && u.hp<u.maxHp) {
        const cy=y-height-10;
        c.fillStyle="#020a16";
        c.fillRect(x-16,cy,32,5);
        c.fillStyle=color[team];
        c.fillRect(x-15,cy+1,30*u.hp/u.maxHp,3);
      }
      if(!b && (aim || !team && (repairing || u.repairUntil>s.time))) {
        aimMarker(s,u,x,y,height,aim,!team && repairing?.get(u.uid),team);
      }
      if(!team && u.retreating) {
        const cy=y-height-16-(u.hp<u.maxHp?6:0);
        for(const j of [-5,2]) {
          stroke(x+j+4,cy-4,x+j,cy,"#9ddaff",2);
          stroke(x+j+4,cy+4,x+j,cy,"#9ddaff",2);
        }
      } else if(!team && (u.holding || u.counterUid)) {
        const cy=y-height-17-(u.hp<u.maxHp?6:0)+2*sin(t*3);
        if(u.counterUid){
          disk(c,x,cy,7.5,"#301905");
          c.beginPath();c.arc(x,cy,5.2,0,2*PI);
          c.strokeStyle="#ffaf43";c.lineWidth=1.55;c.stroke();
          for(const dir of [-1,1]){
            stroke(x+dir*3,cy,x+dir*8.5,cy,"#ffaf43",2);
            stroke(x,cy+dir*3,x,cy+dir*8.5,"#ffaf43",2);
          }
        } else if(u.post!==undefined){
          c.beginPath();c.moveTo(x,cy-6);c.lineTo(x+6,cy-4);
          c.quadraticCurveTo(x+6,cy+4,x,cy+7);c.quadraticCurveTo(x-6,cy+4,x-6,cy-4);c.closePath();
          c.fillStyle="#06323d";c.fill();c.strokeStyle=color[0];c.lineWidth=1.7;c.stroke();
          if(u.moving)stroke(x-2.5,cy,x+2.5,cy,color[0],1.7);
        } else {
          c.fillStyle=color[0];c.strokeStyle="#053948";c.lineWidth=1.35;
          c.beginPath();c.moveTo(x-5.5,cy);c.lineTo(x+5.5,cy);c.lineTo(x,cy+6.5);c.closePath();c.fill();c.stroke();
        }
      }
    }
    carrierWings(s,side,t,half);
    for(const u of units) {
      if(u.id==="storm" && u.capacitor!=null){
        const x=map(u.x),y=-elevation(u.y)+sin(t*2.1+u.uid)*3-depthOf(u)+7;
        c.fillStyle="#081522";c.fillRect(x-23,y,46,5);
        c.fillStyle=u.capacitor>=1?"#e4fbff":"#60c6f6";
        c.fillRect(x-22,y+1,44*u.capacitor,3);
      }
      if(u.id==="carrier" && u.side===side && u.drones!=null)
        hangarStock(u,map(u.x),-elevation(u.y)+sin(t*2.1+u.uid)*3);
    }
    construction(s,side,plan);
    reinforcements(s,side,t,preview);
    if(aim)aimBounds(s,side,aim);
    if(s.cruises)for(const m of s.cruises)cruisePass(m,s.time,side);
    for(const team of s.teams) {
      if(team.earlierStrikes)for(const pass of team.earlierStrikes)strikePass(pass,s.time-pass.start,team.side^side);
      if(team.strike)strikePass(team.strike,s.time-team.strike.start,team.side^side);
    }
    if(side) {c.translate(Sim.WIDTH,0); c.scale(-1,1);}
    effects(s,side,events);
    c.restore();
    if(squad?.box) {
      const {x1,x2,y1,y2}=squad.box, f=800/innerHeight;
      c.fillStyle="#56ffc52a";c.strokeStyle="#8affe1";c.lineWidth=2;
      c.fillRect(x1*f,y1*f,(x2-x1)*f,(y2-y1)*f);
      c.strokeRect(x1*f,y1*f,(x2-x1)*f,(y2-y1)*f);
    }
  }
  function frame(s,side,t,selected,plan,squad,preview) {
    bounds(s,side);
    if(s)center(pan);
    if(!scene || menu!==!s)resize(!s);
    const offset=menu?0:(pan-viewport()/2)/(Sim.WIDTH-viewport());
    c.drawImage(scene.sky,-.28*scene.w*offset,0,scene.w*(menu?1:1.28),800);
    wind(t);
    if(!s) panorama(t);
    else battlefield(s,side,t,selected,plan,squad,preview);
  }

  function icon(node,id,ink) {
    // Slot canvases are reused. Restore the most recent card only.
    node.oncontextrestored=()=>icon(node,id,ink);
    const x=node.getContext("2d");
    const {width:w,height:h}=node;
    x.clearRect(0,0,w,h);
    const size=Math.min(w*.94,h*.95/Art.ratios[id]);
    x.save();
    x.translate(w/2,(h+size*Art.ratios[id])/2);
    Art.draw(x,id,0,size,0,false,0,true,ink);
    x.restore();
  }

  // Static layers lose their pixels on a graphics reset even if the
  // viewport never changes. Rebuild them on the next rendered frame.
  function restoreScene(){scene=null;}
  title();
  document.querySelector("#title").addEventListener?.("contextrestored",title);
  canvas.addEventListener?.("contextrestored",restoreScene);
  addEventListener("resize",restoreScene);
  globalThis.Renderer={frame,icon,magnify,drag,center,worldAt,hitSite,pickBuildings,pickUnit,inBox};
})();
