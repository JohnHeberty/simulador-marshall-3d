import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
process.chdir(root);

const FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%2314181d'/%3E%3Crect x='9' y='12' width='14' height='15' rx='2' fill='none' stroke='%234cc9f0' stroke-width='2.5'/%3E%3Crect x='12' y='4' width='8' height='6' rx='1' fill='%234cc9f0'/%3E%3C/svg%3E";
const DESC = 'Simulador 3D do ensaio Marshall: compactação por impacto de corpos de prova (4", 75 golpes por face) em tempo real, no navegador.';

try {
  const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, write: false, format: 'iife', target: 'es2020', legalComments: 'none', logLevel: 'error' });
  const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\/script');
  let html = fs.readFileSync('template.html', 'utf8');
  if (!html.includes('/*BUNDLE*/')) throw new Error('placeholder /*BUNDLE*/ ausente em template.html');
  html = html.replace('/*BUNDLE*/', () => js);
  const extra = [];
  if (!/<meta[^>]+name=["']description["']/i.test(html)) extra.push(`<meta name="description" content="${DESC}">`);
  if (!/<link[^>]+rel=["'](shortcut )?icon["']/i.test(html)) extra.push(`<link rel="icon" href="${FAVICON}">`);
  if (!/<meta[^>]+name=["']theme-color["']/i.test(html)) extra.push('<meta name="theme-color" content="#14181d">');
  if (extra.length) html = html.replace('</head>', () => extra.join('\n') + '\n</head>');

  fs.rmSync('dist', { recursive: true, force: true });
  fs.mkdirSync('dist', { recursive: true });
  fs.writeFileSync('dist/index.html', html);
  console.log(`ok dist/index.html  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB (bundle ${(js.length / 1024).toFixed(0)} KB)`);
} catch (e) {
  console.error('ERRO no build:', e.message || e);
  process.exit(1);
}
