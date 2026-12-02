# ghpanel — panel multi-user di atas GitHub Actions

Panel bergaya **cmnty**. Panel jalan di hosting Node.js (mis. Wispbyte). Tiap user **masuk dengan akun GitHub-nya**,
lalu repo dan GitHub Actions milik user itu jadi **server-nya**. Panel bukan VPS: panel hanya mengatur repo dan workflow lewat API GitHub.

## Fitur

- **Masuk dengan GitHub** (OAuth). Banyak user, tiap user hanya melihat server miliknya.
- **Daftar Server**, **Buat Server** (repo baru + workflow + contoh bot, atau hubungkan repo yang ada).
- **Console**: Start / Restart / Stop / Kill, log run (polling), uptime, riwayat run.
- **Startup Command** (Pengaturan): perintah yang dijalankan saat Start. Disimpan sebagai secret `START_CMD`, kosong = deteksi otomatis.
- **File Manager**: edit (Ctrl+S = commit), file/folder baru, upload + drag & drop, import zip + tombol Extract (satu commit), hapus massal. `.github`, `.github/workflows`, dan `vps.yml` dikunci (tidak bisa dihapus; zip tidak menimpa isi `.github/`).
- **Pengaturan**: ganti nama/repo/workflow/branch, kelola **Secrets** (mis. `TOKEN`), hapus dari panel.
- **Resource GitHub**: akun, rate limit, scope, batas Actions.
- **Kelola User** (admin): lihat user, blokir, hapus.
- Tema Light / Dark / System, tampilan HP.

## 0. Jalankan di komputer sendiri (tanpa hosting)

Butuh **Node.js 20+** (https://nodejs.org). Satu klik:

| Sistem | Cara |
| :-- | :-- |
| Windows | klik dua kali `run-local.bat` |
| macOS / Linux | `./run-local.sh` |
| Semua | `npm run local` |

Skrip otomatis: buat `.env`, isi `SESSION_SECRET`, tanya **Client ID** dan **Client Secret**, `npm install`, build, lalu jalan di **http://localhost:3000**.

OAuth App untuk lokal: Homepage `http://localhost:3000`, Callback `http://localhost:3000/api/auth/github/callback`.

Opsi: `--port 4000` ganti port, `--rebuild` build ulang setelah kode berubah, `--reinstall` pasang ulang paket, `--dev` mode dev. Data (login user) tersimpan di folder `data/`. Panel hanya bisa dibuka dari komputer itu (127.0.0.1). Pesan `next start ... standalone` saat start aman diabaikan.

## 1. Buat GitHub OAuth App (sekali, oleh pemilik panel)

GitHub > Settings > Developer settings > OAuth Apps > **New OAuth App**

| Kolom | Isi |
| :-- | :-- |
| Homepage URL | `https://alamat-panel-kamu` |
| Authorization callback URL | `https://alamat-panel-kamu/api/auth/github/callback` |

Setelah dibuat: salin **Client ID**, klik **Generate a new client secret**, salin juga.
Pakai `https://` yang sama persis dengan `APP_URL`.

## 2. Deploy ke Wispbyte (atau hosting Node.js lain)

Build dilakukan di laptop / GitHub Actions, **bukan di host** (build Next.js berat untuk RAM kecil).

```bash
npm install
npm run pack        # hasil: folder dist/
```

1. Upload **isi folder `dist/`** ke server Wispbyte.
2. Buat file `.env` di sana (contoh: `.env.example`) atau isi lewat panel environment Wispbyte:

   ```env
   GITHUB_CLIENT_ID=...
   GITHUB_CLIENT_SECRET=...
   APP_URL=https://alamat-panel-kamu
   SESSION_SECRET=teks-acak-panjang-min-16
   ```
3. Start command: `node start.js` (versi Node 20+). Panel membaca port dari env `PORT`.
4. Buka `APP_URL`, klik **Masuk dengan GitHub**. Akun pertama yang masuk jadi **admin**
   (atau isi `ADMIN_LOGINS=loginmu` supaya pasti).

Data (daftar user + server) ada di `data/panel-db.json`. Pastikan folder `data/` persisten di host, kalau tidak user harus login ulang tiap redeploy.
Docker juga bisa: `docker build -t ghpanel .` lalu `docker run -p 3000:3000 --env-file .env -v ghpanel_data:/app/data ghpanel`.

## Environment

| Variabel | Wajib | Keterangan |
| :-- | :-: | :-- |
| `GITHUB_CLIENT_ID` | ya | Dari OAuth App. |
| `GITHUB_CLIENT_SECRET` | ya | Dari OAuth App. Rahasia, hanya di server. |
| `APP_URL` | disarankan | Alamat publik panel. Kalau kosong ditebak dari header host (kurang andal di balik proxy). |
| `SESSION_SECRET` | ya | Min 16 karakter. Tanda tangan sesi + kunci enkripsi token user. |
| `ADMIN_LOGINS` | | Login GitHub admin, pisah koma. Kosong = user pertama jadi admin. |
| `ALLOWED_LOGINS` | | Batasi siapa yang boleh masuk. Kosong = semua akun GitHub. |
| `PANEL_DATA_DIR` | | Folder `panel-db.json`. Default `./data`. |
| `PORT` | | Default `3000`. |
| `NEXT_PUBLIC_PANEL_NAME` | | Nama di sidebar. Isi sebelum `npm run pack`. |
| `GITHUB_API_URL` / `GITHUB_WEB_URL` | | Hanya untuk tes dengan mock. |

## Cara pakai (user)

1. Klik **Masuk dengan GitHub**, setujui izin `repo` + `workflow`.
2. **Buat Server** (repo baru di akunmu) atau hubungkan repo yang sudah ada.
3. Buka **Pengaturan**, simpan secret `TOKEN` (token bot kamu), lalu **Start** di Console.

## Cara kerja

| Tombol | Yang terjadi di GitHub |
| :-- | :-- |
| Start | `workflow_dispatch` pada workflow server |
| Stop | Cancel run yang aktif |
| Kill | Force-cancel run yang aktif |
| Restart | Cancel run aktif lalu dispatch baru |
| Console | Baca log job run terakhir (poll tiap 5 detik saat jalan) |
| File Manager | Contents API, tiap simpan / hapus = 1 commit di branch server |
| Secrets | Dienkripsi (sealed box) lalu dikirim ke API secrets repo |

Workflow bawaan nyala ulang tiap 6 jam lewat cron, jadi bot hidup terus selama kuota ada.
Exit code 124 (kena `timeout`) dianggap normal. Bot yang crash tercatat sebagai run gagal dan status **Error**.

## Batasan (jujur)

- Satu job maksimal 6 jam. Ada jeda kecil tiap restart.
- Mode GitHub Actions: tidak ada IP tetap, tidak ada port publik, tidak ada stdin. Cocok buat bot Discord / Telegram, bukan web server. Untuk stdin pakai **mode Komputer Sendiri (agent)** di bawah.
- Log live bergantung GitHub. Kalau log job yang sedang jalan belum tersedia, console menampilkan catatan dan terisi setelah GitHub mengirim log.
- Repo **public**: log run bisa dilihat siapa saja. Jangan print token. Repo **private**: memakai kuota menit akun.
- Rate limit API 5.000 request per jam. Console aktif memakai sekitar 36 request per menit, dashboard lebih sedikit.
- Hapus folder = hapus tiap file satu per satu (maks 50 file). GitHub tidak punya folder kosong, jadi folder baru dibuat dengan file `.gitkeep`.
- Menjalankan server 24/7 lewat Actions bisa melanggar ketentuan GitHub. Pakai secukupnya.
- Scope OAuth `repo` GitHub itu lebar (akses semua repo user, bukan satu repo). Token tiap user disimpan terenkripsi (AES-256-GCM) di `panel-db.json`, tapi siapa yang punya akses server panel + `SESSION_SECRET` bisa membukanya. Jaga server dan jangan bagikan `SESSION_SECRET`.
- Ganti `SESSION_SECRET` = semua user harus login ulang dan token lama tidak terbaca.
- Akses panel dibuka ke semua akun GitHub kecuali kamu isi `ALLOWED_LOGINS`.

## Tes tanpa token asli

`mock/github-mock.mjs` meniru API GitHub plus OAuth (dua user: `han`, `ina`):

```bash
node mock/github-mock.mjs        # port 4010
GITHUB_API_URL=http://127.0.0.1:4010 GITHUB_WEB_URL=http://127.0.0.1:4010 \
  GITHUB_CLIENT_ID=cid GITHUB_CLIENT_SECRET=sec SESSION_SECRET=isi-acak-panjang-16 \
  APP_URL=http://localhost:3000 npm run dev
curl 'http://127.0.0.1:4010/__as?u=ina'   # ganti user yang "login" berikutnya
```

Catatan: panel sudah dites penuh lewat mock ini (semua route, OAuth, isolasi antar user, blokir, token dicabut, enkripsi secret dicek balik pakai libsodium).
Belum dites langsung ke `api.github.com`, jadi coba satu repo kecil dulu.

## Struktur

```text
app/
  (panel)/            dashboard, host, server/[id] (console, files, settings)
  (panel)/admin       kelola user (admin)
  api/                auth (GitHub OAuth), admin, servers, power, console, files, secrets, host
  login/
components/           panel-shell, dashboard, server-console, server-files, server-settings, ...
lib/                  github.ts (API), auth.ts, db.ts, templates.ts, console-format.ts, ...
mock/                 mock GitHub API untuk tes
```

## Log langsung di Console
Workflow template menyalin output bot ke branch `ghpanel-logs` (satu commit, ditimpa tiap 8 detik). Panel membaca file `console.log` di branch itu selama bot jalan. Setelah job selesai, panel pakai log penuh dari GitHub. Secret `TOKEN` disensor (`***`) sebelum dikirim. Repo public: isi branch itu bisa dibaca siapa saja, jangan cetak data rahasia. Template lengkap ada di `workflow-templates/` (`vps-python.yml`, `vps-nodejs.yml`) untuk server lama.

## Jalankan bot di komputer sendiri (runner self-hosted)
Panel tetap di Wispbyte. Yang pindah ke komputermu adalah **bot-nya**: job GitHub Actions jalan di runner di komputermu, tanpa batas 6 jam.
1. Panel > server > **Pengaturan > Jalankan di Komputer Sendiri**.
2. **Pasang runner baru**: pilih OS, salin perintah, jalankan di komputer (PowerShell di Windows). Biarkan `run` tetap jalan.
3. **Pakai komputer sendiri**: mengganti workflow ke `runs-on: self-hosted`. **Kembali ke GitHub** untuk balik.
4. Klik Start. Komputer mati = bot berhenti.
Windows butuh Git for Windows. Pakai repo private. Workflow manual ada di `workflow-templates/*-local.yml`.

## Mode Komputer Sendiri (agent, ada stdin)

Panel tetap di Wispbyte (login GitHub, buat server, File Manager). Bot jalan di **komputermu** lewat agent kecil
(`public/agent.mjs`, satu file, tanpa paket). Agent **sambung keluar** ke panel, jadi tidak perlu buka port atau IP publik.
Beda dengan runner self-hosted: ini tidak lewat GitHub Actions, jadi **stdin asli**, log langsung, tanpa batas 6 jam.

### Unduh agent
Workflow `build.yml` menaruh `agent.mjs` di **Release** (bersama zip panel) dan menanam alamat
`releases/latest/download/agent.mjs` ke panel lewat `NEXT_PUBLIC_AGENT_URL`. Jadi perintah unduh di Pengaturan
mengambil dari Release. Repo harus **public** supaya bisa diunduh tanpa login. Tanpa variabel ini panel memakai `https://alamat-panel/agent.mjs`.
Build manual: `NEXT_PUBLIC_AGENT_URL=https://github.com/owner/repo/releases/latest/download/agent.mjs npm run pack`.

### Pakai
1. Buat server, pilih **Jalankan di: Komputer Sendiri** (atau buka server lama > Pengaturan > **Agent Komputer Sendiri** > Pakai komputer sendiri).
2. Di komputer: pasang Node.js 18+ dan Git. Di folder kosong jalankan dua perintah dari Pengaturan (unduh agent, lalu `node agent.mjs --panel ... --token ...`). Biarkan terminal terbuka.
3. Status berubah **Online**. Buka Console, klik **Start**, ketik input di kotak bawah lalu Enter.
4. Rahasia bot (mis. `TOKEN`) taruh di file `agent.env` di folder agent (`KEY=VALUE`). Untuk repo private tambahkan `GH_TOKEN=...`.

### Cara kerja
| Hal | Penjelasan |
| :-- | :-- |
| Perintah | Panel menaruh perintah di antrean. Agent menahan request `POST /api/agent/poll` (long-poll 20 detik), jadi Start / Stop / stdin sampai hampir seketika. |
| Log | Agent kirim baris log tiap 0,25 detik ke `/api/agent/log`. Panel menyimpan 2000 baris terakhir di memori (hilang kalau panel restart). |
| Start | `git clone/pull` repo ke `./bot`, `npm install` / `pip install -r requirements.txt` (pakai `.venv`) bila perlu, lalu Startup Command (kosong = deteksi otomatis). |
| Stop / Kill | SIGTERM (10 detik, lalu SIGKILL) / SIGKILL ke seluruh proses anak. Windows: `taskkill /T /F`. |
| Token | `<idServer>.<acak>`, disimpan terenkripsi di `panel-db.json` (kunci dari `SESSION_SECRET`). Bisa dibuat ulang di Pengaturan. |

Opsi agent: `--dir ./bot`, `--env ./agent.env`, `--gh-token <t>`, `--no-sync` (pakai isi folder apa adanya, tanpa git).

### Keamanan
- Token agent = izin menjalankan perintah di komputermu (lewat Startup Command). Jangan dibagikan.
- Siapa pun yang menguasai panel (akun GitHub pemilik server, hosting, atau `SESSION_SECRET`) bisa menyuruh agent menjalankan perintah. Pakai panel di `https://` dan batasi login dengan `ALLOWED_LOGINS`.
- Jalankan agent sebagai user biasa, bukan root / Administrator.
- Agent tidak otomatis nyala ulang bot yang crash. Komputer mati atau terminal ditutup = bot berhenti.
