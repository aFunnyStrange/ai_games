// Static layers are painted once per viewport. The moving silhouettes stay at native resolution.
(() => {
  "use strict";
  const TAU = Math.PI * 2;
  const surface = (w, h) => {
    const target = document.createElement("canvas");
    target.width = Math.ceil(w);
    target.height = Math.ceil(h);
    return target.getContext("2d");
  };

  function randomSource(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  const random = randomSource(351);
  const noiseGrid = Float32Array.from({length: 65536}, random);
  function noise(x,y) {
    const i = Math.floor(x), j = Math.floor(y);
    let a = x-i, b = y-j;
    a *= a*(3-2*a);
    b *= b*(3-2*b);
    const p = (i + j*256) & 65535;
    const m = noiseGrid[p]*(1-a) + noiseGrid[(p+1)&65535]*a;
    const n = noiseGrid[(p+256)&65535]*(1-a) + noiseGrid[(p+257)&65535]*a;
    return (1-b)*m + b*n;
  }
  function fractal(x, y) {
    return .47*noise(x,y) + .28*noise(2*x,2*y) + .15*noise(4*x,4*y)
      + .07*noise(8*x,8*y) + .03*noise(28*x,28*y);
  }

  function gradient(c, y0, y1, stops) {
    const g = c.createLinearGradient(0,y0,0,y1);
    for (const [t,color] of stops) g.addColorStop(t,color);
    return g;
  }

  function disk(c,x,y,r,color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x,y,r,0,TAU);
    c.fill();
  }

  function glow(c,x,y,r,col) {
    const g = c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,col);
    g.addColorStop(1,"transparent");
    c.fillStyle=g;
    c.fillRect(x-r,y-r,r*2,r*2);
  }

  function moon(c,x,y,r,rng) {
    glow(c,x,y,r*3.1,"#5ed6ff75");
    glow(c,x,y,r*1.65,"#99eaffb0");
    glow(c,x,y,r*1.18,"#d1feffcb");
    disk(c,x,y,r+1,"#f5ffff");
    c.save();
    c.clip();
    const d = Math.ceil(r*2);
    const tex = surface(d,d), im=tex.createImageData(d,d);
    for(let i=0;i<d*d;i++) {
      const u = i%d/d, v = Math.floor(i/d)/d;
      const a = fractal(u*7+71,v*7+16);
      const b = fractal(u*19,v*19);
      const shade = Math.max(0,Math.min(1,(a-.46)*4)) * (.35+b);
      const k = shade*.66 + (u+v)*.12 + rng()*.07;
      im.data.set([255-65*k,255-25*k,250+5*k,255],i*4);
    }
    tex.putImageData(im,0,0);
    c.drawImage(tex.canvas,x-r,y-r);
    for(let i=0;i<135;i++) {
      let u = x + (rng()-.5)*r*2, v = y+(rng()-.5)*r*2;
      let t = (rng()**4*.072+.004)*r;
      disk(c,u,v+t*.14,t,"#ffffff45");
      disk(c,u,v,t,"#8cc7db29");
    }
    c.restore();
  }

  // Backlit banks of thin, wind-sheared cloud.
  function clouds(c,w,h,mx,my,rng) {
    const lw = Math.round(w*.58), lh = Math.round(h*.58);
    const layer = surface(lw,lh), map = layer.createImageData(lw,lh);
    for(let i=0;i<lw*lh;i++) {
      const x = i%lw, y = Math.floor(i/lw), v = y/lh;
      const n = fractal(x*.0105+2,y*.065+x*.0039+2*noise(x*.007,y*.02));
      const m = noise(x*.004,y*.027);
      const alpha = Math.max(0, (n*.74+m*.26-.49)*3.3) * Math.min(1,v*1.7);
      if (!alpha) continue;
      const lum = Math.max(0,1-Math.hypot(x/lw-mx/w,v-my/h)*1.8);
      const k = lum*.75+v*.5+rng()*.07;
      const idx=i*4;
      map.data[idx] = 43+k*111;
      map.data[idx+1] = 113+k*93;
      map.data[idx+2] = 172+k*68;
      map.data[idx+3] = alpha*142;
    }
    layer.putImageData(map,0,0);
    c.drawImage(layer.canvas,0,0,w,h);
  }

  function pine(c,x,y,h,rng) {
    c.beginPath();
    c.moveTo(x,y-h);
    for (const dir of [-1,1]) {
      for(let k=0;k<10;k++) {
        const t = dir<0 ? (k+1)/10 : (10-k)/10;
        const span = h*dir*(.028+.16*t)*(.7+rng()*.5);
        c.lineTo(x+span*(dir>0?1:.52),y-h*(1-t*.96));
        c.lineTo(x+span*(dir>0?.52:1),y-h*(1-t*.96)+h*(dir>0?-.045:.046));
      }
      if(dir<0) c.lineTo(x,y+2);
    }
    c.fill();
  }

  function range(c,w,h,layer,fill,rng,trees) {
    const points=[], line = x => {
      let t=x/w;
      const valley = Math.pow(Math.abs(t-.55)*1.95,1.55);
      const f=fractal(t*9,layer*34+2);
      return h*(.79+.066*layer-valley*.17-(f-.4)*(.58-.07*layer))
        - 9*noise(x/8,layer*3) - rng()*2;
    };
    for(let x=0;x<=w+2;x+=2) points.push([x,line(x)]);
    c.beginPath();
    c.moveTo(0,h);
    for(const p of points) c.lineTo(...p);
    c.lineTo(w,h);
    c.fillStyle=fill;
    c.fill();
    if (trees) {
      for (const [x,y] of points) {
        if(rng()>.4) pine(c,x,y+3,(5+trees*rng())*(.5+noise(x*.02,3)),rng);
      }
    } else {
      // Broken snow ridges on the slopes facing the moon.
      c.save();
      c.clip();
      c.fillStyle="#d4faff32";
      for(let i=12;i<points.length-13;i++) {
        const [x,y] = points[i];
        const dy=points[i+4][1]-points[i-4][1];
        if (dy*(.55-x/w)<.4) continue;
        const depth=noise(x*.013,layer*16)*46*rng();
        c.beginPath();
        c.moveTo(x-2,y);
        c.lineTo(x+depth*.68,y+depth*1.6);
        c.lineTo(x+4,y+1);
        c.fill();
      }
      c.restore();
    }
  }

  function ground(c,w,h,menu,rng) {
    c.fillStyle="#03060d";
    const ridge = x => menu ? 749 - 28*Math.sin((x/w-.42)*Math.PI*1.43)
      - 24*noise(x*.009,14) + 8*Math.sin(13*x/w) : h;
    c.beginPath();
    c.moveTo(0,810);
    for(let x=0;x<=w+3;x+=3) c.lineTo(x,ridge(x)+rng()*3-3);
    c.lineTo(w,810);
    c.fill();
    for(let i=0;i<w*1.6;i++) {
      const x=rng()*w, y=ridge(x)+6;
      const t = (menu?23:10)*rng()*(.1+noise(x*.015,76));
      c.beginPath();
      c.moveTo(x-2,y);
      c.lineTo(x+3-rng()*9,y-t);
      c.lineTo(x+1,y);
      c.fill();
      if (rng()<.035) disk(c,x,y,rng()*(menu?12:6),"#03060d");
    }
    if(menu) {
      for(let i=0;i<120;i++) {
        const x=(rng()**2*.215);
        const pos=(i%2?x:1-x)*w;
        pine(c,pos,ridge(pos)+20,(.24-x)*950*rng()+44,rng);
      }
    } else {
      for(let i=0;i<w/2;i++) {
        const x=rng()*w, y=h+11+rng()*38;
        c.fillStyle=rng()>.6?"#0e1926":"#08111c";
        c.fillRect(x,y,1+rng()*9,rng()*2);
      }
    }
    return ridge;
  }

  function paint(width,height,menu) {
    const c=surface(width,height), scale=height/800, w=width/scale;
    const rng=randomSource(menu?102:465);
    c.scale(scale,scale);
    const h=menu?770:515, mx=w*(menu?.705:.51), my=menu?276:217, rad=menu?160:93;
    c.fillStyle=gradient(c,0,h,[[0,"#030920"],[.26,"#0a2250"],[.53,"#165581"],
      [.77,"#5bb6d6"],[.93,"#9ddfe7"],[1,"#74bada"]]);
    c.fillRect(0,0,w,800);
    glow(c,mx,my+h*.3,h*.85,"#4dcafea0");
    for(let i=0;i<1100;i++) {
      const x=rng()*w,y=rng()*h*.76;
      let size=.24+Math.pow(rng(),5)*1.2;
      c.globalAlpha=(.35+.65*rng())*(1-y/h);
      disk(c,x,y,size,"#ddf5ff");
      if(size>1.3 && i%3===0) {
        glow(c,x,y,8,"#97c6ff92");
        c.fillStyle="#dcffffbb";
        c.fillRect(x-.4,y-4,.8,8);
        c.fillRect(x-3,y-.4,6,.8);
      }
    }
    c.globalAlpha=1;
    moon(c,mx,my,rad,rng);
    clouds(c,w,h,mx,my,rng);
    range(c,w,h,0,gradient(c,h*.4,h,[[0,"#23537b"],[1,"#87cfe0"]]),rng,0);
    range(c,w,h,1,gradient(c,h*.6,h,[[0,"#103356"],[1,"#68a4c6"]]),rng,0);
    range(c,w,h,2,gradient(c,h*.61,h,[[0,"#10284e"],[1,"#387797"]]),rng,13);
    range(c,w,h,3,gradient(c,h*.68,h,[[0,"#081e37"],[1,"#275877"]]),rng,32);
    const fog=gradient(c,h*.69,h,[[0,"#72e4ff00"],[.65,"#9be8ff5c"],[1,"#b1e9f3b0"]]);
    c.fillStyle=fog;
    c.fillRect(0,h*.69,w,h*.32);
    if(menu) {
      const g = c.createLinearGradient(0,0,w*.72,0);
      g.addColorStop(0,"#030b20db");
      g.addColorStop(.47,"#0616348a");
      g.addColorStop(1,"transparent");
      c.fillStyle=g;
      c.fillRect(0,0,w,800);
    }
    const ridge=ground(c,w,h,menu,rng);
    return {sky:c.canvas,w,h,ridge};
  }
  globalThis.Scenery={paint,glow,disk};
})();
