package com.nightfront.game;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

// Native LAN only. Keep the WebView offline, with no general URL bridge.
final class PolicyClient {
    static String query(String host, String vector) throws IOException {
        InetAddress ip = LanLink.parse(host);
        if (ip == null || vector.length() > 900 || !vector.matches("\\[[0-9eE.,+\\-]+\\]"))
            throw new IOException("Invalid LAN model request");
        String body = "{\"x\":" + vector + "}";
        String request = "POST /v1/policy HTTP/1.1\r\nHost: " + host +
                ":8765\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: " +
                body.length() + "\r\n\r\n" + body;
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(ip, 8765), 1200);
            socket.setSoTimeout(1500);
            socket.getOutputStream().write(request.getBytes(StandardCharsets.US_ASCII));
            InputStream in = socket.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[1024];
            long end = System.nanoTime() + 1500000000L;
            for (int n; (n = in.read(buf)) != -1;) {
                if (out.size()+n > 4096 || System.nanoTime() > end) throw new IOException("Invalid reply");
                out.write(buf,0,n);
            }
            String reply = out.toString("UTF-8");
            int start = reply.indexOf("\r\n\r\n");
            if (!reply.startsWith("HTTP/1.1 200 ") || start < 0) throw new IOException("No policy");
            return reply.substring(start+4);
        }
    }
}
