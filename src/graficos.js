// Mini-gráficos em canvas 2D (sem dependências)
const COR = { eixo: '#6b7785', grade: '#242c36', txt: '#a8b3c0', a: '#4cc9f0', b: '#f4a261', c: '#90e0a0' };

function prepara(id) {
  const c = document.getElementById(id);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== w * dpr || c.height !== h * dpr) { c.width = w * dpr; c.height = h * dpr; }
  const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h); ctx.font = '10px system-ui, sans-serif';
  return { ctx, w, h };
}

// passo "bonito" (1, 2, 5, 10, 20, 25, 50...) para ~n divisões
function passoNice(range, n = 4) {
  const bruto = Math.max(range, 1e-9) / n, mag = Math.pow(10, Math.floor(Math.log10(bruto)));
  const f = bruto / mag, b = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return b * mag;
}

function eixos(ctx, w, h, m, x0, x1, y0, y1, xl, yl, yr) {
  ctx.strokeStyle = COR.grade; ctx.fillStyle = COR.txt; ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = m.t + (h - m.t - m.b) * i / 4;
    ctx.beginPath(); ctx.moveTo(m.l, y); ctx.lineTo(w - m.r, y); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillText((y1 - (y1 - y0) * i / 4).toFixed(yl), m.l - 4, y + 3);
    if (yr) { ctx.textAlign = 'left'; ctx.fillText((yr[1] - (yr[1] - yr[0]) * i / 4).toFixed(yr[2]), w - m.r + 4, y + 3); }
  }
  ctx.textAlign = 'center';
  let st = passoNice(x1 - x0);
  if (xl === 0) st = Math.max(1, Math.round(st));        // ticks inteiros
  for (let v = Math.ceil(x0 / st - 1e-9) * st; v <= x1 + 1e-9; v += st) {
    const x = m.l + (v - x0) / (x1 - x0 || 1) * (w - m.l - m.r);
    ctx.fillText(xl === 0 ? String(Math.round(v)) : v.toFixed(xl), x, h - m.b + 12);
  }
}

function linha(ctx, pts, w, h, m, x0, x1, y0, y1, cor) {
  ctx.strokeStyle = cor; ctx.lineWidth = 1.8; ctx.beginPath();
  pts.forEach(([x, y], i) => {
    const px = m.l + (x - x0) / (x1 - x0 || 1) * (w - m.l - m.r);
    const py = m.t + (1 - (y - y0) / (y1 - y0 || 1)) * (h - m.t - m.b);
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  });
  ctx.stroke();
}

let ultimo = 0;
export function desenhaGraficos(e) {
  const now = performance.now();
  if (now - ultimo < 120) return; ultimo = now;

  // 1) altura e densidade × golpes
  {
    const { ctx, w, h } = prepara('g1'); const m = { l: 38, r: 42, t: 8, b: 18 };
    const H = e.historico, nmax = Math.max(10, e.totalGolpes);
    const hs = H.map(p => p.h * 1000), rs = H.map(p => p.rho / 1000);   // densidade em g/cm³
    const hmin = Math.min(...hs, e.cfg.hAlvo * 1000) - 1, hmax = Math.max(...hs) + 1;
    const rmin = Math.min(...rs) - 0.02, rmax = Math.max(...rs, rs[0] + 0.05) + 0.02;
    eixos(ctx, w, h, m, 0, nmax, hmin, hmax, 0, 0, [rmin, rmax, 2]);
    linha(ctx, H.map(p => [p.n, p.h * 1000]), w, h, m, 0, nmax, hmin, hmax, COR.a);
    linha(ctx, H.map(p => [p.n, p.rho / 1000]), w, h, m, 0, nmax, rmin, rmax, COR.b);
    // alvo
    const yt = m.t + (1 - (e.cfg.hAlvo * 1000 - hmin) / (hmax - hmin)) * (h - m.t - m.b);
    ctx.setLineDash([4, 3]); ctx.strokeStyle = '#4cc9f066'; ctx.beginPath(); ctx.moveTo(m.l, yt); ctx.lineTo(w - m.r, yt); ctx.stroke(); ctx.setLineDash([]);
  }
  // 2) índice de vazios × golpes
  {
    const { ctx, w, h } = prepara('g2'); const m = { l: 38, r: 10, t: 8, b: 18 };
    const H = e.historico, nmax = Math.max(10, e.totalGolpes);
    const es = H.map(p => p.e);
    const lo = Math.min(...es) * 0.95, hi = Math.max(...es) * 1.03;
    eixos(ctx, w, h, m, 0, nmax, lo, hi, 0, 3);
    linha(ctx, H.map(p => [p.n, p.e]), w, h, m, 0, nmax, lo, hi, COR.c);
  }
  // 3) força × tempo do último golpe
  {
    const { ctx, w, h } = prepara('g3'); const m = { l: 38, r: 10, t: 8, b: 18 };
    const u = e.ultimoGolpe;
    const reg = e.registro;
    const tt = (reg && reg.tt.length > 2) ? reg.tt : (u ? u.tt : null);
    const FF = (reg && reg.tt.length > 2) ? reg.FF : (u ? u.FF : null);
    if (tt) {
      const ts = tt.map(t => t * 1000), Fk = FF.map(f => f / 1000);
      const Fpk = Math.max(...Fk), Fm = Fpk * 1.1 || 1;
      // recorta o primeiro contato (mostra até onde a força cai a <1 % do pico depois do pico)
      let iend = Fk.length - 1; const ip = Fk.indexOf(Fpk);
      for (let i = ip; i < Fk.length; i++) if (Fk[i] < 0.01 * Fm) { iend = i; break; }
      const tx = Math.max(1, ts[iend] * 1.05);
      eixos(ctx, w, h, m, 0, tx, 0, Fm, 1, 0);
      linha(ctx, ts.slice(0, iend + 1).map((t, i) => [t, Fk[i]]), w, h, m, 0, tx, 0, Fm, '#ff6b6b');
    } else { ctx.fillStyle = COR.txt; ctx.fillText('aguardando o primeiro impacto…', m.l + 6, h / 2); }
  }
  // 4) perfil de densidade por camada
  {
    const { ctx, w, h } = prepara('g4'); const m = { l: 38, r: 10, t: 6, b: 16 };
    const p = e.esp.perfil(), N = p.length;
    const lo = Math.min(...p, e.esp.mat.Gs * 1000 / (1 + e.esp.mat.e0)) * 0.97, hi = Math.max(...p) * 1.01;
    ctx.fillStyle = COR.txt; ctx.textAlign = 'right';
    for (let i = 0; i <= 3; i++) { const x = m.l + (w - m.l - m.r) * i / 3; ctx.textAlign = 'center'; ctx.fillText((lo + (hi - lo) * i / 3).toFixed(0), x, h - 3); }
    const bh = (h - m.t - m.b) / N;
    for (let i = 0; i < N; i++) {
      const wv = (p[i] - lo) / (hi - lo) * (w - m.l - m.r);
      ctx.fillStyle = COR.a + 'cc'; ctx.fillRect(m.l, m.t + i * bh + 1, Math.max(1, wv), bh - 2);
      ctx.fillStyle = COR.txt; ctx.textAlign = 'right'; ctx.fillText(i === 0 ? 'topo' : i === N - 1 ? 'base' : '', m.l - 4, m.t + i * bh + bh / 2 + 3);
    }
  }
}
