// Bungkus hasil build jadi folder siap upload: dist/
// Pakai: npm run pack   (build dulu di laptop / GitHub Actions, upload isi dist/ ke host)
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const standaloneRoot = path.join(root, '.next', 'standalone');

// Cari server.js paling dangkal (di luar node_modules). Normalnya langsung di standalone/,
// tapi kalau Next menebak root tracing lebih tinggi, ia ada di standalone/<subfolder>/.
function findServer(dir, depth = 0) {
  if (depth > 4 || !fs.existsSync(dir)) return null;
  if (fs.existsSync(path.join(dir, 'server.js')) && fs.existsSync(path.join(dir, '.next'))) return dir;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name === 'node_modules') continue;
    const hit = findServer(path.join(dir, e.name), depth + 1);
    if (hit) return hit;
  }
  return null;
}

const standalone = findServer(standaloneRoot);
if (!standalone) {
  console.error('Build ada tapi server.js standalone tidak ketemu di .next/standalone.');
  console.error('Isi .next (2 level):');
  for (const base of [path.join(root, '.next'), standaloneRoot]) {
    if (!fs.existsSync(base)) { console.error('  (tidak ada) ' + base); continue; }
    for (const e of fs.readdirSync(base)) console.error('  ' + path.relative(root, path.join(base, e)));
  }
  process.exit(1);
}
if (standalone !== standaloneRoot) console.log('Catatan: server.js ada di ' + path.relative(root, standalone));
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(standalone, dist, { recursive: true });
fs.cpSync(path.join(root, '.next', 'static'), path.join(dist, '.next', 'static'), { recursive: true });
if (fs.existsSync(path.join(root, 'public'))) fs.cpSync(path.join(root, 'public'), path.join(dist, 'public'), { recursive: true });
fs.copyFileSync(path.join(root, 'scripts', 'start.js'), path.join(dist, 'start.js'));
fs.copyFileSync(path.join(root, '.env.example'), path.join(dist, '.env.example'));
fs.mkdirSync(path.join(dist, 'data'), { recursive: true });
fs.rmSync(path.join(dist, 'data', 'panel-db.json'), { force: true });
fs.rmSync(path.join(dist, '.env'), { force: true });
console.log('Siap: dist/  -> upload isinya, isi .env, start command: node start.js');
