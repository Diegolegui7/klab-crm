import { build } from 'esbuild'; import fs from 'node:fs'; import path from 'node:path';
fs.rmSync('docs', { recursive: true, force: true }); fs.mkdirSync('docs');
for (const f of fs.readdirSync('public').filter(f => !f.startsWith('consulta'))) fs.copyFileSync(`public/${f}`, `docs/${f}`);
fs.copyFileSync('node_modules/sql.js/dist/sql-wasm.wasm', 'docs/sql-wasm.wasm'); fs.writeFileSync('docs/.nojekyll', '');
await build({ entryPoints: ['demo/main.js'], bundle: true, minify: true, format: 'iife', outfile: 'docs/demo.js', alias: { 'node:sqlite': path.resolve('demo/sqlite.js'), 'node:fs': path.resolve('demo/empty.js'), 'node:path': path.resolve('demo/empty.js'), 'node:crypto': path.resolve('demo/empty.js') }, external: ['fs', 'path', 'crypto'], define: { 'process.versions': 'undefined' } });
const h = fs.readFileSync('docs/index.html', 'utf8');
fs.writeFileSync('docs/index.html', h.replace('<title>Klab CRM</title>', '<title>Klab CRM, demo</title>\n<meta name="description" content="Mail, Instagram y WhatsApp en una sola bandeja, con cada cliente unido por su CUIT.">').replace('<script type="module"', '<script src="demo.js"></script>\n<script type="module"'));
