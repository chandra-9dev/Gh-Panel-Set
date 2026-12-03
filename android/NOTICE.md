# NOTICE

Ghtermux adalah fork dari [Termux](https://github.com/termux/termux-app).

- Hak cipta kode Termux tetap milik kontributor Termux. Lisensi asli dipertahankan tanpa perubahan: `LICENSE.md` (GPLv3 only), `termux-shared/LICENSE.md`, dan pengecualian Apache 2.0 untuk `terminal-emulator` / `terminal-view` (kode Terminal Emulator for Android oleh Jack Palevich).
- Perubahan Ghtermux: ganti nama app dan Java package (`com.termux.*` -> `com.ghtermux.*`), layar panel Ghpanel (`PanelActivity`), `GhpanelInstaller`, workflow build. Daftar lengkap di `GHTERMUX.md`.
- `applicationId` tetap `com.termux` supaya bootstrap dan paket resmi Termux jalan.
- "Termux" adalah nama proyek aslinya. Ghtermux bukan produk resmi Termux.
- Bootstrap diunduh saat build dari https://github.com/termux/termux-packages (lisensi masing-masing paket berlaku).
