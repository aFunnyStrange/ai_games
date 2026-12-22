package com.nightfront.game;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/** Standalone Java 8 coverage of the persistent journal, with no Android runtime or attached phone. */
public final class DiagnosticLogTest {
    private static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }

    private static String read(DiagnosticLog journal) throws Exception {
        FutureTask<String> task = new FutureTask<>(() -> {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            journal.copyTo(bytes);
            return new String(bytes.toByteArray(), StandardCharsets.UTF_8);
        });
        check(journal.submit(task), "No queue space for export");
        return task.get(5, TimeUnit.SECONDS);
    }

    private static void persistence(File folder) throws Exception {
        DiagnosticLog journal = new DiagnosticLog(folder);
        journal.record("game", "满编 120/120\n192.168.30.70");
        journal.record("js-error", "file:///android_asset/game.js:81 content://private/path");
        char[] longLine = new char[3000];
        Arrays.fill(longLine, 'A');
        journal.record("game", new String(longLine) + "omit-this-end");
        String report = read(journal);
        check(report.equals(read(new DiagnosticLog(folder))), "Missing previous session");
        check(report.contains("满编 120/120") && report.contains("game.js:81"), "Missing context");
        check(report.split("\n").length == 3, "Untrusted text introduced a new log entry");
        check(!report.contains("192.168") && !report.contains("private"), "Address or path leaked");
        check(!report.contains("omit-this-end"), "Oversized entry retained");
    }

    private static void crash(File folder) throws Exception {
        DiagnosticLog journal = new DiagnosticLog(folder);
        Thread.UncaughtExceptionHandler old = Thread.getDefaultUncaughtExceptionHandler();
        AtomicReference<Throwable> delegated = new AtomicReference<>();
        Throwable error = new IllegalStateException("sensitive", new NullPointerException());
        try {
            Thread.setDefaultUncaughtExceptionHandler((thread, cause) -> delegated.set(cause));
            journal.installCrashHandler();
            Thread.getDefaultUncaughtExceptionHandler().uncaughtException(Thread.currentThread(), error);
        } finally {
            Thread.setDefaultUncaughtExceptionHandler(old);
        }
        check(delegated.get() == error, "Failure was replaced or swallowed");
        String report = read(new DiagnosticLog(folder));
        check(report.contains("[java-crash]") && report.contains("IllegalStateException")
                && report.contains("NullPointerException") && report.contains("DiagnosticLogTest.crash"),
                "Crash did not persist with its cause and source");
        check(!report.contains("sensitive"), "Throwable message leaked");
    }

    private static void rotation(File folder) throws Exception {
        DiagnosticLog journal = new DiagnosticLog(folder);
        char[] longLine = new char[2000];
        Arrays.fill(longLine, '测');
        String body = new String(longLine);
        for (int i = 0; i < 110; i++) {
            journal.record("match", i + "-" + body);
            if (i % 25 == 24) read(journal);
        }
        String report = read(journal);
        File[] files = folder.listFiles();
        check(files != null && files.length == 2, "Expected exactly two segments");
        for (File file : files) check(file.length() <= DiagnosticLog.LIMIT, "Oversized segment");
        check(!report.contains("[java-crash]"), "The oldest segment did not expire");
        check(report.contains("[match] 65-") && report.contains("[match] 109-") &&
                report.indexOf("[match] 65-") < report.indexOf("[match] 109-"), "Wrong order after rollover");
        check(!report.contains("\ufffd"), "Rotation split a UTF-8 character");
    }

    private static void pressure(File folder) throws Exception {
        DiagnosticLog journal = new DiagnosticLog(folder);
        for (int i = 0; i < 2000; i++) journal.record("js-error", "repeated WebView error " + i);
        journal.record("webview-gone", "crash=false");
        String report = read(journal);
        check(report.contains("skipped=") && report.contains("[webview-gone]"), "Error storm buried device event");
        File blocked = File.createTempFile("unwritable", ".tmp", folder);
        DiagnosticLog noStorage = new DiagnosticLog(blocked);
        noStorage.record("game", "no storage");
        check(read(noStorage).contains("Events skipped: 1"), "Lost I/O error");
    }

    public static void main(String[] args) throws Exception {
        File folder = Files.createTempDirectory("nightfront-journal").toFile();
        try {
            persistence(folder);
            crash(folder);
            rotation(folder);
            pressure(folder);
            System.out.println("Diagnostic journal persistence, crash handling, rotation and pressure passed");
        } finally {
            File[] files = folder.listFiles();
            if (files != null) for (File file : files) Files.delete(file.toPath());
            Files.delete(folder.toPath());
        }
    }
}
