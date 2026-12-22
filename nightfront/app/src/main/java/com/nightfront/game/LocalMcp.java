package com.nightfront.game;

import java.io.BufferedInputStream;
import java.io.Closeable;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.BindException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/** One HTTP POST per loopback connection. The bundled page owns all MCP and game logic. */
public final class LocalMcp implements AutoCloseable {
    public interface Listener {
        void onEvent(String type, String data, String body);
    }

    private static final int MAX_CLIENTS = 8;
    private static final int MAX_BODY = 65536;
    private static final Pattern HEADER = Pattern.compile("[!#$%&'*+.^_|~0-9A-Za-z-]+");
    private static final Pattern JSON = Pattern.compile(
            "application/json(?:\\s*;\\s*charset\\s*=\\s*(?:utf-8|\"utf-8\"))?", Pattern.CASE_INSENSITIVE);
    private final Listener listener;
    private final Map<String, Request> pending = new HashMap<>();
    private long sequence;
    private ServerSocket server;
    private ScheduledThreadPoolExecutor workers;

    public LocalMcp(Listener listener) {
        this.listener = listener;
    }

    public synchronized void open() {
        if (server == null) {
            try {
                server = bind();
            } catch (IOException | SecurityException unavailable) {
                listener.onEvent("error", "", null);
                return;
            }
            // Reserve one thread for hard deadlines, including slow reads and stalled writes.
            workers = new ScheduledThreadPoolExecutor(MAX_CLIENTS + 1);
            workers.setRemoveOnCancelPolicy(true);
            ServerSocket owner = server;
            new Thread(() -> listen(owner), "Nightfront-MCP").start();
        }
        listener.onEvent("port", Integer.toString(server.getLocalPort()), null);
    }

    private static ServerSocket bind() throws IOException {
        InetAddress loopback = InetAddress.getByAddress(new byte[]{127, 0, 0, 1});
        for (int port = 38262; port <= 38271; port++) {
            ServerSocket candidate = new ServerSocket();
            try {
                candidate.setReuseAddress(true);
                candidate.bind(new InetSocketAddress(loopback, port), MAX_CLIENTS);
                return candidate;
            } catch (BindException occupied) {
                release(candidate);
            } catch (IOException | SecurityException failure) {
                release(candidate);
                throw failure;
            }
        }
        throw new BindException("No free loopback MCP port");
    }

    private void listen(ServerSocket owner) {
        try {
            while (!owner.isClosed()) {
                Socket socket = owner.accept();
                synchronized (this) {
                    if (server != owner || pending.size() >= MAX_CLIENTS) {
                        release(socket);
                        continue;
                    }
                    Request request = new Request(socket, Long.toString(++sequence));
                    pending.put(request.id, request);
                    request.deadline = workers.schedule(() -> release(socket), 12, TimeUnit.SECONDS);
                    workers.execute(request);
                }
            }
        } catch (IOException | SecurityException stopped) {
            synchronized (this) {
                if (server != owner) return;
                close();
                listener.onEvent("error", "", null);
            }
        }
    }

    public synchronized void reply(String id, String json) {
        Request request = pending.get(id);
        if (request != null && json != null) request.reply.offer(json);
    }

    @Override public synchronized void close() {
        if (server == null) return;
        release(server);
        server = null;
        for (Request request : pending.values()) release(request.socket);
        pending.clear();
        workers.shutdownNow();
    }

    private static void release(Closeable resource) {
        try { resource.close(); } catch (IOException ignored) { }
    }

    private final class Request implements Runnable {
        final Socket socket;
        final String id;
        final ArrayBlockingQueue<String> reply = new ArrayBlockingQueue<>(1);
        ScheduledFuture<?> deadline;

        Request(Socket socket, String id) {
            this.socket = socket;
            this.id = id;
        }

        @Override public void run() {
            try {
                socket.setSoTimeout(3000);
                String body = readPost(socket);
                if (body == null) return;
                synchronized (LocalMcp.this) {
                    if (pending.get(id) != this || socket.isClosed()) return;
                    listener.onEvent("request", id, body);
                }
                String json = reply.poll(5, TimeUnit.SECONDS);
                if (json == null) reject(socket, "504 Gateway Timeout");
                else respond(socket, json.isEmpty() ? "202 Accepted" : "200 OK", json);
            } catch (IOException disconnected) {
                // A partial or abandoned HTTP call does not close the game room.
            } catch (InterruptedException stopped) {
                Thread.currentThread().interrupt();
            } finally {
                deadline.cancel(false);
                release(socket);
                synchronized (LocalMcp.this) { pending.remove(id); }
            }
        }
    }

    private static String readPost(Socket socket) throws IOException {
        DataInputStream in = new DataInputStream(new BufferedInputStream(socket.getInputStream()));
        byte[] header = new byte[8192];
        int n = 0, tail = 0;
        while (tail != 0x0d0a0d0a) { // CRLF CRLF
            if (n == header.length) return reject(socket, "431 Request Header Fields Too Large");
            int b = in.readUnsignedByte();
            if ((b < 32 && b != '\t' && b != '\r' && b != '\n') || b >= 127) {
                return reject(socket, "400 Bad Request");
            }
            header[n++] = (byte) b;
            tail = (tail << 8) | b;
        }
        String[] lines = new String(header, 0, n, StandardCharsets.US_ASCII).split("\r\n");
        String[] request = lines.length == 0 ? new String[0] : lines[0].split(" ", -1);
        if (request.length != 3 || !(request[2].equals("HTTP/1.1") || request[2].equals("HTTP/1.0"))) {
            return reject(socket, "400 Bad Request");
        }
        if (!request[1].equals("/mcp")) return reject(socket, "404 Not Found");
        if (!request[0].equals("POST")) return reject(socket, "405 Method Not Allowed");
        Map<String, String> headers = new HashMap<>();
        for (int i = 1; i < lines.length; i++) {
            String line = lines[i];
            int colon = line.indexOf(':');
            if (colon <= 0 || line.indexOf('\n') >= 0 || line.indexOf('\r') >= 0) {
                return reject(socket, "400 Bad Request");
            }
            String name = line.substring(0, colon).toLowerCase(Locale.ROOT);
            if (!HEADER.matcher(name).matches() || headers.put(name, line.substring(colon + 1).trim()) != null) {
                return reject(socket, "400 Bad Request");
            }
        }
        if (headers.containsKey("origin") ||
                !("127.0.0.1:" + socket.getLocalPort()).equals(headers.get("host"))) {
            return reject(socket, "403 Forbidden");
        }
        if (!JSON.matcher(headers.getOrDefault("content-type", "")).matches()) {
            return reject(socket, "415 Unsupported Media Type");
        }
        String length = headers.getOrDefault("content-length", "");
        if (headers.containsKey("transfer-encoding") || !length.matches("[0-9]+")) {
            return reject(socket, "400 Bad Request");
        }
        int size = length.length() > 9 ? MAX_BODY + 1 : Integer.parseInt(length);
        if (size > MAX_BODY) return reject(socket, "413 Payload Too Large");
        if (size == 0) return reject(socket, "400 Bad Request");
        byte[] body = new byte[size];
        in.readFully(body);
        try {
            return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(body)).toString();
        } catch (CharacterCodingException malformed) {
            return reject(socket, "400 Bad Request");
        }
    }

    private static String reject(Socket socket, String status) throws IOException {
        respond(socket, status, "");
        return null;
    }

    private static void respond(Socket socket, String status, String json) throws IOException {
        byte[] body = json.getBytes(StandardCharsets.UTF_8);
        String head = "HTTP/1.1 " + status + "\r\nConnection: close\r\nCache-Control: no-store\r\n"
                + "X-Content-Type-Options: nosniff\r\n"
                + (status.startsWith("405") ? "Allow: POST\r\n" : "")
                + "Content-Type: application/json\r\nContent-Length: " + body.length + "\r\n\r\n";
        OutputStream out = socket.getOutputStream();
        out.write(head.getBytes(StandardCharsets.US_ASCII));
        out.write(body);
    }
}
