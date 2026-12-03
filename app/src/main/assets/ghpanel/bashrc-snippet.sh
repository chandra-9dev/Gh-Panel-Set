# >>> ghpanel >>>
# Jalankan Ghpanel otomatis saat sesi terminal dibuka. Hapus blok ini kalau tidak mau.
if [ -x "@PREFIX@/bin/ghpanel" ] && [ -z "$GHPANEL_NO_AUTOSTART" ]; then
  ghpanel autostart
fi
# <<< ghpanel <<<
