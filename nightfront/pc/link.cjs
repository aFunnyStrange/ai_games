"use strict";

// Same wire format as LanLink.java. Each instance belongs to exactly one tab.
const net = require("node:net");
const os = require("node:os");
const PORT = 38261;
const HELLO = 0x4E46000A; // Both players must ready up before the first frame.
const MAX_FRAME = 1024 * 1024;
const CONNECT_MS = 4500, READ_MS = 9000;
const connectError = "连接失败，请确认同一 Wi-Fi 或热点、房主地址及游戏版本";
const offline = "对方已离开或网络中断";

function localIP(value) {
  if (typeof value !== "string" || !/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) return null;
  const ip = value.split(".").map(Number).join(".");
  if (!net.isIPv4(ip)) return null;
  return /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) ? ip : null;
}

function addresses() {
  const lan = new Set(), other = new Set();
  for (const [name, network] of Object.entries(os.networkInterfaces())) {
    const target = /vmware|vbox|virtual|vEthernet|tun\d|docker|vpn/i.test(name) ? other : lan;
    for (const nic of network || []) {
      if (!nic.internal && localIP(nic.address)) target.add(nic.address);
    }
  }
  return [...new Set([...lan, ...other, "127.0.0.1"])];
}

function word(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(value);
  return buffer;
}

class LanLink {
  constructor(notify, {port = PORT, hosts = addresses} = {}) {
    this.notify = notify;
    this.port = port;
    this.hosts = hosts;
    this.listeners = new Set();
    this.peers = new Set();
    this.closed = false;
    this.pending = 0;
  }

  host() {
    // Bind only to private IPv4 interfaces. A public adapter should never
    // expose either the game or the browser bridge.
    const hosts = this.hosts().filter(localIP);
    if (!hosts.length) return this.finish("error", "未找到可用的局域网地址");
    const ready = new Set();
    let waiting = hosts.length;
    const done = () => {
      if (--waiting || this.closed || this.peer) return;
      if (!ready.size) return this.finish("error", "无法创建房间，请检查网络和端口，或关闭其他房间");
      const visible = hosts.filter(ip => ready.has(ip) && !ip.startsWith("127."));
      this.notify("hosting", visible.join(","));
    };
    for (const ip of hosts) {
      const server = net.createServer(socket => {
        if (this.peer || this.closed || this.peers.size >= 4 || !localIP(socket.remoteAddress))
          return socket.destroy();
        this.handshake(socket, true);
      });
      this.listeners.add(server);
      server.once("error", () => {
        this.listeners.delete(server);
        if (!ready.delete(ip)) done();
        else if (!ready.size) this.finish("error", "网络已断开，请重新创建房间");
      });
      server.listen({host:ip, port:this.port, backlog:2}, () => {
        if (this.closed || this.peer) return server.close();
        ready.add(ip);
        done();
      });
    }
  }

  join(address) {
    const ip = localIP(address);
    if (!ip) return this.finish("error", "请输入房主的局域网 IPv4 地址");
    this.handshake(net.connect({host:ip, port:this.port, family:4}), false);
  }

  handshake(socket, hosting) {
    const deadline = setTimeout(() => socket.destroy(), CONNECT_MS);
    this.peers.add(socket);
    socket.setNoDelay(true);
    socket.on("error", () => socket.destroy());
    socket.once("end", () => socket.destroy());
    socket.once("close", () => {
      clearTimeout(deadline);
      this.peers.delete(socket);
      if (this.peer === socket) this.finish("closed", offline);
      else if (!hosting) this.finish("error", connectError);
    });
    socket.write(word(HELLO));
    let length = null;
    socket.on("readable", () => {
      if (this.closed || socket.destroyed) return;
      if (socket !== this.peer) {
        const hello = socket.read(4);
        if (!hello) return;
        if (this.peer || hello.readUInt32BE() !== HELLO) return socket.destroy();
        clearTimeout(deadline);
        this.peer = socket;
        this.stopAccepting();
        for (const other of this.peers) if (other !== socket) other.destroy();
        this.lastRead = this.lastWrite = Date.now();
        // Writes also reset net.Socket's idle timeout. Track received traffic
        // separately so sending our own heartbeat cannot hide an absent peer.
        this.clock = setInterval(() => {
          const now = Date.now();
          if (now - this.lastRead >= READ_MS) return this.finish("closed", "网络超时，请重新连接");
          if (now - this.lastWrite >= 2000) this.write(word(0));
        }, 1000);
        this.notify("connected", socket.remoteAddress);
      }
      this.lastRead = Date.now();
      // read(n) leaves fragmented headers and bodies in Node's receive queue.
      while (!this.closed && !socket.destroyed) {
        if (length === null) {
          const header = socket.read(4);
          if (!header) return;
          const n = header.readUInt32BE();
          if (n > MAX_FRAME) return this.finish("closed", "对方的数据格式异常，连接已断开");
          if (!n) continue;
          length = n;
        }
        const body = socket.read(length);
        if (!body) return;
        length = null;
        this.notify("message", body.toString("utf8"));
      }
    });
  }

  write(buffer) {
    if (this.pending >= 32) return this.finish("closed", "传输拥堵，请重新连接");
    this.pending++;
    this.lastWrite = Date.now();
    this.peer.write(buffer, () => this.pending--);
  }

  send(buffer) {
    if (this.closed || !this.peer || !buffer.length) return;
    if (buffer.length > MAX_FRAME) return this.finish("closed", "战局数据过大，连接已断开");
    this.write(Buffer.concat([word(buffer.length), buffer]));
  }

  stopAccepting() {
    for (const server of this.listeners) server.close();
    this.listeners.clear();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.clock);
    this.stopAccepting();
    for (const socket of this.peers) socket.destroy();
    this.peers.clear();
  }

  finish(type, data) {
    if (this.closed) return;
    this.close();
    this.notify(type, data);
  }
}

module.exports = {LanLink, PORT, HELLO, MAX_FRAME, localIP};
