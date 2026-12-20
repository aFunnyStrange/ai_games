"use strict";
const Art = (() => {
  const colors = ["#ffa55e","#68dce4","#ac94ff","#a4da79"];
  function poly(c, fill, pts) {
    c.fillStyle = fill; c.beginPath(); c.moveTo(pts[0],pts[1]);
    for(let i=2;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
    c.closePath(); c.fill();
  }
  function landscape(stage) {
    const img=document.createElement("canvas"); img.width=450; img.height=300;
    const c=img.getContext("2d");
    let seed=770+stage;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const skies=[["#302d50","#b15b77","#ffa976"],["#202743","#695182","#d995ae"],["#253b59","#728b9b","#ffd091"]];
    const sky=c.createLinearGradient(0,0,0,212);
    skies[stage].forEach((v,i)=>sky.addColorStop(i/2,v)); c.fillStyle=sky;c.fillRect(0,0,450,300);
    for(let i=0;i<95;i++){c.fillStyle="rgba(255,229,192,"+(random()*.55)+")";c.fillRect(random()*450,random()*140,1,1);}
    const sun=c.createLinearGradient(0,37,0,163);sun.addColorStop(0,"#fff3ac");sun.addColorStop(1,"#ff9160");
    c.fillStyle=sun;
    for(let y=-57;y<57;y++){if(y>12 && (y+60)%10<Math.floor((y-9)/14)+1)continue;
      const w=Math.floor(Math.sqrt(57*57-y*y));c.fillRect(299-w,93+y,w*2,1);}
    for(let i=0;i<58;i++){const x=random()*450,y=15+random()*152,w=6+random()*73;
      c.fillStyle=y>90?"#f29c8770":"#d7889560";c.fillRect(x,y,w,1+random()*2);c.fillRect(x+w*.2,y-2,w*.5,2);}
    const layers=[["#ad6877","#ca8080"],["#88556c","#ad6875"],["#63445e","#835367"],["#41344e","#61435a"],["#29283e","#48364b"],["#201f30","#342b3e"]];
    layers.forEach(([dark,light],j)=>{
      let x=-50, prev=157+j*19;
      while(x<450){const w=28+random()*64, peak=x+w*(.28+random()*.43), y=143+j*20-random()*(19+j*4), end=157+j*20+random()*15;
        poly(c,dark,[x,prev,peak,y,x+w,end,x+w,300,x,300]);
        poly(c,light,[x,prev,peak,y,peak-4,y+10,peak+2,y+11,peak-12,y+22,peak-6,y+19,x+w*.18,prev+6,x,prev+12]);
        x+=w;prev=end;
      }
    });
    for(let i=0;i<44;i++){let x=random()*450,y=265+random()*21;c.fillStyle="#1c1d2b";c.fillRect(x,y,3+random()*12,300-y);c.fillRect(x+2,y-5,1,9);c.fillStyle="#c77460";c.fillRect(x+1,y+3,2,1);}
    return img;
  }
  // Aircraft coordinates face upward; mirrored wing panels share a central fuselage.
  function craft(c,x,y,scale,angle,tint,time,frame=1) {
    c.save();c.translate(x,y);c.rotate(angle);c.scale(scale,scale);
    if(frame===0){c.scale(.72,1.12);poly(c,tint,[-12,13,-18,23,0,17,18,23,12,13]);}
    if(frame===2){c.scale(1.12,.94);
      for(const side of [-1,1]){c.save();c.scale(side,1);
        poly(c,"#676c79",[8,-13,19,-19,29,-13,30,15,19,20,9,16]);
        c.fillStyle=tint;c.fillRect(21,-18,5,30);c.fillStyle="#eae1cb";c.fillRect(22,-23,3,14);c.restore();}}

    for(const side of [-1,1]){c.save();c.scale(side,1);
      const flame=8+Math.sin(time*22)*3;
      poly(c,"#e75e4c",[8,15,16,14,13,27+flame,11,24,10,29+flame]);
      poly(c,"#ffe2a1",[10,15,14,15,12,25+flame*.35]);
      poly(c,"#302e41",[2,-18,9,-13,11,-4,29,14,29,19,15,15,15,20,8,21,3,12]);
      poly(c,"#bfc3bc",[7,-12,11,-4,27,12,26,15,10,10,5,1]);
      poly(c,"#e5d8bf",[9,-5,26,12,16,8,7,0]);
      poly(c,tint,[14,2,18,6,18,9,14,7]);
      poly(c,"#777e84",[7,0,14,8,16,16,10,16,6,11]);
      poly(c,"#ede2c9",[8,1,12,5,13,13,10,12]);
      poly(c,"#444858",[9,15,16,15,15,19,9,19]);
      poly(c,"#e2d3b0",[22,8,24,8,23,2,22,1]);
      c.restore();}
    poly(c,"#393e50",[-5,13,-7,-4,-3,-22,0,-32,3,-24,7,-3,5,14,0,19]);
    poly(c,"#e9dfc9",[-4,9,-5,-5,0,-29,3,-16,5,-3,3,10,0,14]);
    poly(c,"#9d9e9e",[0,-29,4,-15,6,-2,4,11,0,14,2,-4]);
    poly(c,"#37455b",[-3,-5,-2,-13,0,-18,3,-11,3,-5,0,-2]);
    poly(c,"#93e8e4",[-2,-7,-1,-13,0,-15,1,-11,0,-7]);
    poly(c,tint,[-2,4,2,4,2,13,0,17,-2,13]);c.restore();
  }
  const scenes=[0,1,2].map(landscape);
  function background(c,stage,menu,t) {
    c.imageSmoothingEnabled=false;c.drawImage(scenes[stage],0,0,900,600);
    if(menu){
      for(const [x,y,len] of [[595,224,187],[620,252,201],[417,178,95]]){
        const grad=c.createLinearGradient(x-len,y+len*.68,x,y);grad.addColorStop(0,"#eed1a200");grad.addColorStop(1,"#fff2c4b0");
        poly(c,grad,[x,y,x+3,y+4,x-len,y+len*.68]);}
      craft(c,425,169,1.02,.98,colors[1],t);
      craft(c,640,210,3.65,.98,colors[0],t);
    }else{c.fillStyle="#15152269";c.fillRect(0,0,900,600);}
  }
  function enemy(c,e,t){
    c.save();c.translate(e.x,e.y);const s=e.boss?3.6:e.heavy?1.35:.85;c.scale(s,s);
    poly(c,"#301f39",[-25,-10,-13,-4,-6,-14,6,-14,13,-4,25,-10,21,8,9,10,0,19,-9,10,-21,8]);
    for(const sign of [-1,1]){c.save();c.scale(sign,1);
      poly(c,e.role?.color??(e.boss?"#ba80b5":"#c97881"),[3,-10,10,-5,14,0,24,-8,19,6,7,8,3,14]);
      poly(c,"#77465f",[8,0,18,2,22,-5,18,7,7,9]);
      c.fillStyle="#ffe0a3";c.fillRect(12,3,5,2);c.restore();}
    poly(c,"#eee0c6",[-4,-9,3,-9,5,2,0,13,-5,2]);c.fillStyle="#ff534c";c.fillRect(-2,1,4,3);c.restore();
  }
  return {background,craft,enemy,colors};
})();