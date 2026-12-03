# Ghtermux

Fork Termux ([termux/termux-app](https://github.com/termux/termux-app), GPLv3) yang membawa Ghpanel di dalamnya. Buka app, panel jalan lokal di `http://localhost:3000`.

## Tampilan

- **Layar utama = panel Ghpanel** (WebView, tanpa bar browser). `PanelActivity` menyalakan panel kalau belum jalan, menunggu siap, lalu memuatnya.
- **Terminal** lewat tombol melayang `>_` (bisa digeser). Tombol Back menyembunyikan app, panel tetap jalan.
- Pertama kali (belum disetup), app langsung membuka terminal untuk bootstrap, pasang alat, dan isi Client ID/Secret. Setelah itu app membuka panel.
- Terminal bertema mirip console Ghpanel: latar `#0a0a0a`, aksen hijau `#8fd39a`, UI hitam, kursor bar. Ditulis ke `~/.termux/colors.properties` dan `termux.properties` hanya kalau belum ada, jadi pengaturanmu tidak ditimpa.
- Login GitHub dan link `localhost` tetap di dalam app. Link lain dibuka di browser.

## Cara build (GitHub Actions)

Folder ini sekarang ada di `android/` dalam repo Ghpanel Set. Satu workflow (`.github/workflows/build.yml` di root repo) build panel dan APK sekaligus.

1. Push ke `main` (atau tab **Actions** -> **build-dist** -> **Run workflow**).
2. Workflow: `npm run pack` -> panel `dist/` di-zip ke `android/app/src/main/assets/ghpanel/` -> `./gradlew assembleDebug`.
3. Halaman **Releases** (`dist-N`, Latest) berisi: `ghpanel-wispbyte.zip`, `ghpanel-wispbyte.tar.gz`, `agent.mjs`, `ghtermux-arm64-v8a.apk` (HP modern), `ghtermux-universal.apk`.
4. Pasang APK. Hapus dulu Termux resmi kalau ada (lihat catatan paket di bawah).

Link tetap: `https://github.com/<user>/<repo>/releases/latest/download/ghtermux-arm64-v8a.apk`

Panel di APK = panel di release (satu build, `dist/` yang sama).

## Pemakaian di HP

Buka app. Sesi pertama otomatis:

1. Pasang bootstrap Termux (bawaan).
2. Pasang perintah `ghpanel` dan ekstrak panel ke `~/ghpanel`.
3. Tanya setup: pasang alat otomatis (`git nodejs python rust clang make golang`, butuh internet, rust dan golang besar), lalu isi GitHub Client ID dan Secret.
4. Jalankan panel dan buka browser ke `http://localhost:3000`.

Buat GitHub OAuth App dengan:
- Homepage URL: `http://localhost:3000`
- Callback URL: `http://localhost:3000/api/auth/github/callback`

Setelah itu, tiap buka sesi terminal, panel start sendiri kalau belum jalan.

| Perintah | Fungsi |
| :-- | :-- |
| `ghpanel setup` | pasang alat, isi Client ID/Secret |
| `ghpanel tools` | pasang ulang / tambah alat, mis. `GHPANEL_PACKAGES="git nodejs php" ghpanel tools` |
| `ghpanel start` / `stop` / `restart` | atur panel |
| `ghpanel status` | cek jalan atau mati |
| `ghpanel log` | lihat log |
| `ghpanel open` | buka layar panel app |

Panel hanya mendengar di `127.0.0.1`. Untuk akses dari perangkat lain di Wi-Fi: `GHPANEL_HOST=0.0.0.0 ghpanel restart` (dan ubah `APP_URL` di `~/ghpanel/.env`).
Data panel ada di `~/ghpanel/data`, rahasia di `~/ghpanel/.env`. Update APK tidak menimpa keduanya.

## Yang diubah dari Termux asli

- Nama app jadi **Ghtermux** (`app/build.gradle`, `strings.xml`, `TermuxConstants.java`). Nama file APK `ghtermux_*.apk`.
- Java package dan namespace Gradle `com.termux.*` jadi `com.ghtermux.*` (folder source, `package`/`import`, layout XML, manifest, JNI `Java_com_ghtermux_*`). Nama kelas (`TermuxActivity`, dst) tidak diubah.
- `TermuxConstants.TERMUX_APP_CLASS_PACKAGE_NAME = "com.ghtermux"` dipakai untuk nama kelas (activity, service, BuildConfig). `TERMUX_PACKAGE_NAME` tetap `com.termux`.
- `GhpanelInstaller.java` + hook di `TermuxActivity.java`.
- `PanelActivity.java` (layar utama WebView) dan `AndroidManifest.xml` (launcher pindah ke `PanelActivity`), `res/xml/network_security_config.xml`.
- Asset `app/src/main/assets/ghpanel/` (`ghpanel.sh`, `bashrc-snippet.sh`; `ghpanel-dist.zip` dan `version.txt` dibuat CI).
- Workflow APK digabung ke `.github/workflows/build.yml` di root repo. Workflow upstream dihapus. Source panel tidak diduplikasi: pakai source di root repo.

## Catatan penting

- **`applicationId` tetap `com.termux`** (di `app/build.gradle`), sengaja beda dari Java package `com.ghtermux`. Bootstrap Termux dan semua paket `pkg install` menanam path `/data/data/com.termux`; mengganti `applicationId` mematikan `pkg install` (nodejs, git, dst). Akibatnya app ini tidak bisa dipasang berdampingan dengan Termux resmi, dan tanda tangan beda berarti harus uninstall dulu.
- APK ditandatangani key debug (`testkey_untrusted.jks`), cukup untuk pakai pribadi. Untuk rilis, buat keystore sendiri.
- Termux butuh baterai tidak dibatasi supaya panel tidak dimatikan sistem. Buka notifikasi Termux dan aktifkan **Acquire wakelock**, atau matikan optimisasi baterai untuk app ini.
- Ikon launcher belum diganti. Font JetBrains Mono (font console Ghpanel) belum dibundel; terminal pakai monospace sistem. Taruh `font.ttf` di `~/.termux/` kalau mau.
- Tombol download di panel (mis. unduh file) belum ditangani WebView. Upload file sudah.
- Aplikasi memakai `networkSecurityConfig` yang mengizinkan http hanya ke `localhost` dan `127.0.0.1`.

## Lisensi

Ghtermux adalah turunan dari Termux dan tetap di bawah lisensi aslinya: GPLv3 only (`LICENSE.md`), ditambah pengecualian di `termux-shared/LICENSE.md` dan folder `terminal-*`. Lihat `NOTICE.md`. Kalau APK disebarkan, source folder ini wajib ikut tersedia.
