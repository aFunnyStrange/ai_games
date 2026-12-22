import com.nightfront.game.LanLink;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.net.Socket;
import java.util.Arrays;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/** Standalone JVM test, no Android device or external network needed. */
public final class LanLinkTest {
    private static final String LOCAL = "127.0.0.1";
    private static final int PORT = 38261;
    private static final int HELLO = 0x4E460009;

    private static final class Events implements LanLink.Listener {
        final BlockingQueue<String[]> queue = new LinkedBlockingQueue<>();

        @Override public void onEvent(String type, String data) {
            queue.add(new String[] {type, data});
        }

        String expect(String type) throws Exception {
            String[] pair = queue.poll(12, TimeUnit.SECONDS);
            if (pair == null || !type.equals(pair[0])) {
                throw new AssertionError("Expected " + type + ", received "
                        + (pair == null ? "nothing" : pair[0]));
            }
            return pair[1];
        }

        void message(String text) throws Exception {
            if (!text.equals(expect("message"))) throw new AssertionError("Message mismatch");
        }
    }

    private static void badAddress() throws Exception {
        Events events = new Events();
        try (LanLink link = new LanLink(events)) {
            for (String ip : new String[] {null, "", "localhost", "127.1", "0.0.0.0",
                    "192.168.1.256", "8.8.8.8", "224.0.0.1", "::1"}) {
                link.join(ip);
                if (!events.expect("error").contains("IPv4")) throw new AssertionError(ip);
            }
        }
    }

    private static Socket raw(int hello) throws Exception {
        Socket raw = new Socket(LOCAL, PORT);
        raw.setSoTimeout(5000);
        new DataOutputStream(raw.getOutputStream()).writeInt(hello);
        if (new DataInputStream(raw.getInputStream()).readInt() != HELLO) {
            throw new AssertionError("Unexpected protocol version");
        }
        return raw;
    }

    private static void recovery() throws Exception {
        Events events = new Events();
        LanLink host = new LanLink(events);
        try {
            for (int i = 0; i < 8; i++) {
                host.host();
                events.expect("hosting");
                host.close();
            }
            // Replacing a room during an incomplete handshake must cancel the old reader.
            host.host();
            events.expect("hosting");
            try (Socket pending = new Socket(LOCAL, PORT)) {
                pending.setSoTimeout(5000);
                DataInputStream in = new DataInputStream(pending.getInputStream());
                if (in.readInt() != HELLO) throw new AssertionError("Room did not greet guest");
                host.host();
                events.expect("hosting");
            }
            raw(0).close(); // another app connecting must leave the room available
            raw(0x4E460006).close(); // last version has no separate scouting distance
            try (Socket peer = raw(HELLO)) {
                events.expect("connected");
                new DataOutputStream(peer.getOutputStream()).writeInt(Integer.MAX_VALUE);
                events.expect("closed");
            }
            host.host();
            events.expect("hosting");
            try (Socket peer = raw(HELLO)) {
                events.expect("connected");
                if (!peer.isConnected() || !events.expect("closed").contains("超时")) {
                    throw new AssertionError("Silent peer was not timed out");
                }
            }
        } finally {
            host.close();
        }
    }

    private static void roundTrip() throws Exception {
        Events a = new Events();
        Events b = new Events();
        LanLink host = new LanLink(a);
        LanLink guest = new LanLink(b);
        try {
            host.host();
            a.expect("hosting");
            guest.join("  " + LOCAL + "  ");
            a.expect("connected");
            b.expect("connected");
            char[] units = new char[10240];
            Arrays.fill(units, 'x');
            String[] snapshots = new String[15];
            String[] commands = new String[15];
            for (int batch = 0; batch < 3; batch++) {
                for (int i = 0; i < 15; i++) {
                    int n = batch * 15 + i;
                    snapshots[i] = "{\"tick\":" + n + ",\"units\":\"" + new String(units) + "\"}";
                    commands[i] = "{\"type\":\"集结\",\n\"id\":" + n + "}";
                    host.send(snapshots[i]);
                    guest.send(commands[i]);
                }
                for (int i = 0; i < 15; i++) {
                    b.message(snapshots[i]);
                    a.message(commands[i]);
                }
            }
            Thread.sleep(10000); // exceeds the read timeout, both sides must keep the link alive
            String finalSnapshot = new String(units).replace("x", "装甲🚀");
            host.send(finalSnapshot);
            b.message(finalSnapshot);
            guest.close();
            a.expect("closed");
            host.host();
            a.expect("hosting");
            guest.join(LOCAL);
            a.expect("connected");
            b.expect("connected");
            host.send("second round");
            b.message("second round");
            host.close();
            b.expect("closed");
            guest.join(LOCAL);
            b.expect("error");
        } finally {
            host.close();
            guest.close();
        }
    }

    public static void main(String[] args) throws Exception {
        badAddress();
        recovery();
        roundTrip();
        System.out.println("LAN address, handshake, timeout, heartbeat, transfer and restart tests passed.");
    }
}
