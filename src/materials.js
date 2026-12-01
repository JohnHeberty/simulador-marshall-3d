// Materiais pré-definidos. Modelo de compressão tipo Cam-clay 1D (edométrico):
//   e = e_N − λ·ln(σ')         (carregamento virgem, deformação plástica)
//   e = e_0 − κ·ln(σ')         (descarregamento/recarregamento, elástico)
// σ' em Pa. Todos os parâmetros podem ser editados na interface.
export const MATERIALS = {
  areia: {
    nome: 'Areia (SP)',
    Gs: 2.65, e0: 0.95, eRef: 0.62,
    lambda: 0.0226, kappa: 0.0030, zeta: 0.97,
    sigPc0: 1e3, mu: 2e3, wall: 0.28,
    termico: false,
    cor: [0.86, 0.74, 0.5],
  },
  silte: {
    nome: 'Silte (ML)',
    Gs: 2.68, e0: 1.25, eRef: 0.72,
    lambda: 0.043, kappa: 0.0069, zeta: 0.97,
    sigPc0: 1e3, mu: 8e3, wall: 0.3,
    termico: false,
    cor: [0.7, 0.62, 0.5],
  },
  argila: {
    nome: 'Argila (CL)',
    Gs: 2.70, e0: 1.6, eRef: 0.85,
    lambda: 0.1183, kappa: 0.0217, zeta: 0.97,
    sigPc0: 1e3, mu: 3e4, wall: 0.35,
    termico: false,
    cor: [0.66, 0.38, 0.26],
  },
  bgs: {
    nome: 'Brita graduada (BGS)',
    Gs: 2.72, e0: 0.62, eRef: 0.32,
    lambda: 0.019, kappa: 0.0025, zeta: 0.97,
    sigPc0: 1e3, mu: 3e3, wall: 0.22,
    termico: false,
    cor: [0.55, 0.55, 0.57],
  },
  cbuq: {
    nome: 'Mistura asfáltica (CBUQ)',
    // "sólido" = agregado + ligante; e = Va/(1−Va)  (Va ≈ 4 % compactado)
    Gs: 2.50, e0: 0.30, eRef: 0.042,
    lambda: 0.0306, kappa: 0.0038, zeta: 0.97,
    sigPc0: 1e3, mu: 5e4, wall: 0.2,
    termico: true, tempMistura: 150, tempMolde: 90, tauT: 900, bT: 0.03,
    cor: [0.16, 0.15, 0.15],
  },
};
