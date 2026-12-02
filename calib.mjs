// Calibra λ (mantendo κ/λ) de cada material para que 75 golpes/face × 2 faces levem a H = hAlvo (63,5 mm).
// Usa EXATAMENTE o mesmo passo de tempo do navegador (avancar(1/60)).
// Uso: node calib.mjs [material] [zeta]    (zeta opcional: sobrescreve o do material)
import { MarshallEngine } from './src/engine.js';
import { MATERIALS } from './src/materials.js';

const TGT = 0.0635;
export function finalH(mat, golpes = 75) {
  const e = new MarshallEngine({ mat, golpesFace: golpes, faces: 2, bpm: 60 });
  e.iniciar(); let g = 0;
  while (e.running && g++ < 99999) e.avancar(1 / 60);
  return e;
}
export function calibra(m0, zeta, razao) {
  const ratio = razao ?? m0.kappa / m0.lambda;
  const z = zeta ?? m0.zeta;
  let lo = 0.004, hi = 0.4;
  for (let i = 0; i < 16; i++) {
    const mid = Math.sqrt(lo * hi);
    const H = finalH({ ...m0, lambda: mid, kappa: mid * ratio, zeta: z }).esp.H;
    if (H > TGT) lo = mid; else hi = mid;
  }
  const l = Math.sqrt(lo * hi);
  const m = { ...m0, lambda: l, kappa: l * ratio, zeta: z };
  return { m, e: finalH(m) };
}

const so = process.argv[2], zArg = process.argv[3] ? +process.argv[3] : undefined;
for (const k of Object.keys(MATERIALS)) {
  if (so && so !== k) continue;
  const { m, e } = calibra(MATERIALS[k], zArg, process.argv[4] ? +process.argv[4] : undefined);
  const e50 = finalH(m, 50).esp;
  console.log(k, 'lambda', m.lambda.toFixed(5), 'kappa', m.kappa.toFixed(6), 'zeta', m.zeta,
    '| 75/face: H', (e.esp.H * 1000).toFixed(2), 'mm  Va/n', (e.esp.porosidade * 100).toFixed(2), '% rho', e.esp.rho.toFixed(0),
    '| 50/face: H', (e50.H * 1000).toFixed(2), 'Va/n', (e50.porosidade * 100).toFixed(2), '%');
}
