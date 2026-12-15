// Bundles the API server (esbuild) + UI (vite output) + prisma into .stage/backend
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '.stage', 'backend');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
execSync('node scripts/gen-routes.js', { cwd: ROOT, stdio: 'inherit' });
const serverOut = path.join(OUT, 'server.js');
require('esbuild').buildSync({
  entryPoints: [path.join(ROOT, 'src/server/index.ts')],
  outfile: serverOut,
  bundle: true, platform: 'node', target: 'node22', format: 'cjs', sourcemap: false, minify: true,
  external: ['@prisma/client', '.prisma/client'],
  alias: { 'next/server': path.join(ROOT, 'src/server/next-shim.ts'), '@': path.join(ROOT, 'src') },
  logLevel: 'info',
});
const serverSha256 = crypto.createHash('sha256').update(fs.readFileSync(serverOut)).digest('hex');
fs.writeFileSync(
  path.join(ROOT, 'electron', 'backend-integrity.json'),
  JSON.stringify({ serverSha256 }, null, 2) + '\n',
  'utf8'
);
console.log('[stage] backend integrity sha256:', serverSha256);
const copy = (s, d) => fs.existsSync(s) && fs.cpSync(s, d, { recursive: true });
copy(path.join(ROOT, 'dist-ui'), path.join(OUT, 'ui'));
copy(path.join(ROOT, 'prisma'), path.join(OUT, 'prisma'));
// runtime modules that stay external
const nm = path.join(OUT, 'node_modules');
for (const m of ['@prisma/client', '.prisma', 'prisma', '@prisma/engines']) {
  copy(path.join(ROOT, 'node_modules', m), path.join(nm, m));
}
// drop non-Windows prisma engines
const pc = path.join(nm, '.prisma', 'client');
if (fs.existsSync(pc)) for (const e of fs.readdirSync(pc)) {
  if (/\.(node|dylib|so)$/i.test(e) && !/windows/i.test(e)) fs.rmSync(path.join(pc, e), { force: true });
}
console.log('[stage] backend ready at', OUT);
