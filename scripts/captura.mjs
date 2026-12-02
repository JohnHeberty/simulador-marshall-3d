// Captura as imagens do tutorial (docs/tutorial.md) operando a UI REAL do simulador.
// Uso: node scripts/captura.mjs   (requer: npm i ; gera docs/images/*.png)
//
// Saída: cada print é RECORTADO na região exata do passo e recebe anotações
// desenhadas por cima da página (SVG): máscara escurecendo o resto, moldura
// vermelha, seta e rótulo — coordenadas medidas do DOM e da projeção 3D, não chutadas.
//
// Estratégia de timing: o headless renderiza por software (~5 fps), então o HUD
// (atualizado no rAF) é muito grosso para fases curtas. Esperamos o ESTADO interno
// do engine (disponível via ?debug → window.__eng), que muda a cada subpasso,
// com polling de 10 ms. O multiplicador de velocidade do slider é 10^valor.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'docs', 'images');
const PORT = 3123;
const BASE = `http://localhost:${PORT}/?debug`;

const out = [];
const browserPath =
  process.env.CHROME_PATH ||
  path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1254', 'chrome-linux64', 'chrome');

async function waitForHttp(url, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('preview server não subiu: ' + url);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// timeouts por FASE (chave = nome interno do engine), em ms
const T_FASE = { pronto: 30000, sobe: 60000, cai: 60000, assenta: 90000, libera: 60000, vira: 240000, desce: 60000, fim: 900000 };

// espera a fase nomeada (estado interno, polling 10 ms)
async function fase(page, nome) {
  await page.waitForFunction(
    (n) => window.__eng && window.__eng.engine.fase === n,
    nome,
    { timeout: T_FASE[nome] || 60000, polling: 10 },
  );
}

// espera uma condição arbitrária sobre o engine (polling 10 ms)
async function cond(page, js, timeout = 120000) {
  await page.waitForFunction(
    (s) => { const e = window.__eng.engine; return eval(s); },
    js,
    { timeout, polling: 10 },
  );
}

// ---------- medição de caixas ----------
const norm = (b) => (b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null);
const caixa = async (page, sel) => norm(await page.locator(sel).first().boundingBox());

async function caixa3d(page, expr) {
  return page.evaluate((e) => eval(e), expr);
}

const uniao = (...bs) => {
  const v = bs.filter((b) => b && b.w > 0 && b.h > 0);
  if (!v.length) return null;
  const x0 = Math.min(...v.map((b) => b.x)), y0 = Math.min(...v.map((b) => b.y));
  const x1 = Math.max(...v.map((b) => b.x + b.w)), y1 = Math.max(...v.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

// ---------- anotação (SVG por cima da página) ----------
// itens: [{box:{x,y,w,h}, label, num, kind:'foco'|'leve', fs}]  → retorna a união das caixas+rótulos
async function anotar(page, itens) {
  return page.evaluate((itens) => {
    document.querySelectorAll('.anot-svg').forEach((e) => e.remove());
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'anot-svg');
    Object.assign(svg.style, { position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh', zIndex: '99999', pointerEvents: 'none' });
    const W = innerWidth, H = innerHeight;
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

    let defs = `<mask id="anot-mask"><rect width="${W}" height="${H}" fill="white"/>`;
    for (const it of itens) {
      const b = it.box;
      defs += `<rect x="${b.x - 11}" y="${b.y - 11}" width="${b.w + 22}" height="${b.h + 22}" rx="18" fill="black"/>`;
    }
    defs += '</mask><marker id="anot-ar" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ff2d55"/></marker>';

    let body = `<rect width="${W}" height="${H}" fill="rgba(6,8,12,0.55)" mask="url(#anot-mask)"/>`;
    const areas = [];
    for (const it of itens) {
      const b = it.box;
      const leve = it.kind === 'leve';
      body += `<rect x="${b.x - 4}" y="${b.y - 4}" width="${b.w + 8}" height="${b.h + 8}" rx="16" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="${leve ? 5 : 7}"/>`;
      body += `<rect x="${b.x - 4}" y="${b.y - 4}" width="${b.w + 8}" height="${b.h + 8}" rx="16" fill="none" stroke="#ff2d55" stroke-width="${leve ? 2.6 : 3.6}"${leve ? ' stroke-dasharray="10 7"' : ''}/>`;
      areas.push({ x: b.x - 8, y: b.y - 8, w: b.w + 16, h: b.h + 16 });

      if (it.num) {
        const cx = b.x - 14, cy = b.y - 14;
        body += `<circle cx="${cx}" cy="${cy}" r="17" fill="#ff2d55" stroke="#0b0d10" stroke-width="3"/>`;
        body += `<text x="${cx}" y="${cy + 7}" text-anchor="middle" font-family="'Segoe UI',system-ui,sans-serif" font-size="19" font-weight="700" fill="#fff">${it.num}</text>`;
        areas.push({ x: cx - 17, y: cy - 17, w: 34, h: 34 });
      }

      if (it.label) {
        const fs = it.fs || 22;
        const tw = Math.max(96, Math.round(it.label.length * fs * 0.53) + 30);
        const th = Math.round(fs * 1.9);
        let lx = Math.round(b.x + b.w / 2 - tw / 2);
        // mantém o rótulo perto da própria caixa e dentro da tela
        lx = Math.max(10, Math.min(W - tw - 10, Math.max(b.x - 40, Math.min(b.x + b.w + 40 - tw, lx))));
        const acima = b.h < 380 && b.y - 14 - th - 12 >= 8;
        const ly = acima ? b.y - 14 - th - 12 : Math.min(H - th - 10, b.y + b.h + 14 + 12);
        const cx = Math.max(14, Math.min(W - 14, lx + tw / 2));
        const ax = Math.max(b.x + 6, Math.min(b.x + b.w - 6, cx));
        const fromY = acima ? ly + th : ly;
        const toY = acima ? b.y - 11 : b.y + b.h + 11;
        body += `<line x1="${cx}" y1="${fromY}" x2="${ax}" y2="${toY}" stroke="#ff2d55" stroke-width="3.2" marker-end="url(#anot-ar)"/>`;
        body += `<rect x="${lx}" y="${ly}" width="${tw}" height="${th}" rx="10" fill="#e11d48" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"/>`;
        body += `<text x="${lx + tw / 2}" y="${ly + th / 2 + fs * 0.36}" text-anchor="middle" font-family="'Segoe UI',system-ui,sans-serif" font-size="${fs}" font-weight="700" fill="#fff">${esc(it.label)}</text>`;
        areas.push({ x: lx, y: ly, w: tw, h: th });
      }
    }
    svg.innerHTML = `<defs>${defs}</defs>${body}`;
    document.body.appendChild(svg);

    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of areas) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }, itens);
}

// tira o print recortado (ou página inteira com opts.tudo)
async function shotAnot(page, name, itens, opts = {}) {
  const bons = [];
  for (const it of itens || []) {
    if (!it || !it.box) { console.warn('  ! anotação sem caixa, ignorada:', it && it.label); continue; }
    if (it.box.w <= 0 || it.box.h <= 0) { console.warn('  ! caixa vazia, ignorada:', it.label || it.num); continue; }
    bons.push(it);
  }
  itens = bons;
  const uni = await anotar(page, itens);
  const vp = page.viewportSize();
  let clip;
  if (!opts.tudo) {
    const m = opts.margem ?? 26;
    const base = opts.area ? uniao(uni, opts.area) : uni;
    clip = {
      x: Math.max(0, Math.floor(base.x - m)),
      y: Math.max(0, Math.floor(base.y - m)),
      width: 0, height: 0,
    };
    clip.width = Math.min(vp.width - clip.x, Math.ceil(base.w + 2 * m));
    clip.height = Math.min(vp.height - clip.y, Math.ceil(base.h + 2 * m));
  }
  await page.screenshot({ path: path.join(OUT, name + '.png'), clip });
  await page.evaluate(() => document.querySelectorAll('.anot-svg').forEach((e) => e.remove()));
  out.push(name);
  console.log('ok  docs/images/' + name + '.png' + (clip ? `  [recorte ${clip.width}×${clip.height} CSS]` : '  [página inteira]'));
}

// ---------- servidor ----------
console.log('subindo preview em', BASE);
const srv = spawn(process.execPath, [path.join(root, 'preview.mjs')], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: 'ignore',
});
let failed = null;
try {
  await waitForHttp(BASE);
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch({
    executablePath: fs.existsSync(browserPath) ? browserPath : undefined,
    args: ['--enable-unsafe-swiftshader'], // WebGL por software no headless
  });
  const page = await browser.newPage({ viewport: { width: 1680, height: 950 }, deviceScaleFactor: 2 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!document.querySelector('canvas'));
  await page.waitForFunction(() => !!window.__eng, null, { timeout: 5000 });
  await sleep(1500); // deixa a cena pintar
  if (errs.length) throw new Error('pageerror na carga: ' + errs.join(' | '));

  const $ = (id) => page.locator('#' + id);
  const setRange = async (id, v) => {
    await $(id).evaluate((n, x) => {
      n.value = x;
      n.dispatchEvent(new Event('input', { bubbles: true }));
      n.dispatchEvent(new Event('change', { bubbles: true }));
    }, String(v));
  };
  const chk = async (id, force) =>
    $(id).evaluate((n, f) => { if (n.checked !== f) n.click(); }, !!force);
  // congela quase: 10^-2 × (um frame ≈ 6 mm de queda) — dá tempo de medir e fotografar
  const congela = () => setRange('vel', -2);

  // ---- 1. página inicial (CBUQ padrão): visão geral numerada ----
  console.log('01 inicio (visão geral)');
  const bMat = await caixa(page, '#material');
  const bTemp = await caixa(page, '#blocoTemp');
  await shotAnot(page, '01-inicio-cbuq', [
    { box: uniao(bMat, bTemp), num: 1, label: 'material + temperatura', fs: 20 },
    { box: await caixa(page, '#presetD'), num: 2, label: 'molde e soquete', fs: 20 },
    { box: uniao(await caixa(page, '#vel'), await caixa(page, '#bpm')), num: 3, label: 'velocidade e ritmo', fs: 20 },
    { box: uniao(await caixa(page, '#btnIniciar'), await caixa(page, '#btnReset')), num: 4, label: 'iniciar / reiniciar', fs: 20 },
    { box: await caixa(page, '#cena'), num: 5, label: 'cena 3D', fs: 20 },
    { box: await caixa(page, 'aside.dir'), num: 6, label: 'leituras e gráficos', fs: 20 },
  ], { tudo: true });

  // ---- 2. troca de material (areia): recorte na coluna de materiais ----
  console.log('02 material areia');
  await $('material').selectOption('areia');
  await fase(page, 'pronto');
  await sleep(900);
  const bDet = await caixa(page, 'aside details');
  await shotAnot(page, '02-material-areia', [
    { box: await caixa(page, '#material'), label: 'escolha o material' },
    ...(bDet ? [{ box: bDet, kind: 'leve', label: 'parâmetros constitutivos' }] : []),
  ]);
  await $('material').selectOption('cbuq');
  await fase(page, 'pronto');
  await sleep(900);

  // ---- 3 e 4: primeiro golpe em 1× com câmera lenta (padrão da UI) ----
  console.log('iniciando ensaio');
  await $('btnIniciar').click();
  await fase(page, 'cai');
  await cond(page, 'e.yMartelo - e.esp.H > 0.10'); // meio da queda, bem acima do CP
  await congela();
  await sleep(300);
  const bPeso3 = await caixa3d(page, 'window.__eng.cena.bboxTela(window.__eng.cena.parts.peso)');
  const bMold3 = await caixa3d(page, 'window.__eng.cena.bboxTela(window.__eng.cena.mold)');
  await shotAnot(page, '03-martelo-queda', [
    { box: bPeso3, label: 'peso de 4,536 kg em queda livre' },
  ], { area: uniao(bPeso3, bMold3), margem: 34 });
  await setRange('vel', 0); // volta a 1× (a câmera lenta automática cuida do resto)

  await fase(page, 'assenta');
  await cond(page, 'e.yMartelo - e.esp.H < 0.015', 90000);
  await sleep(350); // pico de força no meio do impacto visto em 0,02×
  await congela();
  await sleep(250);
  const bPe4 = await caixa3d(page, 'window.__eng.cena.bboxTela(window.__eng.cena.parts.pe)');
  const bMold4 = await caixa3d(page, 'window.__eng.cena.bboxTela(window.__eng.cena.mold)');
  await shotAnot(page, '04-impacto-lento', [
    { box: bPe4, label: 'golpe em câmera lenta (0,02×)' },
  ], { area: uniao(bPe4, bMold4), margem: 34 });

  // ---- 5: gráfico força × tempo do golpe (recorte do painel) ----
  console.log('05 gráfico do golpe');
  const bG3cv = norm(await page.locator('#g3').locator('xpath=..').boundingBox());
  await shotAnot(page, '05-forca-golpe', [
    bG3cv
      ? { box: bG3cv, label: 'força de contato no golpe atual (kN × ms)' }
      : { box: await caixa(page, '#g3'), label: 'força de contato no golpe (kN × ms)' },
  ]);

  // ---- 6: turbo 20× até a inversão do molde ----
  console.log('vel 20× até a inversão');
  await chk('slowmo', false);
  await setRange('vel', 1.3); // 10^1,3 ≈ 20×
  await fase(page, 'vira');
  await congela(); // trava o giro no meio
  await sleep(250);
  const bMold6 = await caixa3d(page, 'window.__eng.cena.bboxTela(window.__eng.cena.mold)');
  await shotAnot(page, '06-inversao-molde', [
    { box: bMold6, label: 'molde girando 180° para a 2ª face' },
  ], { area: bMold6, margem: 34 });

  // ---- 7: volta a 1× com câmera lenta para esticar o 1º impacto da face 2 ----
  console.log('vel 1× + câm. lenta para face 2');
  await setRange('vel', 0);
  await chk('slowmo', true);
  await cond(page, 'e.face === 2 && e.fase === "assenta" && e.yMartelo - e.esp.H < 0.02', 300000);
  await sleep(350);
  await congela();
  await sleep(250);
  const bCena = await caixa(page, '#cena');
  await shotAnot(page, '07-face2-compactando', [
    { box: await caixa3d(page, 'window.__eng.cena.bboxTela(window.__eng.cena.parts.peso)'), label: 'compactando a 2ª face' },
    { box: await caixa(page, '#rFace'), label: 'face 2 de 2' },
  ], { area: { x: bCena.x + bCena.w * 0.30, y: 0, w: page.viewportSize().width - (bCena.x + bCena.w * 0.30), h: page.viewportSize().height }, margem: 8 });

  // ---- 8 e 9: turbo 20× até o fim ----
  console.log('vel 20× até concluir');
  await chk('slowmo', false);
  await setRange('vel', 1.3);
  await fase(page, 'fim');
  await sleep(900);
  const bGolpe = await caixa(page, '#rGolpe');
  const bH = await caixa(page, '#rH');
  const bFase = await caixa(page, '#rFase');
  await shotAnot(page, '08-ensaio-concluido', [
    { box: bH, num: 1, label: 'altura final (alvo 63,5 mm)' },
    { box: bGolpe, num: 2, label: '150 golpes = 75 × 2 faces' },
    { box: bFase, num: 3, label: 'fase final' },
  ], { tudo: true });

  const cvs = [];
  for (let i = 0; i < 4; i++) cvs.push(norm(await page.locator('aside.dir .cv').nth(i).boundingBox()));
  if (cvs.every(Boolean)) {
    await shotAnot(page, '09-curvas-finais', [
      ...cvs.map((b, i) => ({ box: b, num: i + 1 })),
      { box: uniao(...cvs), kind: 'leve' },
    ]);
  }

  if (errs.length) throw new Error('pageerror durante o ensaio: ' + errs.join(' | '));
  await browser.close();
} catch (e) {
  failed = e;
} finally {
  srv.kill();
}
if (failed) {
  console.error('ERRO:', failed.message || failed);
  process.exit(1);
}
console.log('concluído — ' + out.length + ' imagens: ' + out.join(', '));
