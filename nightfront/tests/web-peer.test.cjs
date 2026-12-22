"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {HELLO,MAX_FRAME} = require("../pc/link.cjs");
const source = fs.readFileSync(path.join(__dirname,"../pc/web-peer.js"),"utf8");
const mdns = "acf0701c-4346-46fb-a9ed-085aa81773ca.local";

function description(type,addresses) {
  const lines = ["v=0","o=- 10 2 IN IP4 127.0.0.1","s=-","t=0 0","a=group:BUNDLE 0",
    "m=application 62642 UDP/DTLS/SCTP webrtc-datachannel","c=IN IP4 8.8.8.8",
    ...addresses.map((ip,i) => "a=candidate:"+i+" 1 udp 12345 "+ip+" 62642 typ host generation 0 network-cost 999"),
    "a=candidate:19 1 udp 12346 10.0.0.5 5000 typ relay raddr 10.1.2.4 rport 5001",
    "a=ice-ufrag:abc+","a=ice-pwd:abcdefgHIjKLMnopqRSTuv1234","a=ice-options:trickle",
    "a=fingerprint:sha-256 "+Array(32).fill("AA").join(":"),
    "a=setup:"+(type==="offer"?"actpass":"active"),"a=mid:0","a=sctp-port:5000","a=max-message-size:262144",""];
  return {type,sdp:lines.join("\r\n")};
}

function channel(label) {
  return {
    label,ordered:true,readyState:"connecting",bufferedAmount:0,sizes:[],
    open() { this.readyState="open"; this.onopen(); },
    close() { this.readyState="closed"; this.onclose?.(); },
    send(packet) { this.sizes.push(packet.byteLength); this.remote.onmessage({data:packet.buffer}); }
  };
}

function browser({addresses=[mdns],delayed=false}={}) {
  const events=[],peers=[],timers=new Set();
  class Peer {
    constructor(options) {
      this.options=options;
      this.iceGatheringState=delayed ? "gathering" : "complete";
      this.sctp={maxMessageSize:1024};
      peers.push(this);
    }
    createDataChannel(label,{ordered}) {
      assert.equal(ordered,true);
      return this.channel=channel(label);
    }
    createOffer() { return description("offer",addresses); }
    createAnswer() { return description("answer",addresses); }
    setLocalDescription(desc) { this.localDescription=desc; }
    setRemoteDescription(desc) { this.remoteDescription=desc; }
    complete() { this.iceGatheringState="complete"; this.onicegatheringstatechange(); }
    close() { this.closed=true; }
  }
  const window={RTCPeerConnection:Peer,lanEvent:(...args)=>events.push(args),addEventListener(){}};
  vm.runInNewContext(source,{window,URL,atob,btoa,ArrayBuffer,Uint8Array,TextEncoder,TextDecoder,
    setTimeout:f=>{timers.add(f);return f;},clearTimeout:f=>timers.delete(f)});
  return {api:window.WebPeer,events,peers,timers,get pc(){return peers.at(-1);},
    take(type) { const event=events.shift(); assert.equal(event?.[0],type); return event[1]; }};
}

async function pair() {
  const a=browser(), b=browser();
  await a.api.host();
  await b.api.join(a.take("offer"));
  await a.api.answer(b.take("answer"));
  const x=a.pc.channel, y=channel(x.label);
  b.pc.ondatachannel({channel:y});
  x.remote=y; y.remote=x;
  x.open(); y.open();
  a.take("connected"); b.take("connected");
  assert.equal(a.timers.size+b.timers.size,0);
  return {a,b,x,y};
}

test("offline codes retain direct LAN hosts including mDNS, without public interfaces, relays or ICE servers",async()=>{
  assert.equal(Number(source.match(/const HELLO = (0x\w+)/)[1]),HELLO);
  const local=[mdns,"10.0.0.1","172.31.0.1","192.168.2.3","169.254.0.1","fd00::1","fe80::1234"];
  const rejected=["8.8.8.8","172.32.1.2","192.168.0.300","test.example","bad.local.example","2001:db8::1"];
  const host=browser({addresses:[...local,...rejected]}),guest=browser();
  assert.equal(host.api.desktop,true);
  await host.api.host();
  assert.equal(host.pc.options.iceServers.length,0);
  const code=host.take("offer");
  assert.match(code,/^NF10\.O\.[\w-]+$/);
  await guest.api.join(" "+code+"\n");
  const {sdp}=guest.pc.remoteDescription;
  for (const ip of local) assert.ok(sdp.includes(" "+ip+" "),ip);
  for (const bad of [...rejected,"relay","trickle"]) assert.ok(!sdp.includes(bad),bad);
  await host.api.answer(guest.take("answer"));
  assert.equal(host.pc.remoteDescription.type,"answer");
  const none=browser({addresses:rejected});
  await none.api.host();
  assert.match(none.take("error"),/局域网/);
});

test("invalid version, code type, candidates and extra SDP are rejected before browser signaling",async()=>{
  const a=browser(), b=browser();
  await a.api.host();
  const code=a.take("offer"), sdp=Buffer.from(code.slice(7),"base64url").toString();
  const edit=(from,to)=>"NF10.O."+Buffer.from(sdp.replace(from,to)).toString("base64url");
  for (const bad of [null,"","NF10.O.%","a".repeat(32769),code.replace("NF10","NF09"),
    code.replace(".O.",".A."),edit(mdns,"example.com"),edit(mdns,"8.8.8.8"),edit(mdns,"172.017.0.2"),
    edit("typ host","typ relay"),edit("62642 typ","99999 typ"),edit("a=mid:0","a=mid:0\r\nm=audio 9 RTP/AVP 0")]) {
    await b.api.join(bad);
    assert.match(b.take("error"),/邀请码/);
  }
  assert.equal(b.peers.length,0);
  await a.api.answer(code);
  assert.match(a.take("error"),/回执/);
  assert.ok(a.pc.closed);
});

test("only current room emits one code, stale events and duplicate answers do not disturb a reconnect",async()=>{
  const a=browser({delayed:true}),b=browser();
  await a.api.host();
  const stale=a.pc;
  assert.equal(a.events.length,0);
  await a.api.host();
  stale.complete();
  stale.channel.open();
  assert.ok(stale.closed);
  assert.equal(a.events.length,0);
  a.pc.complete(); a.pc.complete();
  await b.api.join(a.take("offer"));
  assert.equal(a.timers.size,0);
  await a.api.answer(b.take("answer"));
  await a.api.answer("invalid");
  assert.equal(a.events.length,0);
  for(const expire of a.timers) expire();
  a.take("error");
  assert.ok(a.pc.closed);
  await a.api.host();
  a.api.exitGame();
  a.pc.complete();
  assert.equal(a.timers.size+a.events.length,0);
});

test("ordered bidirectional UTF-8 frames respect negotiated packet size and exact 1 MiB limit",async()=>{
  const {a,b,x,y}=await pair();
  a.pc.sctp.maxMessageSize=1025;
  const large="夜幕战线".repeat(Math.floor(MAX_FRAME/12))+"abcd";
  assert.equal(Buffer.byteLength(large),MAX_FRAME);
  for(const text of ["准备",large,"消息三"]) a.api.send(text);
  for(const text of ["准备",large,"消息三"]) assert.equal(b.take("message"),text);
  assert.equal(Math.max(...x.sizes),1025);
  b.pc.sctp.maxMessageSize=0;
  b.api.send(large);
  assert.equal(a.take("message"),large);
  assert.equal(Math.max(...y.sizes),16384);
  a.api.send(large+"!");
  assert.match(a.take("closed"),/过大/);
  x.close();
  assert.equal(a.events.length,0);
});

test("malformed messages, oversized partial frames and blocked output close exactly once",async()=>{
  for (const data of ["text",new Uint8Array([2,1]).buffer,new Uint8Array([1,255]).buffer,new ArrayBuffer(16385)]) {
    const {a,x}=await pair();
    x.onmessage({data});
    assert.match(a.take("closed"),/格式/);
    assert.equal(a.events.length,0);
  }
  const {a,b,x,y}=await pair();
  for(let i=0;i<65;i++) x.onmessage({data:new ArrayBuffer(16384)});
  assert.match(a.take("closed"),/格式/);
  y.bufferedAmount=5*MAX_FRAME;
  b.api.send("late");
  assert.match(b.take("closed"),/拥堵/);
});
