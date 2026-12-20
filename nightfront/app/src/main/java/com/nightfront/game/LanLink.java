package com.nightfront.game;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.Closeable;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Enumeration;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/** One host and one guest. Events arrive in order on the transport threads. */
public final class LanLink implements AutoCloseable {
    public interface Listener {
        void onEvent(String type, String data);
    }

    private static final int PORT = 38261;
    private static final int HELLO = 0x4E460003; // NF, wire version 3 includes captured ground
    private static final int CONNECT_MS = 4500;
    private static final int READ_MS = 9000;
    private static final int MAX_FRAME = 512 * 1024;
    private final Listener listener;
    private Session current;

    public LanLink(Listener listener) {
        this.listener = listener;
    }

    public void host() {
        start(null);
    }

    public void join(String ip) {
        start(ip == null ? "" : ip.trim());
    }

    private synchronized void start(String ip) {
        close();
        current = new Session(ip);
        new Thread(current, "Nightfront-LAN").start();
    }

    public synchronized void send(String text) {
        if (current == null || current.writer == null || text == null || text.isEmpty()) return;
        if (text.length() > MAX_FRAME || !current.outbound.offer(text)) {
            current.finish("closed", "传输拥堵，请检查网络后重新连接");
        }
    }

    @Override public synchronized void close() {
        if (current == null) return;
        Session old = current;
        current = null;
        if (old.writer != null) old.writer.interrupt();
        release(old.server); // unblocks accept()
        release(old.socket); // unblocks connect(), read() and write()
    }

    private static void release(Closeable resource) {
        if (resource == null) return;
        try {
            resource.close();
        } catch (IOException ignored) {
            // The connection is already being torn down.
        }
    }

    private static boolean local(InetAddress ip) {
        return ip instanceof Inet4Address &&
                (ip.isSiteLocalAddress() || ip.isLinkLocalAddress() || ip.isLoopbackAddress());
    }

    // Parse a decimal IPv4 literal without DNS or the abbreviated IPv4 forms.
    private static InetAddress parse(String text) throws IOException {
        if (!text.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) return null;
        String[] parts = text.split("\\.");
        byte[] bytes = new byte[4];
        for (int i = 0; i < 4; i++) {
            int value = Integer.parseInt(parts[i]);
            if (value > 255) return null;
            bytes[i] = (byte) value;
        }
        InetAddress ip = InetAddress.getByAddress(bytes);
        return local(ip) ? ip : null;
    }

    private static String addresses() {
        Enumeration<NetworkInterface> networks;
        try {
            networks = NetworkInterface.getNetworkInterfaces();
        } catch (SocketException | SecurityException unavailable) {
            // The listener can still accept connections when interface discovery is unavailable.
            return "";
        }
        if (networks == null) return "";
        Set<String> wifi = new LinkedHashSet<>();
        Set<String> other = new LinkedHashSet<>();
        for (NetworkInterface nic : Collections.list(networks)) {
            String name = nic.getName().toLowerCase(Locale.ROOT);
            if (name.matches("(rmnet|ccmni|pdp|wwan|tun|ppp|v4-).*")) continue;
            Set<String> group = name.matches("(.*wlan|wifi|ap|softap|bridged|br_).*") ? wifi : other;
            for (InetAddress ip : Collections.list(nic.getInetAddresses())) {
                if (local(ip) && !ip.isLoopbackAddress()) group.add(ip.getHostAddress());
            }
        }
        wifi.addAll(other);
        StringBuilder result = new StringBuilder();
        for (String ip : wifi) {
            if (result.length() > 0) result.append(',');
            result.append(ip);
        }
        return result.toString();
    }

    // A new session replaces all state. Only the current session may emit events.
    private final class Session implements Runnable {
        final String ip;
        final ArrayBlockingQueue<String> outbound = new ArrayBlockingQueue<>(32);
        ServerSocket server;
        Socket socket;
        Thread writer;

        Session(String ip) {
            this.ip = ip;
        }

        void finish(String type, String data) {
            synchronized (LanLink.this) {
                if (current != this) return;
                close();
                listener.onEvent(type, data);
            }
        }

        boolean notifyIfCurrent(String type, String data) {
            synchronized (LanLink.this) {
                if (current != this) return false;
                listener.onEvent(type, data);
                return current == this;
            }
        }

        @Override public void run() {
            boolean connected = false;
            try {
                if (ip == null) {
                    if (!waitForGuest()) return;
                } else {
                    InetAddress target = parse(ip);
                    if (target == null) {
                        finish("error", "请输入房主的局域网 IPv4 地址");
                        return;
                    }
                    synchronized (LanLink.this) {
                        if (current != this) return;
                        socket = new Socket();
                    }
                    socket.connect(new InetSocketAddress(target, PORT), CONNECT_MS);
                    handshake();
                }
                DataInputStream in = new DataInputStream(new BufferedInputStream(socket.getInputStream()));
                synchronized (LanLink.this) {
                    if (current != this) return;
                    writer = new Thread(this::writeLoop, "Nightfront-LAN-TX");
                    writer.start();
                    connected = true;
                    if (!notifyIfCurrent("connected", socket.getInetAddress().getHostAddress())) return;
                }
                while (true) {
                    int length = in.readInt();
                    if (length == 0) continue; // heartbeat
                    if (length < 0 || length > MAX_FRAME) {
                        finish("closed", "对方的数据格式异常，连接已断开");
                        return;
                    }
                    byte[] frame = new byte[length];
                    in.readFully(frame);
                    if (!notifyIfCurrent("message", new String(frame, StandardCharsets.UTF_8))) return;
                }
            } catch (IOException | SecurityException failure) {
                if (connected) {
                    finish("closed", failure instanceof SocketTimeoutException
                            ? "网络超时，请重新连接" : "对方已离开或网络中断");
                } else {
                    finish("error", ip == null ? "无法创建房间，请检查网络或端口"
                            : "连接失败，请确认同一 Wi-Fi 或热点、房主地址及游戏版本");
                }
            }
        }

        private boolean waitForGuest() throws IOException {
            synchronized (LanLink.this) {
                if (current != this) return false;
                server = new ServerSocket();
            }
            server.setReuseAddress(true);
            server.bind(new InetSocketAddress(PORT), 1);
            if (!notifyIfCurrent("hosting", addresses())) return false;
            while (true) {
                Socket peer = server.accept();
                synchronized (LanLink.this) {
                    if (current != this) {
                        release(peer);
                        return false;
                    }
                    socket = peer;
                }
                try {
                    if (local(peer.getInetAddress())) {
                        handshake();
                        release(server);
                        return true;
                    }
                } catch (IOException ignored) {
                    // An incompatible or incomplete hello must not consume the room.
                }
                release(peer);
            }
        }

        private void handshake() throws IOException {
            socket.setTcpNoDelay(true);
            socket.setSoTimeout(CONNECT_MS);
            new DataOutputStream(socket.getOutputStream()).writeInt(HELLO);
            if (new DataInputStream(socket.getInputStream()).readInt() != HELLO) {
                throw new IOException("Incompatible Nightfront peer");
            }
            socket.setSoTimeout(READ_MS);
        }

        private void writeLoop() {
            try {
                DataOutputStream out = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
                while (!Thread.currentThread().isInterrupted()) {
                    String text = outbound.poll(2, TimeUnit.SECONDS);
                    if (text == null) {
                        out.writeInt(0);
                    } else {
                        byte[] frame = text.getBytes(StandardCharsets.UTF_8);
                        if (frame.length > MAX_FRAME) {
                            finish("closed", "战局数据过大，连接已断开");
                            return;
                        }
                        out.writeInt(frame.length);
                        out.write(frame);
                    }
                    out.flush();
                }
            } catch (InterruptedException stopped) {
                Thread.currentThread().interrupt();
            } catch (IOException failure) {
                finish("closed", "对方已离开或网络中断");
            }
        }
    }
}
