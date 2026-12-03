package com.ghtermux.app;

import android.content.Context;
import android.system.Os;

import com.ghtermux.shared.logger.Logger;
import com.ghtermux.shared.termux.TermuxConstants;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Memasang Ghpanel ke dalam home Termux:
 * - perintah {@code ghpanel} ke $PREFIX/bin
 * - hook autostart di ~/.bashrc
 * - file panel (asset ghpanel-dist.zip) ke ~/ghpanel, tanpa menimpa .env dan data/
 */
final class GhpanelInstaller {

    private static final String LOG_TAG = "GhpanelInstaller";
    private static final String ASSET_DIR = "ghpanel";
    private static final String BASHRC_BEGIN = "# >>> ghpanel >>>";

    private static final String HOME = TermuxConstants.TERMUX_HOME_DIR_PATH;
    private static final String PREFIX = TermuxConstants.TERMUX_PREFIX_DIR_PATH;
    private static final String BIN = TermuxConstants.TERMUX_BIN_PREFIX_DIR_PATH;
    private static final String PANEL_DIR = HOME + "/ghpanel";

    private static volatile boolean sExtracting = false;

    private GhpanelInstaller() {}

    /** Dipanggil sebelum sesi terminal pertama dibuat. Cepat (file kecil saja), aman dipanggil berulang. */
    static void install(final Context context) {
        try {
            installCommand(context);
            installBashrcHook(context);
            installTheme();
        } catch (Exception e) {
            Logger.logStackTraceWithMessage(LOG_TAG, "Gagal memasang perintah ghpanel", e);
        }
        extractPanelAsync(context);
    }

    private static void installCommand(Context context) throws IOException {
        String script = readAssetText(context, ASSET_DIR + "/ghpanel.sh")
            .replace("@PREFIX@", PREFIX).replace("@HOME@", HOME);
        File target = new File(BIN, "ghpanel");
        File parent = target.getParentFile();
        if (parent != null && !parent.isDirectory() && !parent.mkdirs())
            throw new IOException("Tidak bisa membuat " + parent);
        writeText(target, script);
        try {
            //noinspection OctalInteger
            Os.chmod(target.getAbsolutePath(), 0700);
        } catch (Exception e) {
            throw new IOException("chmod gagal: " + e.getMessage(), e);
        }
    }

    private static void installBashrcHook(Context context) throws IOException {
        File bashrc = new File(HOME, ".bashrc");
        String current = bashrc.isFile() ? readFileText(bashrc) : "";
        if (current.contains(BASHRC_BEGIN)) return;
        String snippet = readAssetText(context, ASSET_DIR + "/bashrc-snippet.sh").replace("@PREFIX@", PREFIX);
        StringBuilder sb = new StringBuilder(current);
        if (sb.length() > 0 && sb.charAt(sb.length() - 1) != '\n') sb.append('\n');
        sb.append('\n').append(snippet);
        if (sb.charAt(sb.length() - 1) != '\n') sb.append('\n');
        writeText(bashrc, sb.toString());
    }

    /**
     * Tema terminal mirip console Ghpanel (gelap, aksen hijau). Hanya ditulis kalau file belum ada,
     * jadi pengaturan user sendiri tidak ditimpa.
     */
    private static void installTheme() throws IOException {
        File dir = new File(HOME, ".termux");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Tidak bisa membuat " + dir);

        File colors = new File(dir, "colors.properties");
        if (!colors.exists()) {
            writeText(colors,
                "# Tema Ghpanel (dark)\n"
                + "background=#0a0a0a\n"
                + "foreground=#e8e8e8\n"
                + "cursor=#8fd39a\n"
                + "color0=#141414\n"
                + "color1=#ff4d4d\n"
                + "color2=#8fd39a\n"
                + "color3=#ffde9e\n"
                + "color4=#7aa2f7\n"
                + "color5=#c0a0f0\n"
                + "color6=#6fd3d9\n"
                + "color7=#d4d4d8\n"
                + "color8=#52525b\n"
                + "color9=#ff8a8a\n"
                + "color10=#dcf4ca\n"
                + "color11=#fff0c2\n"
                + "color12=#9db8ff\n"
                + "color13=#d6bcfa\n"
                + "color14=#9aeaef\n"
                + "color15=#ffffff\n");
        }

        File props = new File(dir, "termux.properties");
        if (!props.exists()) {
            writeText(props,
                "# Tema Ghpanel\n"
                + "use-black-ui = true\n"
                + "terminal-cursor-style = bar\n"
                + "terminal-margin-horizontal = 6\n");
        }
    }

    private static void extractPanelAsync(final Context context) {
        if (sExtracting) return;
        sExtracting = true;
        new Thread(() -> {
            try {
                extractPanel(context);
            } catch (Exception e) {
                Logger.logStackTraceWithMessage(LOG_TAG, "Gagal mengekstrak panel", e);
            } finally {
                sExtracting = false;
            }
        }, "ghpanel-extract").start();
    }

    private static void extractPanel(Context context) throws IOException {
        String assetVersion;
        try {
            assetVersion = readAssetText(context, ASSET_DIR + "/version.txt").trim();
        } catch (IOException e) {
            Logger.logWarn(LOG_TAG, "version.txt tidak ada di asset, panel tidak diekstrak");
            return;
        }
        File root = new File(PANEL_DIR);
        File marker = new File(root, ".version");
        if (marker.isFile() && readFileText(marker).trim().equals(assetVersion)
            && new File(root, "server.js").isFile()) {
            return; // sudah versi ini
        }
        if (!root.isDirectory() && !root.mkdirs()) throw new IOException("Tidak bisa membuat " + root);
        marker.delete(); // tandai belum siap selama ekstrak

        final String rootCanon = root.getCanonicalPath() + File.separator;
        byte[] buffer = new byte[65536];
        try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(
            context.getAssets().open(ASSET_DIR + "/ghpanel-dist.zip")))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                String name = entry.getName();
                // Jangan timpa data user.
                if (name.equals(".env") || name.equals("data") || name.startsWith("data/")) {
                    File existing = new File(root, name);
                    if (existing.exists()) continue;
                }
                File out = new File(root, name);
                String canon = out.getCanonicalPath();
                if (!(canon + (entry.isDirectory() ? File.separator : "")).startsWith(rootCanon))
                    throw new IOException("Entri zip tidak aman: " + name);
                if (entry.isDirectory()) {
                    //noinspection ResultOfMethodCallIgnored
                    out.mkdirs();
                    continue;
                }
                File dir = out.getParentFile();
                if (dir != null && !dir.isDirectory() && !dir.mkdirs())
                    throw new IOException("Tidak bisa membuat " + dir);
                try (OutputStream os = new FileOutputStream(out)) {
                    int n;
                    while ((n = zip.read(buffer)) > 0) os.write(buffer, 0, n);
                }
            }
        }
        new File(root, "data").mkdirs();
        writeText(marker, assetVersion + "\n"); // terakhir: tanda siap
        Logger.logInfo(LOG_TAG, "Panel terpasang, versi " + assetVersion);
    }

    // ---- util kecil ----

    private static String readAssetText(Context context, String path) throws IOException {
        try (InputStream in = context.getAssets().open(path)) {
            return readAll(in);
        }
    }

    private static String readFileText(File f) throws IOException {
        try (InputStream in = new java.io.FileInputStream(f)) {
            return readAll(in);
        }
    }

    private static String readAll(InputStream in) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
        return new String(bos.toByteArray(), StandardCharsets.UTF_8);
    }

    private static void writeText(File f, String text) throws IOException {
        try (OutputStream os = new FileOutputStream(f)) {
            os.write(text.getBytes(StandardCharsets.UTF_8));
        }
    }
}
