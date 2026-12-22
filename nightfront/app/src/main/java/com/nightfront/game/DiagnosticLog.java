package com.nightfront.game;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Pattern;

/** Private, process-wide journal. Retain the end of the previous game across restarts. */
final class DiagnosticLog {
    static final int LIMIT = 256 * 1024;
    private static final int MESSAGE_LIMIT = 2048;
    private static final Pattern SENSITIVE = Pattern.compile(
            "(?:https?|file|content)://\\S+|\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b", Pattern.CASE_INSENSITIVE);
    private final File current;
    private final File previous;
    private final AtomicInteger skipped = new AtomicInteger();
    private final ThreadPoolExecutor writer = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(64), work -> {
                Thread thread = new Thread(work, "Nightfront-Log");
                thread.setDaemon(true);
                return thread;
            });
    private long second;
    private int messages;

    DiagnosticLog(File directory) {
        current = new File(directory, "nightfront.log");
        previous = new File(directory, "nightfront-prev.log");
    }

    void installCrashHandler() {
        Thread.UncaughtExceptionHandler original = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, failure) -> {
            try {
                // A crashing process may not run any more queued tasks. Avoid
                // retaining exception messages that can contain paths or data.
                StringBuilder text = new StringBuilder();
                Throwable error = failure;
                for (int n = 0; error != null && n < 4; n++, error = error.getCause()) {
                    if (n > 0) text.append(" caused by ");
                    text.append(error.getClass().getName());
                    StackTraceElement[] trace = error.getStackTrace();
                    for (int i = 0; i < Math.min(trace.length, 8); i++) text.append(" at ").append(trace[i]);
                }
                append(System.currentTimeMillis(), "java-crash", clip(text.toString()));
            } catch (Throwable ignored) {
                // An out-of-memory crash can also prevent logging.
            } finally {
                if (original != null) original.uncaughtException(thread, failure);
            }
        });
    }

    private static String clip(String text) {
        return text.length() <= MESSAGE_LIMIT ? text : text.substring(0, MESSAGE_LIMIT) + "…";
    }

    // Limit error storms to protect both the render thread and pre-crash history.
    synchronized void record(String tag, String message) {
        if (message == null || message.isEmpty()) return;
        long now = System.currentTimeMillis();
        if (now / 1000 != second) {
            second = now / 1000;
            messages = 0;
        }
        if ((("game".equals(tag) || "js-error".equals(tag)) && ++messages > 12)
                || writer.getQueue().remainingCapacity() <= 1) {
            skipped.incrementAndGet();
            return;
        }
        String text = clip(message);
        if (!submit(() -> append(now, tag, text))) skipped.incrementAndGet();
    }

    // Exports share the writer to include all events preceding the request.
    boolean submit(Runnable task) {
        try {
            writer.execute(task);
            return true;
        } catch (RejectedExecutionException busy) {
            return false;
        }
    }

    private void append(long time, String tag, String text) {
        int lost = skipped.getAndSet(0);
        try {
            String clean = text.replace("file:///android_asset/", "").replace('\r', ' ').replace('\n', ' ');
            clean = SENSITIVE.matcher(clean).replaceAll("[redacted]");
            String line = Instant.ofEpochMilli(time) + " [" + tag + "] "
                    + (lost == 0 ? "" : "(skipped=" + lost + ") ") + clean + "\n";
            byte[] bytes = line.getBytes(StandardCharsets.UTF_8);
            synchronized (current) {
                if (current.length() + bytes.length > LIMIT) {
                    Files.move(current.toPath(), previous.toPath(), StandardCopyOption.REPLACE_EXISTING);
                }
                try (FileOutputStream out = new FileOutputStream(current, true)) {
                    out.write(bytes);
                }
            }
        } catch (IOException | RuntimeException ignored) {
            // A full disk or unavailable directory must never break a match.
            skipped.addAndGet(lost + 1);
        }
    }

    void copyTo(OutputStream output) throws IOException {
        ByteArrayOutputStream snapshot = new ByteArrayOutputStream();
        synchronized (current) {
            if (previous.isFile()) Files.copy(previous.toPath(), snapshot);
            if (current.isFile()) Files.copy(current.toPath(), snapshot);
        }
        snapshot.writeTo(output);
        int lost = skipped.get();
        if (lost > 0) output.write(("Events skipped: " + lost + "\n").getBytes(StandardCharsets.UTF_8));
    }
}
