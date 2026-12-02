export type TemplateRuntime = 'python' | 'nodejs';

export interface TemplateFile {
  path: string;
  content: string;
}

const RUN_STEP_PY = `      - name: Jalanin bot
        run: |
          timeout 345m python main.py && code=0 || code=$?
          # 124 = kena batas waktu (normal, dinyalakan lagi oleh langkah di bawah)
          if [ "$code" -ne 0 ] && [ "$code" -ne 124 ]; then exit "$code"; fi
        env:
          TOKEN: \${{ secrets.TOKEN }}
`;

const RUN_STEP_NODE = `      - name: Jalanin bot
        run: |
          timeout 345m node index.js && code=0 || code=$?
          # 124 = kena batas waktu (normal, dinyalakan lagi oleh langkah di bawah)
          if [ "$code" -ne 0 ] && [ "$code" -ne 124 ]; then exit "$code"; fi
        env:
          TOKEN: \${{ secrets.TOKEN }}
`;

const RESTART_STEP = `
      - name: Nyalakan ulang otomatis
        if: always() && !cancelled()
        env:
          GH_TOKEN: \${{ github.token }}
        run: |
          ran=$(( $(date +%s) - START ))
          if [ "$ran" -lt 120 ]; then
            echo "Bot mati kurang dari 2 menit. Tidak dinyalakan ulang, cek log dulu."
            exit 0
          fi
          sleep 10
          gh workflow run vps.yml --ref "\${{ github.ref_name }}"
`;

const WORKFLOW_HEAD = `name: vps

on:
  workflow_dispatch:
  schedule:
    - cron: "0 */6 * * *"

concurrency:
  group: vps
  cancel-in-progress: false

permissions:
  contents: read
  actions: write

jobs:
  run:
    runs-on: ubuntu-latest
    timeout-minutes: 350
    steps:
      - uses: actions/checkout@v4

      - name: Catat waktu mulai
        run: echo "START=$(date +%s)" >> "$GITHUB_ENV"

`;

const PYTHON_FILES: TemplateFile[] = [
  {
    path: '.github/workflows/vps.yml',
    content:
      WORKFLOW_HEAD +
      `      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
          cache: pip

      - run: pip install -r requirements.txt

` +
      RUN_STEP_PY +
      RESTART_STEP,
  },
  {
    path: 'main.py',
    content: `# Ganti isi file ini dengan bot kamu.
# Contoh: bot Discord paling kecil. Token dibaca dari secret TOKEN.
import os
import discord

intents = discord.Intents.default()
client = discord.Client(intents=intents)


@client.event
async def on_ready():
    print(f"Login sebagai {client.user}", flush=True)


client.run(os.environ["TOKEN"])
`,
  },
  { path: 'requirements.txt', content: 'discord.py>=2.4\n' },
  { path: '.gitignore', content: '__pycache__/\n*.pyc\n.venv/\n.env\n' },
];

const NODE_FILES: TemplateFile[] = [
  {
    path: '.github/workflows/vps.yml',
    content:
      WORKFLOW_HEAD +
      `      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm

      - run: npm install

` +
      RUN_STEP_NODE +
      RESTART_STEP,
  },
  {
    path: 'index.js',
    content: `// Ganti isi file ini dengan bot kamu.
// Contoh: bot Discord paling kecil. Token dibaca dari secret TOKEN.
const { Client, GatewayIntentBits } = require("discord.js");

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once("ready", () => {
  console.log(\`Login sebagai \${client.user.tag}\`);
});

client.login(process.env.TOKEN);
`,
  },
  {
    path: 'package.json',
    content: `{
  "name": "bot",
  "version": "1.0.0",
  "main": "index.js",
  "scripts": {
    "start": "node index.js"
  },
  "dependencies": {
    "discord.js": "^14.16.0"
  }
}
`,
  },
  { path: '.gitignore', content: 'node_modules/\n.env\n' },
];

export function templateFiles(runtime: TemplateRuntime): TemplateFile[] {
  return runtime === 'python' ? PYTHON_FILES : NODE_FILES;
}
