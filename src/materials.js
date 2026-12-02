// Materiais pré-definidos. Modelo de compressão tipo Cam-clay 1D (edométrico):
//   e = e_N − λ·ln(σ')         (carregamento virgem, deformação plástica)
//   e = e_0 − κ·ln(σ'+s0)      (descarregamento/recarregamento, elástico; s0 = sig0)
// σ' em Pa. Todos os parâmetros podem ser editados na interface.
// Parâmetros adicionais:
//   restit  coeficiente de restituição do contato (define o amortecimento de contato; ~0,3–0,6 areia/BGS,
//           ~0,25–0,4 argila/CBUQ)
//   sig0    tensão de assentamento (Pa) da lei elástica (padrão 2e4)
//   tempRef temperatura de referência FIXA do CBUQ (°C): rigidez ∝ exp(−bT·(T−tempRef)) e viscosidade
//           ∝ exp(−bMu·(T−tempRef)); mais frio que a referência → mais rígido → maior Va.
// λ calibrado (calib.mjs, passo de 1/60 s do navegador) para 75 golpes/face × 2 faces → H = 63,5 mm.
export const MATERIALS = {
  areia: {
    nome: 'Areia (SP)',
    Gs: 2.65, e0: 0.95, eRef: 0.62,
    lambda: 0.02547, kappa: 0.006386, zeta: 0.97, restit: 0.6,
    sigPc0: 1e3, mu: 2e3, wall: 0.28,
    termico: false,
    cor: [0.86, 0.74, 0.5],
  },
  silte: {
    nome: 'Silte (ML)',
    Gs: 2.68, e0: 1.25, eRef: 0.72,
    lambda: 0.05061, kappa: 0.012653, zeta: 0.97, restit: 0.5,
    sigPc0: 1e3, mu: 8e3, wall: 0.3,
    termico: false,
    cor: [0.7, 0.62, 0.5],
  },
  argila: {
    nome: 'Argila (CL)',
    Gs: 2.70, e0: 1.6, eRef: 0.85,
    lambda: 0.08508, kappa: 0.021269, zeta: 0.97, restit: 0.5,
    sigPc0: 1e3, mu: 3e4, wall: 0.35,
    termico: false,
    cor: [0.66, 0.38, 0.26],
  },
  bgs: {
    nome: 'Brita graduada (BGS)',
    // eRef 0,32 → 0,27 e e0 0,62 → 0,55: ρ final ≈ 2,14 g/cm³ (mais realista para BGS compactada)
    Gs: 2.72, e0: 0.55, eRef: 0.27,
    lambda: 0.02137, kappa: 0.005330, zeta: 0.97, restit: 0.65,
    sigPc0: 1e3, mu: 3e3, wall: 0.22,
    termico: false,
    cor: [0.55, 0.55, 0.57],
  },
  cbuq: {
    nome: 'Mistura asfáltica (CBUQ)',
    // "sólido" = agregado + ligante; e = Va/(1−Va)  (Va ≈ 4 % compactado)
    Gs: 2.50, e0: 0.30, eRef: 0.042,
    lambda: 0.03062, kappa: 0.004593, zeta: 0.993, restit: 0.6,
    sigPc0: 1e3, mu: 2e4, wall: 0.2,
    termico: true, tempMistura: 150, tempRef: 150, tempMolde: 90, tauT: 900, bT: 0.03, bMu: 0.05,
    cor: [0.16, 0.15, 0.15],
  },
};
