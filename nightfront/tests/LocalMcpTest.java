import com.nightfront.game.LocalMcp;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.BindException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/** Standalone JVM transport tests. Only connects to this machine. */
public final class LocalMcpTest {
    private static final String LOCAL = "127.0.0.1";
    private static final BlockingQueue<String[]> events = new LinkedBlockingQueue<>();
    private static int port;

    private static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }

    private static String expect(String type, String body) throws Exception {
        String[] event = events.poll(3, TimeUnit.SECONDS);
        check(event != null && event[0].equals(type), "Expected " + type);
        check(body == null ? event[2] == null : body.equals(event[2]), "Unexpected " + type + " body");
        return event[1];
    }

    private static void ports(LocalMcp mcp) throws Exception {
        ServerSocket[] busy = new ServerSocket[10];
        int first = -1, last = -1;
        try {
            for (int i = 0; i < busy.length; i++) {
                try {
                    busy[i] = new ServerSocket(38262 + i, 1, InetAddress.getByName(LOCAL));
                    if (first < 0) first = i;
                    last = i;
                } catch (BindException inUse) {
                    // A running PC game or adb forward may already occupy a port.
                }
            }
            check(first >= 0, "Need one free MCP port");
            mcp.open();
            check(expect("error", null).isEmpty(), "Out-of-range port");
            busy[last].close();
            mcp.open();
            check(Integer.parseInt(expect("port", null)) == 38262 + last, "Port collision");
            mcp.close();
        } finally {
            for (ServerSocket socket : busy) if (socket != null) socket.close();
        }
        mcp.open();
        port = Integer.parseInt(expect("port", null));
        check(port == 38262 + first, "Expected first available port");
    }

    private static String post(String body) {
        return "POST /mcp HTTP/1.1\r\nHost: " + LOCAL + ":" + port + "\r\n"
                + "Content-Type: application/json; charset=UTF-8\r\nContent-Length: "
                + body.getBytes(StandardCharsets.UTF_8).length + "\r\n\r\n" + body;
    }

    private static Socket send(String request) throws IOException {
        Socket socket = new Socket(LOCAL, port);
        socket.setSoTimeout(8000);
        socket.getOutputStream().write(request.getBytes(StandardCharsets.UTF_8));
        return socket;
    }

    private static void response(Socket socket, int status, String body) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = socket.getInputStream().read(buf)) >= 0) output.write(buf, 0, n);
        String[] parts = output.toString("UTF-8").split("\r\n\r\n", 2);
        check(parts[0].startsWith("HTTP/1.1 " + status + " "), "Expected " + status + ", got " + parts[0]);
        check(!parts[0].contains("Access-Control-"), "CORS enabled");
        check(parts[0].contains("Content-Type: application/json"), "Content-Type");
        check(parts[0].contains("Content-Length: " + body.getBytes(StandardCharsets.UTF_8).length), "Length");
        check(parts.length == 2 && parts[1].equals(body), "Wrong response body");
    }

    private static void reject(String request, int status) throws Exception {
        try (Socket socket = send(request)) { response(socket, status, ""); }
        check(events.isEmpty(), "Invalid request reached JS");
    }

    private static void validation() throws Exception {
        String valid = post("{}");
        reject(valid.replace("POST", "GET"), 405);
        reject(valid.replace("POST", "DELETE"), 405);
        reject(valid.replace("/mcp", "/other"), 404);
        reject(valid.replace(LOCAL, "localhost"), 403);
        reject(valid.replace(Integer.toString(port), "38261"), 403);
        reject(valid.replace("Host:", "Origin: null\r\nHost:"), 403);
        reject(valid.replace("Host:", "oRiGiN:\r\nHost:"), 403);
        reject(valid.replace("Host:", "Host: wrong\r\nHost:"), 400);
        reject(valid.replace("Host:", "Transfer-Encoding: chunked\r\nHost:"), 400);
        reject(valid.replace("Host:", "Content-Length: 2\r\nHost:"), 400);
        reject(valid.replace("application/json", "text/plain"), 415);
        reject(valid.replace("UTF-8", "utf-16"), 415);
        reject(valid.replace("Length: 2", "Length: 65537"), 413);
        reject(valid.replace("Length: 2", "Length: 99999999999"), 413);
        reject(valid.replace("Length: 2", "Length: -1"), 400);
        reject(post(""), 400);
        reject(valid.replace("Host:", "X-Test: " + new String(new char[8200]).replace('\0', 'a') + "\r\nHost:"), 431);
        try (Socket socket = send(valid.substring(0, valid.length() - 2))) {
            socket.getOutputStream().write(new byte[]{(byte) 0xc0, (byte) 0xaf});
            response(socket, 400, "");
        }
        check(events.isEmpty(), "Invalid UTF-8 reached JS");
    }

    private static void roundTrip(LocalMcp mcp) throws Exception {
        String text = "{\"unit\":\"战机 🚀\", \n\"id\":1}";
        char[] fill = new char[65528];
        Arrays.fill(fill, 'x');
        String max = "{\"x\":\"" + new String(fill) + "\"}";
        try (Socket a = send(post(text))) {
            String first = expect("request", text);
            try (Socket b = send(post(max).replace("; charset=UTF-8", ""))) {
                String second = expect("request", max);
                check(!first.equals(second), "Reused request id");
                mcp.reply(second, "");
                mcp.reply(first, text);
                response(b, 202, "");
                response(a, 200, text);
            }
        }
    }

    private static void closed(Socket socket) throws IOException {
        try {
            check(socket.getInputStream().read() == -1, "Unexpected data after close");
        } catch (SocketException reset) {
            // Windows can report an immediate reset instead of EOF.
        }
    }

    private static void restart(LocalMcp mcp) throws Exception {
        String old;
        try (Socket partial = send("POST /mcp HTTP/1.1\r\n");
             Socket pending = send(post("{}"))) {
            old = expect("request", "{}");
            mcp.close();
            closed(pending);
            closed(partial);
        }
        mcp.open();
        check(expect("port", null).equals(Integer.toString(port)), "Port leaked on close");
        try (Socket socket = send(post("{}"))) {
            String current = expect("request", "{}");
            check(!old.equals(current), "Stale reply could enter a new service");
            mcp.reply(old, "{\"stale\":true}");
            mcp.reply(current, "{}");
            response(socket, 200, "{}");
        }
        try (Socket socket = send(post("{}"))) {
            expect("request", "{}");
            response(socket, 504, "");
        }
        roundTrip(mcp);
    }

    private static void capacity(LocalMcp mcp) throws Exception {
        Socket[] waiting = new Socket[8];
        try {
            for (int i = 0; i < waiting.length; i++) {
                waiting[i] = send(post("{}"));
                expect("request", "{}");
            }
            try (Socket extra = new Socket(LOCAL, port)) {
                extra.setSoTimeout(1500);
                closed(extra);
            }
            mcp.close();
            for (Socket socket : waiting) closed(socket);
        } finally {
            for (Socket socket : waiting) if (socket != null) socket.close();
        }
    }

    public static void main(String[] args) throws Exception {
        try (LocalMcp mcp = new LocalMcp((type, data, body) -> events.add(new String[]{type, data, body}))) {
            ports(mcp);
            validation();
            roundTrip(mcp);
            restart(mcp);
            capacity(mcp);
        }
        System.out.println("Local MCP port, HTTP, concurrency, timeout and restart tests passed.");
    }
}
