(() => {
  "use strict";

  // Offline HTML to offline HTML. ICE completes before either code is copied.
  const HELLO = 0x4E46000A;
  const PREFIX = "NF" + (HELLO & 0xffff) + ".";
  const MAX_CODE = 32768, MAX_FRAME = 1024 * 1024, PACKET = 16384;
  const invalid = "邀请码或回执无效，请双方重新创建连接。";
  const failed = "连接失败，请确认双方使用同一网络和游戏版本。";
  const malformed = "对方的数据格式异常，连接已断开";
  let current = null;

  function local(address) {
    if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/i.test(address)) return true;
    if (/^(?:f[cd][a-f0-9]{2}|fe[89ab][a-f0-9]):[a-f0-9:]{1,34}$/i.test(address)) {
      try { return !!new URL("http://[" + address + "]/").hostname; } catch { return false; }
    }
    return /^(?:10\.|127\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address)
      && /^(?:\d{1,3}\.){3}\d{1,3}$/.test(address)
      && address.split(".").every(n => +n < 256 && String(+n) === n);
  }

  // Only exchange one data section. Drop browser-specific extensions, public
  // interface addresses and all but direct UDP host candidates. A pasted code
  // must already be in this exact form before being passed to the browser.
  function canonical(sdp, type) {
    const lines = sdp.split(/\r?\n/);
    function field(pattern) {
      const line = lines.find(l => pattern.test(l));
      if (!line) throw Error(invalid);
      return line;
    }
    const candidates = [];
    for (const line of lines) {
      const m = /^(a=candidate:[a-z0-9+/]{1,32} 1 udp \d{1,10} ([\w.:-]+) (\d{1,5}) typ host)(?: |$)/i.exec(line);
      if (m && local(m[2]) && +m[3] > 0 && +m[3] <= 65535) candidates.push(m[1]);
    }
    if (!candidates.length || candidates.length > 64) throw Error(invalid);
    const mid = field(/^a=mid:[\w.-]{1,32}$/);
    return [
      "v=0", "o=- 1 1 IN IP4 127.0.0.1", "s=-", "t=0 0", "a=group:BUNDLE " + mid.slice(6),
      "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 0.0.0.0",
      ...candidates, "a=end-of-candidates",
      field(/^a=ice-ufrag:[a-zA-Z0-9+/]{4,256}$/), field(/^a=ice-pwd:[a-zA-Z0-9+/]{22,256}$/),
      field(/^a=fingerprint:sha-256 (?:[a-f0-9]{2}:){31}[a-f0-9]{2}$/i),
      field(type === "offer" ? /^a=setup:actpass$/ : /^a=setup:(active|passive)$/),
      mid, field(/^a=sctp-port:\d{1,5}$/),
      lines.find(l => /^a=max-message-size:\d{1,10}$/.test(l)) || "a=max-message-size:65536", ""
    ].join("\r\n");
  }

  function prefix(type) { return PREFIX + (type === "offer" ? "O." : "A."); }
  function encode({type,sdp}) {
    return prefix(type) + btoa(canonical(sdp,type)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  }
  function decode(code,type) {
    if (typeof code !== "string" || code.length > MAX_CODE) throw Error(invalid);
    code = code.trim();
    const head = prefix(type);
    if (!code.startsWith(head)) throw Error(invalid);
    const sdp = atob(code.slice(head.length).replace(/-/g,"+").replace(/_/g,"/"));
    if (encode({type,sdp}) !== code) throw Error(invalid);
    return {type,sdp};
  }

  function close() {
    const room = current;
    if (!room) return;
    current = null;
    clearTimeout(room.timer);
    room.channel?.close();
    room.pc?.close();
  }
  function stop(room,reason) {
    if (room !== current) return;
    close();
    window.lanEvent(room.open ? "closed" : "error",reason || (room.open ? "对方已离开或网络中断" : failed));
  }

  // A reliable ordered channel needs only one flag byte (last packet = 1).
  // Decode UTF-8 after reassembly so a multibyte character can span packets.
  function attach(room,channel) {
    if (room !== current) return channel.close();
    if (room.channel || channel.label !== PREFIX || !channel.ordered ||
        channel.maxRetransmits != null || channel.maxPacketLifeTime != null) return stop(room,failed);
    room.channel = channel;
    channel.binaryType = "arraybuffer";
    const frame = new Uint8Array(MAX_FRAME), utf8 = new TextDecoder("utf-8",{fatal:true});
    let size = 0;
    channel.onmessage = ({data}) => {
      if (room !== current) return;
      if (!(data instanceof ArrayBuffer) || data.byteLength < 2 || data.byteLength > PACKET ||
          size + data.byteLength - 1 > MAX_FRAME) return stop(room,malformed);
      const part = new Uint8Array(data);
      if (part[0] > 1) return stop(room,malformed);
      frame.set(part.subarray(1),size);
      size += part.length - 1;
      if (!part[0]) return;
      let text;
      try { text = utf8.decode(frame.subarray(0,size)); } catch { return stop(room,malformed); }
      size = 0;
      window.lanEvent("message",text);
    };
    channel.onclose = channel.onerror = () => stop(room);
    channel.onopen = () => {
      if (room !== current || room.open) return;
      clearTimeout(room.timer);
      room.open = true;
      window.lanEvent("connected","");
    };
    if (channel.readyState === "open") channel.onopen();
  }

  function send(text) {
    const room = current;
    if (!room?.open || !text) return;
    const bytes = text.length <= MAX_FRAME && new TextEncoder().encode(text);
    if (!bytes || bytes.length > MAX_FRAME) return stop(room,"战局数据过大，连接已断开");
    const n = Math.min(PACKET,room.pc.sctp?.maxMessageSize || PACKET) - 1;
    if (n < 1 || Math.ceil(bytes.length / n) > 4096 || room.channel.bufferedAmount > 4 * MAX_FRAME)
      return stop(room,"传输拥堵，请重新连接");
    try {
      for (let i = 0; i < bytes.length; i += n) {
        const part = new Uint8Array(1 + Math.min(n,bytes.length - i));
        part[0] = i + n >= bytes.length ? 1 : 0;
        part.set(bytes.subarray(i,i+n),1);
        room.channel.send(part);
      }
    } catch { stop(room); }
  }

  async function start(host,code) {
    close();
    const room = current = {host};
    let offer;
    if (!host) {
      try { offer = decode(code,"offer"); } catch { return stop(room,invalid); }
    }
    try {
      const pc = room.pc = new window.RTCPeerConnection({iceServers:[]});
      room.timer = setTimeout(() => stop(room,failed),8000);
      pc.onconnectionstatechange = () => {
        if (["failed","closed","disconnected"].includes(pc.connectionState)) stop(room);
      };
      pc.ondatachannel = e => attach(room,e.channel);
      if (host) attach(room,pc.createDataChannel(PREFIX,{ordered:true}));
      else await pc.setRemoteDescription(offer);
      if (room !== current) return;
      await pc.setLocalDescription(host ? await pc.createOffer() : await pc.createAnswer());
      if (room !== current) return;
      pc.onicegatheringstatechange = () => {
        if (room !== current || pc.iceGatheringState !== "complete" || room.issued) return;
        room.issued = true;
        clearTimeout(room.timer);
        let value;
        try { value = encode(pc.localDescription); } catch { return stop(room,"未找到可用的局域网地址"); }
        window.lanEvent(host ? "offer" : "answer",value);
      };
      pc.onicegatheringstatechange();
    } catch { stop(room,failed); }
  }

  async function answer(code) {
    const room = current;
    if (!room?.host || !room.issued || room.accepted || room.open) return;
    room.accepted = true;
    room.timer = setTimeout(() => stop(room,failed),15000);
    try { await room.pc.setRemoteDescription(decode(code,"answer")); }
    catch { stop(room,invalid); }
  }

  window.WebPeer = Object.freeze({desktop:true,host:()=>start(true),join:code=>start(false,code),
    answer,send,close,exitGame:close});
  window.addEventListener("pagehide",close);
})();
