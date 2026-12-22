package com.nightfront.game;

import android.annotation.TargetApi;
import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.WebView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/** User-requested UTF-8 report. Only game data and this package's exit summaries are included. */
final class DiagnosticExport {
    private static final String SUBDIRECTORY = "Nightfront";
    private static final String FOLDER = Environment.DIRECTORY_DOWNLOADS + "/" + SUBDIRECTORY + "/";

    private DiagnosticExport() {}

    static String environment(Context context) {
        String version = "unknown";
        try {
            version = context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException ignored) {}
        PackageInfo web = WebView.getCurrentWebViewPackage();
        return "Nightfront " + version + " Android API " + Build.VERSION.SDK_INT
                + " WebView " + (web == null ? "unknown" : web.versionName)
                + " heapLimitMiB=" + Runtime.getRuntime().maxMemory() / 1048576;
    }

    static String save(Context context, DiagnosticLog log) throws IOException {
        String stamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss-SSS", Locale.ROOT));
        String name = "Nightfront-" + stamp + ".txt";
        if (Build.VERSION.SDK_INT >= 29) return saveDownload(context, name, log);

        File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), SUBDIRECTORY);
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("No download directory");
        File file = new File(dir, name);
        if (!file.createNewFile()) throw new IOException("Download already exists");
        try (OutputStream out = new FileOutputStream(file)) {
            write(context, out, log);
        } catch (IOException | RuntimeException problem) {
            file.delete();
            throw problem;
        }
        return FOLDER + name;
    }

    @TargetApi(29)
    private static String saveDownload(Context context, String name, DiagnosticLog log) throws IOException {
        ContentResolver resolver = context.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, FOLDER);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri downloads = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        Uri file = resolver.insert(downloads, values);
        if (file == null) throw new IOException("Cannot create download");
        try {
            try (OutputStream out = resolver.openOutputStream(file)) {
                if (out == null) throw new IOException("Cannot open download");
                write(context, out, log);
            }
            values.clear();
            values.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (resolver.update(file, values, null, null) != 1) throw new IOException("Cannot publish download");
        } catch (IOException | RuntimeException problem) {
            resolver.delete(file, null, null);
            throw problem;
        }
        // A provider can suffix a colliding filename. Read the public name after publication.
        try (Cursor row = resolver.query(file, new String[]{MediaStore.MediaColumns.DISPLAY_NAME}, null, null, null)) {
            if (row != null && row.moveToFirst() && !row.isNull(0)) name = row.getString(0);
        } catch (RuntimeException ignored) {
            // The report has already been published, even if this provider disallows queries.
        }
        return FOLDER + name;
    }

    private static void write(Context context, OutputStream out, DiagnosticLog log) throws IOException {
        StringBuilder header = new StringBuilder("夜幕战线 · 运行诊断\n")
                .append(environment(context)).append("\n导出时间 (UTC) ").append(Instant.now()).append('\n');
        if (Build.VERSION.SDK_INT >= 30) {
            header.append("\n最近的进程退出记录（可能包括旧版本或正常退出）\n");
            try {
                exitSummary(context, header);
            } catch (RuntimeException unavailable) {
                header.append("系统未提供退出记录\n");
            }
        } else {
            header.append("Android 11 及以上可附带进程退出记录\n");
        }
        header.append("\n游戏日志（UTC 时间，按时间顺序轮转）\n");
        out.write(header.toString().getBytes(StandardCharsets.UTF_8));
        log.copyTo(out);
    }

    @TargetApi(30)
    private static void exitSummary(Context context, StringBuilder header) {
        ActivityManager manager = context.getSystemService(ActivityManager.class);
        int count = 0;
        for (ApplicationExitInfo info : manager.getHistoricalProcessExitReasons(context.getPackageName(), 0, 8)) {
            String reason;
            switch (info.getReason()) {
                case ApplicationExitInfo.REASON_CRASH: reason = "Java 崩溃"; break;
                case ApplicationExitInfo.REASON_CRASH_NATIVE: reason = "原生崩溃"; break;
                case ApplicationExitInfo.REASON_ANR: reason = "无响应"; break;
                case ApplicationExitInfo.REASON_LOW_MEMORY: reason = "内存不足"; break;
                case ApplicationExitInfo.REASON_SIGNALED: reason = "系统信号"; break;
                case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE: reason = "资源占用过高"; break;
                case ApplicationExitInfo.REASON_USER_REQUESTED: reason = "用户请求退出"; break;
                case ApplicationExitInfo.REASON_EXIT_SELF: reason = "自行退出"; break;
                case ApplicationExitInfo.REASON_PACKAGE_UPDATED: reason = "应用更新"; break;
                default: reason = "其他";
            }
            header.append(Instant.ofEpochMilli(info.getTimestamp())).append(' ').append(reason)
                    .append(" reason=").append(info.getReason()).append(" status=").append(info.getStatus())
                    .append(" pssKiB=").append(info.getPss()).append(" rssKiB=").append(info.getRss()).append('\n');
            count++;
        }
        if (count == 0) header.append("无记录\n");
    }
}
