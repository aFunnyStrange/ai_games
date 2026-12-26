package com.nightfront.game;

// Run with the bundled model service listening on loopback.
public final class PolicyClientTest {
    public static void main(String[] args) throws Exception {
        System.out.println(PolicyClient.query("127.0.0.1", "[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]"));
        try {
            PolicyClient.query("example.invalid", "[]");
            throw new AssertionError("Expected literal LAN IPv4 only");
        } catch (java.io.IOException expected) {
            if (!"Invalid LAN model request".equals(expected.getMessage())) throw expected;
        }
    }
}
