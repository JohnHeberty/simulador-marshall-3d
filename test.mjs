// Uso: node test.mjs <areia|silte|argila|bgs|cbuq> [golpes/face] [chunk]   → ensaio completo de um material
//      node test.mjs suite                                                  → verificações (energia, dt, chunk, T, monotonia, NaN, 6")
import { MarshallEngine } from './src/engine.js';
import { MATERIALS } from './src/materials.js';

const f = (x, n = 2) => (x == null ? '—' : x.toFixed(n));

function roda(cfg, { chunk = 1 / 60, max = 400000, onGolpe, logN = 0 } = {}) {
  const eng = new MarshallEngine(cfg);
  const log = [];
  eng.onGolpe = e => { log.push({ n: e.golpe, H: e.esp.H, u: e.ultimoGolpe }); if (onGolpe) onGolpe(e); };
  eng.iniciar();
  let g = 0, steps = 0;
  while (eng.running && g++ < max) steps += eng.avancar(chunk);
  return { eng, log, steps };
}
const Va = e => e.esp.porosidade * 100;

if (process.argv[2] !== 'suite') {
  const k = process.argv[2] || 'cbuq';
  const gf = +(process.argv[3] || 75), chunk = +(process.argv[4] || 1 / 60);
  const t0 = Date.now();
  const { eng, log, steps } = roda({ mat: MATERIALS[k], golpesFace: gf, faces: 2 }, { chunk });
  console.log('massa kg', eng.esp.massa.toFixed(3));
  for (const r of log) {
    const u = r.u;
    if (r.n <= 3 || r.n % 15 === 0 || r.n === eng.totalGolpes)
      console.log('golpe', r.n, 'H', f(r.H * 1000), 'dh', f(u.dh * 1000, 3), 'Fpico kN', f(u.pico / 1e3, 1), 'vImp', f(u.vImp),
        'W', f(u.energia, 1), 'Diss', f(u.energiaDissipada, 1), 'e_rest', f(u.restituicao, 2), 'dur ms', f(u.tt[u.tt.length - 1] * 1e3, 1),
        'resid J', f(u.residuoEnergia, 3), 'T', eng.temperatura?.toFixed(0));
  }
  console.log('fim', eng.fase, 't sim', eng.t.toFixed(0), 'passos', steps, 'cpu ms', Date.now() - t0);
  console.log(`H final ${f(eng.esp.H * 1000, 2)} mm  rho ${f(eng.esp.rho, 0)}  Va/n ${f(Va(eng), 2)} %  e ${f(eng.esp.e, 3)}  E.esp ${f(eng.energiaEspecifica / 1e6, 3)} MJ/m3`);
  console.log('perfil', eng.esp.perfil().map(x => x.toFixed(0)).join(' '));
  process.exit(0);
}

// ------------------------------ suite ------------------------------
let falhas = 0;
const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FALHA'), msg); if (!c) falhas++; };

console.log('== 1. todos os materiais (75 golpes/face x2), chunk 1/60 ==');
const resumo = {};
for (const k of Object.keys(MATERIALS)) {
  const t0 = Date.now();
  const { eng, log } = roda({ mat: MATERIALS[k], golpesFace: 75, faces: 2 });
  const picos = log.map(r => r.u.pico), W = log.map(r => r.u.energia);
  const mgh = eng.cfg.mMartelo * 9.80665 * eng.cfg.queda;
  const maxResid = Math.max(...log.map(r => Math.abs(r.u.residuoEnergia)));
  let mono = true, maxUp = 0; let hPrev = log[0].H;
  for (const r of log) { if (r.H > hPrev + 1e-9) { mono = false; maxUp = Math.max(maxUp, r.H - hPrev); } hPrev = r.H; }
  const rest = log.slice(10).map(r => r.u.restituicao);
  const restM = rest.reduce((a, b) => a + b, 0) / rest.length;
  const Wmax = Math.max(...W), Wmin = Math.min(...log.slice(5).map(r => r.u.energia));
  const ult = log[log.length - 1].u;
  const fim = ult.FF[ult.FF.length - 1];
  resumo[k] = `${k.padEnd(6)} H ${f(eng.esp.H * 1000, 2)} mm  rho ${f(eng.esp.rho, 0)}  Va/n ${f(Va(eng), 2)}%  Fpico max ${f(Math.max(...picos) / 1e3, 1)} kN  W/golpe ${f(Wmin, 1)}..${f(Wmax, 1)} J (mgh ${f(mgh, 1)})  e_rest ${f(restM, 2)}  resid max ${f(maxResid, 3)} J  cpu ${Date.now() - t0} ms`;
  console.log(resumo[k]);
  ok(Math.abs(eng.esp.H * 1000 - 63.5) <= 0.3, `${k}: H final dentro de 63,5 ± 0,3 mm`);
  ok(Wmax < 1.3 * mgh + 5, `${k}: trabalho por golpe <= ~mgh (sem ganho de energia)`);
  ok(maxResid < 0.02 * mgh, `${k}: resíduo do balanço de energia < 2 % de mgh`);
  ok(mono, `${k}: H monotônico não crescente (maior subida ${(maxUp * 1e6).toFixed(2)} µm)`);
  ok(log.every(r => r.u.dh > -1e-8), `${k}: dh permanente >= 0 em todos os golpes`);
  ok(Math.abs(fim) < 0.05 * ult.pico + 60, `${k}: registro de força termina perto de zero (${f(fim, 0)} N de ${f(ult.pico, 0)})`);
  ok(Number.isFinite(eng.esp.H) && eng.esp.e > 0 && eng.esp.rho < eng.esp.mat.Gs * 1000, `${k}: e>0 e rho < Gs·rho_w`);
}

console.log('\n== 2. convergência em dt (10 golpes, CBUQ e areia) ==');
for (const k of ['cbuq', 'areia']) {
  const H = {};
  for (const [nome, ajuste] of [['regra', {}], ['dt<=1e-6', { dtMaxDin: 1e-6 }], ['regra x0.5', { dtEscala: 0.5 }]]) {
    const e = new MarshallEngine({ mat: MATERIALS[k], golpesFace: 10, faces: 1 });
    Object.assign(e, ajuste); e.iniciar();
    let g = 0; while (e.running && g++ < 1e5) e.avancar(1 / 60, 3e6);
    H[nome] = e.esp.H * 1000;
  }
  const d = Math.abs(H['regra'] - H['dt<=1e-6']), comp = (MATERIALS[k].e0 > 0) ? (H['regra'] - 0) : 0;
  const compacao = (new MarshallEngine({ mat: MATERIALS[k] }).esp.H * 1000) - H['dt<=1e-6'];
  console.log(k, Object.entries(H).map(([a, b]) => `${a}: ${f(b, 4)}`).join('  '), `| diferença na compactação: ${f(100 * d / compacao, 2)} %`);
  ok(d / compacao < 0.01, `${k}: compactação (10 golpes) com dt da regra == dt<=1e-6 dentro de 1 %`);
}

console.log('\n== 3. independência do tamanho do bloco avancar() ==');
for (const k of ['cbuq', 'areia']) {
  const Hs = [0.016, 0.05, 0.5].map(c => { const { eng } = roda({ mat: MATERIALS[k], golpesFace: 12, faces: 2 }, { chunk: c }); return eng.esp.H * 1000; });
  const d = Math.max(...Hs) - Math.min(...Hs);
  console.log(k, 'H final (mm) p/ chunks 0.016, 0.05, 0.5:', Hs.map(x => f(x, 5)).join('  '), ' Δ', f(d, 6), 'mm');
  ok(d < 0.01, `${k}: H final idêntico (<0,01 mm) para chunks 0.016/0.05/0.5`);
}

console.log('\n== 4. temperatura (CBUQ, 50 golpes/face): Va deve AUMENTAR quando T0 diminui ==');
const vas = [];
for (const T0 of [170, 150, 120]) {
  const { eng } = roda({ mat: MATERIALS.cbuq, golpesFace: 75, faces: 2, temp: T0 });
  vas.push(Va(eng)); console.log('T0', T0, 'Va', f(Va(eng), 2), '%  H', f(eng.esp.H * 1000, 2));
}
ok(vas[0] < vas[1] && vas[1] < vas[2], 'Va(170) < Va(150) < Va(120)');

console.log('\n== 5. CBUQ 50 golpes/face (Va esperado 5–6,5 %) ==');
{
  const { eng } = roda({ mat: MATERIALS.cbuq, golpesFace: 50, faces: 2 });
  console.log('Va', f(Va(eng), 2), '%  H', f(eng.esp.H * 1000, 2));
  ok(Va(eng) >= 5 && Va(eng) <= 6.5, 'Va(50 golpes/face) em 5–6,5 %');
}

console.log('\n== 6. soquete leve (0,5 kg, queda 50 mm): custo e término ==');
{
  const t0 = Date.now();
  const e = new MarshallEngine({ mat: MATERIALS.areia, mMartelo: 0.5, queda: 0.05, golpesFace: 5, faces: 1 });
  e.iniciar(); let maxPasso = 0, g = 0;
  while (e.running && g++ < 1e5) maxPasso = Math.max(maxPasso, e.avancar(1 / 60, 80000));
  console.log('fase', e.fase, 'golpes', e.golpe, 'max passos/quadro', maxPasso, 'cpu', Date.now() - t0, 'ms');
  ok(e.fase === 'fim' && maxPasso < 20000, 'soquete leve termina e não estoura passos/quadro');
}

console.log('\n== 7. entradas degeneradas (sem NaN) ==');
{
  const ruins = [
    { mat: { ...MATERIALS.areia, lambda: 0, kappa: 0 } },
    { mat: { ...MATERIALS.areia, Gs: 0 } },
    { mat: { ...MATERIALS.cbuq, e0: 0, eRef: 0, zeta: 0, mu: -5, sigPc0: 0, wall: -1 } },
    { mat: MATERIALS.silte, D: 0, hAlvo: 0, mMartelo: 0, queda: 0, golpesFace: 0, faces: 7, bpm: 0 },
    { mat: MATERIALS.silte, golpesFace: 2.6, faces: 1, bpm: 9999 },
    { mat: undefined },
  ];
  let todos = true;
  for (const c of ruins) {
    try {
      const e = new MarshallEngine(c); e.iniciar(); let g = 0;
      while (e.running && g++ < 4000) e.avancar(1 / 60, 80000);
      const vals = [e.esp.H, e.esp.rho, e.esp.e, e.t, e.yMartelo, e.yPe, e.ultimoGolpe?.pico ?? 0];
      if (!vals.every(Number.isFinite) || e.esp.e <= 0) { todos = false; console.log('  inválido', JSON.stringify(c).slice(0, 80), vals); }
    } catch (err) { todos = false; console.log('  erro', err.message); }
  }
  ok(todos, 'configurações inválidas/zeradas geram valores finitos');
}

console.log('\n== 8. molde 6" (152,4 mm, 10,21 kg, 95,25 mm, 112 golpes/face) ==');
{
  const e0 = new MarshallEngine({ mat: MATERIALS.cbuq, D: 0.1524, hAlvo: 0.09525, mMartelo: 10.21 });
  console.log('golpes/face padrão (D>0,14):', e0.cfg.golpesFace);
  const { eng } = roda({ mat: MATERIALS.cbuq, D: 0.1524, hAlvo: 0.09525, mMartelo: 10.21, golpesFace: 112, faces: 2 });
  console.log('H final', f(eng.esp.H * 1000, 2), 'mm (alvo 95,25)  Va', f(Va(eng), 2), '%');
  ok(Math.abs(Va(eng) - 4) < 0.7, '6": Va ≈ 4 %');
}
console.log('\nresumo');
Object.values(resumo).forEach(s => console.log(s));
console.log(falhas ? `\n${falhas} FALHA(S)` : '\ntodas as verificações passaram');
process.exit(falhas ? 1 : 0);
