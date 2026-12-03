#!@PREFIX@/bin/bash
# ghpanel - kontrol panel Ghpanel yang jalan lokal di dalam app ini.
# Dipasang otomatis oleh app ke @PREFIX@/bin/ghpanel

PREFIX="@PREFIX@"
HOME_DIR="@HOME@"
DIR="$HOME_DIR/ghpanel"
ENV_FILE="$DIR/.env"
PID_FILE="$DIR/panel.pid"
LOG_FILE="$DIR/panel.log"
READY_FILE="$DIR/.version"

export PATH="$PREFIX/bin:$PATH"

say() { printf '%s\n' "$*"; }
die() { printf 'GAGAL: %s\n' "$*" >&2; exit 1; }

env_get() {
  [ -f "$ENV_FILE" ] || return 0
  sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$ENV_FILE" | tail -n1 | sed -e 's/^["'\'']//' -e 's/["'\'']$//'
}

env_set() {
  local key="$1" val="$2" tmp
  touch "$ENV_FILE"; chmod 600 "$ENV_FILE"
  tmp="$(mktemp)"
  grep -v "^[[:space:]]*$key[[:space:]]*=" "$ENV_FILE" > "$tmp" || true
  printf '%s=%s\n' "$key" "$val" >> "$tmp"
  cat "$tmp" > "$ENV_FILE"; rm -f "$tmp"
}

port() { local p; p="$(env_get PORT)"; printf '%s' "${p:-3000}"; }
url()  { printf 'http://localhost:%s' "$(port)"; }

wait_installed() {
  local i=0
  while [ ! -f "$READY_FILE" ] || [ ! -f "$DIR/server.js" ]; do
    [ "$i" -ge 120 ] && die "File panel belum siap di $DIR. Buka ulang app lalu coba lagi."
    [ "$i" -eq 0 ] && say "Menunggu file panel selesai diekstrak..."
    sleep 1; i=$((i + 1))
  done
}

# Paket yang dipasang otomatis. Ganti lewat: GHPANEL_PACKAGES="git nodejs python" ghpanel tools
DEFAULT_PACKAGES="git nodejs python rust clang make golang"
TOOLS_DONE="$DIR/.tools-done"

ensure_tools() {
  local pk missing=""
  for pk in ${GHPANEL_PACKAGES:-$DEFAULT_PACKAGES}; do
    dpkg -s "$pk" >/dev/null 2>&1 || missing="$missing $pk"
  done
  if [ -n "$missing" ]; then
    say "Memasang alat:$missing"
    say "(butuh internet, rust dan golang besar, sabar)"
    export DEBIAN_FRONTEND=noninteractive
    pkg update -y >/dev/null 2>&1
    for pk in $missing; do
      pkg install -y "$pk" || say "PERINGATAN: gagal pasang $pk, lanjut. Coba lagi: pkg install $pk"
    done
  fi
  command -v node >/dev/null 2>&1 || die "node tidak ada. Jalankan: pkg install nodejs"
  : > "$TOOLS_DONE"
  say "Alat siap: $(node -v 2>/dev/null) $(python --version 2>&1 | head -n1) $(rustc --version 2>/dev/null | cut -d' ' -f1-2)"
}

ensure_node() {
  command -v node >/dev/null 2>&1 && [ -f "$TOOLS_DONE" ] && return 0
  ensure_tools
}

is_configured() {
  [ -n "$(env_get GITHUB_CLIENT_ID)" ] && [ -n "$(env_get GITHUB_CLIENT_SECRET)" ] \
    && [ "$(printf '%s' "$(env_get SESSION_SECRET)" | wc -c)" -ge 16 ]
}

is_running() {
  [ -f "$PID_FILE" ] || return 1
  local pid; pid="$(cat "$PID_FILE" 2>/dev/null)"
  [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null
}

cmd_setup() {
  wait_installed
  ensure_tools
  mkdir -p "$DIR/data"
  [ -f "$ENV_FILE" ] || { [ -f "$DIR/.env.example" ] && cp "$DIR/.env.example" "$ENV_FILE"; touch "$ENV_FILE"; chmod 600 "$ENV_FILE"; }

  env_set APP_URL "http://localhost:$(port)"
  [ -n "$(env_get PORT)" ] || env_set PORT 3000
  if [ "$(printf '%s' "$(env_get SESSION_SECRET)" | wc -c)" -lt 16 ]; then
    env_set SESSION_SECRET "$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
    say "SESSION_SECRET dibuat otomatis. Jangan diganti setelah dipakai."
  fi

  say ""
  say "Buat GitHub OAuth App (sekali saja):"
  say "  https://github.com/settings/developers  ->  New OAuth App"
  say "  Homepage URL : $(url)"
  say "  Callback URL : $(url)/api/auth/github/callback"
  say "Lalu salin Client ID dan buat Client secret."
  say ""

  if [ ! -t 0 ]; then
    die "Tidak ada terminal. Isi GITHUB_CLIENT_ID dan GITHUB_CLIENT_SECRET di $ENV_FILE"
  fi
  local v
  read -r -p "GITHUB_CLIENT_ID     [$(env_get GITHUB_CLIENT_ID)]: " v
  [ -n "$v" ] && env_set GITHUB_CLIENT_ID "$v"
  read -r -s -p "GITHUB_CLIENT_SECRET [tersimpan: $([ -n "$(env_get GITHUB_CLIENT_SECRET)" ] && echo ya || echo belum)]: " v
  echo
  [ -n "$v" ] && env_set GITHUB_CLIENT_SECRET "$v"

  is_configured || die "Client ID / Secret masih kosong. Jalankan lagi: ghpanel setup"
  : > "$DIR/.setup-done"
  say "Setup selesai."
  if [ ! -f "$AGENT_CONF" ]; then
    read -r -p "Sambungkan agent ke panel hosting sekarang? [y/N] " v
    case "$v" in y|Y) ( cmd_agent_setup ) || true ;; *) say "Nanti: ghpanel agent setup" ;; esac
  fi
}

cmd_start() {
  wait_installed
  ensure_node
  agent_autostart
  is_configured || die "Belum disetup. Jalankan: ghpanel setup"
  if is_running; then say "Ghpanel sudah jalan: $(url)"; return 0; fi

  command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock 2>/dev/null
  cd "$DIR" || die "Folder $DIR tidak ada."
  mkdir -p data
  PORT="$(port)" HOSTNAME="${GHPANEL_HOST:-127.0.0.1}" PANEL_DATA_DIR="$DIR/data" \
    nohup node start.js >> "$LOG_FILE" 2>&1 &
  echo $! > "$PID_FILE"

  local i=0
  while [ "$i" -lt 40 ]; do
    if ! is_running; then
      say "Panel mati saat start. Log terakhir:"; tail -n 15 "$LOG_FILE"; return 1
    fi
    if curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$(port)/"; then
      say "Ghpanel jalan: $(url)"; return 0
    fi
    sleep 1; i=$((i + 1))
  done
  say "Panel belum menjawab setelah 40 detik. Cek: ghpanel log"
  return 1
}

cmd_stop() {
  if is_running; then
    kill "$(cat "$PID_FILE")" 2>/dev/null
    sleep 1
    is_running && kill -9 "$(cat "$PID_FILE")" 2>/dev/null
    rm -f "$PID_FILE"
    command -v termux-wake-unlock >/dev/null 2>&1 && termux-wake-unlock 2>/dev/null
    say "Ghpanel berhenti."
  else
    rm -f "$PID_FILE"; say "Ghpanel tidak sedang jalan."
  fi
}

cmd_open() {
  # Layar utama app (WebView panel). Kalau gagal, pakai browser.
  am start -n com.termux/com.termux.app.PanelActivity >/dev/null 2>&1 && return 0
  if command -v termux-open-url >/dev/null 2>&1; then termux-open-url "$(url)"
  else am start -a android.intent.action.VIEW -d "$(url)" >/dev/null 2>&1 || say "Buka manual: $(url)"
  fi
}

cmd_autostart() {
  [ -f "$READY_FILE" ] || { wait_installed; }
  agent_autostart
  if ! is_configured; then
    [ -t 0 ] && [ ! -f "$DIR/.setup-skip" ] || return 0
    local a
    read -r -p "Ghpanel belum disetup. Setup sekarang? [Y/n] " a
    case "$a" in n|N) : > "$DIR/.setup-skip"; say "Nanti: ghpanel setup"; return 0 ;; esac
    cmd_setup && cmd_start && cmd_open
    return 0
  fi
  is_running && return 0
  cmd_start
}

# ---------------------------------------------------------------- agent (sambung ke panel hosting)
AGENT_DIR="$HOME_DIR/ghpanel-agent"
AGENT_CONF="$AGENT_DIR/agent.conf"
AGENT_PID="$AGENT_DIR/agent.pid"
AGENT_NODE_PID="$AGENT_DIR/node.pid"
AGENT_LOG="$AGENT_DIR/agent.log"
AGENT_OFF="$AGENT_DIR/.off"

conf_get() { [ -f "$AGENT_CONF" ] && sed -n "s/^$1=//p" "$AGENT_CONF" | tail -n1; }

conf_set() {
  local key="$1" val="$2" tmp
  mkdir -p "$AGENT_DIR"; touch "$AGENT_CONF"; chmod 600 "$AGENT_CONF"
  tmp="$(mktemp)"
  grep -v "^$key=" "$AGENT_CONF" > "$tmp" || true
  printf '%s=%s\n' "$key" "$val" >> "$tmp"
  cat "$tmp" > "$AGENT_CONF"; rm -f "$tmp"
}

agent_running() {
  [ -f "$AGENT_PID" ] || return 1
  local pid; pid="$(cat "$AGENT_PID" 2>/dev/null)"
  [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null
}

agent_fetch() {
  local panel tmp; panel="$(conf_get PANEL)"; tmp="$AGENT_DIR/agent.mjs.new"
  mkdir -p "$AGENT_DIR"
  if [ -n "$panel" ] && curl -fsSL --max-time 60 "$panel/agent.mjs" -o "$tmp" 2>/dev/null && grep -q "ghpanel agent" "$tmp"; then
    mv "$tmp" "$AGENT_DIR/agent.mjs"; say "agent.mjs diunduh dari $panel"
  elif [ -f "$DIR/public/agent.mjs" ]; then
    rm -f "$tmp"; cp "$DIR/public/agent.mjs" "$AGENT_DIR/agent.mjs"
    say "Panel tidak terjangkau. Pakai agent.mjs bawaan app."
  else
    rm -f "$tmp"; return 1
  fi
}

# Dijalankan di latar belakang oleh agent_start. Mulai ulang agent kalau crash.
# Keluar normal (kode 0, mis. tombol "Matikan server" di panel) = tetap mati.
agent_run() {
  cd "$AGENT_DIR" || exit 1
  export GHPANEL_URL="$(conf_get PANEL)" GHPANEL_TOKEN="$(conf_get TOKEN)"
  trap 'kill "$(cat "$AGENT_NODE_PID" 2>/dev/null)" 2>/dev/null; rm -f "$AGENT_PID" "$AGENT_NODE_PID"; exit 0' TERM INT HUP
  local fails=0 started rc
  while [ ! -f "$AGENT_OFF" ]; do
    started="$(date +%s)"
    node agent.mjs >> "$AGENT_LOG" 2>&1 &
    echo $! > "$AGENT_NODE_PID"
    wait $!
    rc=$?
    if [ "$rc" -eq 0 ]; then : > "$AGENT_OFF"; break; fi
    if [ $(( $(date +%s) - started )) -lt 30 ]; then fails=$((fails + 1)); else fails=0; fi
    if [ "$fails" -ge 5 ]; then
      echo "[ghpanel] agent gagal terus (kode $rc). Berhenti. Cek token dan alamat panel." >> "$AGENT_LOG"
      : > "$AGENT_OFF"; break
    fi
    sleep 5
  done
  rm -f "$AGENT_PID" "$AGENT_NODE_PID"
}

agent_start() {
  [ -f "$AGENT_CONF" ] && [ -n "$(conf_get TOKEN)" ] || die "Agent belum disetup. Jalankan: ghpanel agent setup"
  if agent_running; then say "Agent sudah jalan."; return 0; fi
  ensure_node
  [ -f "$AGENT_DIR/agent.mjs" ] || agent_fetch || die "agent.mjs tidak ada dan panel tidak terjangkau."
  rm -f "$AGENT_OFF"
  command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock 2>/dev/null
  nohup "$PREFIX/bin/ghpanel" agent _run >/dev/null 2>&1 &
  echo $! > "$AGENT_PID"
  sleep 2
  if agent_running; then say "Agent jalan, menyambung ke $(conf_get PANEL). Cek: ghpanel agent log"
  else say "Agent langsung mati. Log:"; tail -n 15 "$AGENT_LOG" 2>/dev/null; return 1; fi
}

agent_stop() {
  : > "$AGENT_OFF" 2>/dev/null
  if agent_running; then
    local pid; pid="$(cat "$AGENT_PID")"
    kill "$pid" 2>/dev/null
    local i=0
    while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 8 ]; do sleep 1; i=$((i + 1)); done
    kill -0 "$pid" 2>/dev/null && kill -9 "$pid" 2>/dev/null
    [ -f "$AGENT_NODE_PID" ] && kill "$(cat "$AGENT_NODE_PID")" 2>/dev/null
    rm -f "$AGENT_PID" "$AGENT_NODE_PID"
    say "Agent berhenti."
  else
    rm -f "$AGENT_PID" "$AGENT_NODE_PID"; say "Agent tidak sedang jalan."
  fi
}

# Nyalakan otomatis kalau sudah disetup dan tidak dimatikan manual.
agent_autostart() {
  [ -f "$AGENT_CONF" ] && [ ! -f "$AGENT_OFF" ] || return 0
  agent_running && return 0
  ( agent_start ) || true
}

cmd_agent_setup() {
  [ -t 0 ] || die "Butuh terminal untuk setup agent."
  wait_installed
  ensure_tools
  mkdir -p "$AGENT_DIR"
  local cur v; cur="$(conf_get PANEL)"
  say ""
  say "Sambungkan agent ke panel (mis. panel hosting)."
  read -r -p "Alamat panel [${cur:-https://alamat-panel-kamu}]: " v
  v="${v:-$cur}"; v="${v%/}"
  case "$v" in http://*|https://*) ;; *) die "Alamat harus diawali https:// (atau http://localhost)." ;; esac
  conf_set PANEL "$v"
  say "Token ada di panel: server > Pengaturan > Agent Komputer Sendiri > Tampilkan token."
  read -r -s -p "Token agent [tersimpan: $([ -n "$(conf_get TOKEN)" ] && echo ya || echo belum)]: " v
  echo
  [ -n "$v" ] && conf_set TOKEN "$v"
  [ -n "$(conf_get TOKEN)" ] || die "Token kosong."
  agent_fetch || die "Gagal mendapatkan agent.mjs."
  if [ ! -f "$AGENT_DIR/agent.env" ]; then
    printf '# Rahasia untuk bot kamu, satu per baris. Contoh:\n# TOKEN=token-bot-kamu\n# GH_TOKEN=token-github   (hanya kalau repo private)\n' > "$AGENT_DIR/agent.env"
    chmod 600 "$AGENT_DIR/agent.env"
  fi
  say "Folder agent : $AGENT_DIR"
  say "Rahasia bot  : $AGENT_DIR/agent.env"
  agent_stop >/dev/null 2>&1
  agent_start
}

cmd_agent() {
  case "${1:-status}" in
    setup)   cmd_agent_setup ;;
    start)   agent_start ;;
    stop)    agent_stop ;;
    restart) agent_stop; agent_start ;;
    update)  agent_fetch || die "Gagal memperbarui agent.mjs."; agent_running && { agent_stop; agent_start; } ;;
    status)  if agent_running; then say "agent jalan (pid $(cat "$AGENT_PID")) -> $(conf_get PANEL)"; else say "agent mati"; [ -f "$AGENT_CONF" ] || say "belum disetup: ghpanel agent setup"; exit 1; fi ;;
    log)     touch "$AGENT_LOG" 2>/dev/null || { mkdir -p "$AGENT_DIR"; touch "$AGENT_LOG"; }; tail -n 50 -f "$AGENT_LOG" ;;
    env)     say "Edit rahasia bot di: $AGENT_DIR/agent.env"; say "Contoh: nano $AGENT_DIR/agent.env" ;;
    _run)    agent_run ;;
    *)       die "Perintah agent: setup | start | stop | restart | status | log | update | env" ;;
  esac
}

cmd_help() {
  cat <<H
ghpanel <perintah>
  setup      pasang alat (node, python, rust, ...) + isi GitHub Client ID/Secret
  tools      pasang ulang / tambah alat (GHPANEL_PACKAGES="git nodejs php" ghpanel tools)
  start      jalankan panel di latar belakang
  stop       hentikan panel
  restart    stop lalu start
  status     cek jalan atau tidak
  log        lihat log panel (Ctrl+C keluar)
  open       buka panel (layar utama app)
  config     tampilkan alamat dan lokasi data
  agent      agent ke panel hosting: setup|start|stop|restart|status|log|update|env
Env: GHPANEL_HOST=0.0.0.0 untuk membuka panel ke jaringan Wi-Fi (default 127.0.0.1).
H
}

case "${1:-help}" in
  setup)     cmd_setup ;;
  agent)     shift; cmd_agent "$@" ;;
  tools)     ensure_tools ;;
  start)     cmd_start ;;
  stop)      cmd_stop ;;
  restart)   cmd_stop; cmd_start ;;
  status)    if is_running; then say "jalan (pid $(cat "$PID_FILE")) - $(url)"; else say "mati"; exit 1; fi ;;
  log)       touch "$LOG_FILE"; tail -n 50 -f "$LOG_FILE" ;;
  open)      cmd_open ;;
  config)    say "Alamat : $(url)"; say "Folder : $DIR"; say "Env    : $ENV_FILE"; say "Data   : $DIR/data" ;;
  autostart) cmd_autostart ;;
  help|-h|--help) cmd_help ;;
  *)         cmd_help; exit 1 ;;
esac
