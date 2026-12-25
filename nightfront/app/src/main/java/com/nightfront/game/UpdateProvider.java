package com.nightfront.game;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

/** Only expose the verified APK to the installer via a temporary read grant. */
public final class UpdateProvider extends ContentProvider {
    static final Uri URI = Uri.parse("content://com.nightfront.game.updates/update.apk");
    static final String MIME = "application/vnd.android.package-archive";
    static File apk(Context c) { return new File(c.getCacheDir(), "update.apk"); }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return URI.equals(uri) ? MIME : null; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!URI.equals(uri) || !"r".equals(mode)) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(apk(getContext()), ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri uri, String[] columns, String where, String[] args, String order) {
        if (!URI.equals(uri)) return null;
        if (columns == null) columns = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor cursor = new MatrixCursor(columns);
        MatrixCursor.RowBuilder row = cursor.newRow();
        for (String name : columns)
            row.add(OpenableColumns.DISPLAY_NAME.equals(name) ? "update.apk" :
                    OpenableColumns.SIZE.equals(name) ? apk(getContext()).length() : null);
        return cursor;
    }
    @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri u, ContentValues v, String w, String[] a) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri u, String w, String[] a) { throw new UnsupportedOperationException(); }
}
