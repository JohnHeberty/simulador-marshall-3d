// Corpo de prova = coluna de N camadas em série (modelo edométrico Cam-clay 1D)
// com atrito lateral tipo Janssen: σ_i = σ_topo · exp(−4·k·μ·z_i / D).
//
// Lei constitutiva por camada (c_i = λ/(1+e_i) ou κ/(1+e_i), multiplicado por f(e_i)):
//   carregamento virgem (σ_i ≥ pc_i):  dε_i = c_i · d ln σ_i
//   descarregamento / recarga elástica: dε_i = c_i · d ln(σ_i + s0)
// s0 (mat.sig0) é uma tensão física de "assentamento": limita a recuperação elástica
// κ·ln((σ+s0)/(σ'+s0)) e deixa a rigidez finita para σ → 0 (antes dependia de um piso arbitrário).
// f(e) → 0 quando e → e_min (= eMin, por padrão 0,5·eRef): a compressibilidade se anula ao
// aproximar do empacotamento máximo, o que impede e ≤ 0 e ρ > Gs·ρw.
export const RHO_W = 1000;

const pos = (x, d) => (Number.isFinite(x) && x > 0 ? x : d);
const nn = (x, d) => (Number.isFinite(x) && x >= 0 ? x : d);

// Valida/corrige o material (nunca devolve NaN, mesmo com entradas zeradas).
export function saneiaMaterial(m = {}) {
  const o = { ...(m || {}) };
  o.Gs = pos(o.Gs, 2.65);
  o.eRef = pos(o.eRef, 0.6);
  o.e0 = pos(o.e0, o.eRef * 1.5);
  if (o.e0 <= o.eRef) o.e0 = o.eRef * 1.3;
  o.kappa = pos(o.kappa, pos(o.lambda, 0.02) / 6);
  o.lambda = pos(o.lambda, o.kappa * 6);
  if (o.lambda <= o.kappa) o.lambda = o.kappa * 1.2;
  o.zeta = Number.isFinite(o.zeta) && o.zeta > 0 ? Math.min(1, o.zeta) : 0.97;
  o.mu = nn(o.mu, 0);
  o.sigPc0 = pos(o.sigPc0, 1e3);
  o.wall = nn(o.wall, 0);
  o.sig0 = pos(o.sig0, 2e4);
  o.restit = Number.isFinite(o.restit) ? Math.min(0.95, Math.max(0.02, o.restit)) : 0.3;
  o.eMin = Number.isFinite(o.eMin) && o.eMin > 0 && o.eMin < o.eRef ? o.eMin : 0.5 * o.eRef;
  o.termico = !!o.termico;
  if (o.termico) {
    o.tempMistura = Number.isFinite(o.tempMistura) ? o.tempMistura : 150;
    o.tempRef = Number.isFinite(o.tempRef) ? o.tempRef : o.tempMistura;
    o.tempMolde = Number.isFinite(o.tempMolde) ? o.tempMolde : 90;
    o.tauT = pos(o.tauT, 900);
    o.bT = nn(o.bT, 0.03);
    o.bMu = nn(o.bMu, o.bT);
  }
  return o;
}

export class Specimen {
  constructor(mat, { D = 0.1016, hAlvo = 0.0635, N = 10 } = {}) {
    this.mat = saneiaMaterial(mat);
    this.D = pos(D, 0.1016);
    this.A = Math.PI * this.D * this.D / 4;
    // pé de compactação (ASTM D6926: 98,4 mm no molde de 101,6 mm → 0,968·D)
    this.Af = Math.PI * (0.968 * this.D) ** 2 / 4;
    this.N = Math.max(3, Math.min(40, Math.round(pos(N, 10))));
    this.hAlvo = pos(hAlvo, 0.0635);
    // correção fraca de escala (calibrada p/ o molde 6": λ6/λ4 = 1,012 = (152,4/101,6)^0,03); =1 no molde 4"
    this.kD = (this.D / 0.1016) ** 0.03;
    this.s0 = this.mat.sig0;
    this.eMin = this.mat.eMin;
    const Vs = this.A * this.hAlvo / (1 + this.mat.eRef);
    this.Vs = Vs;
    this.massa = Vs * this.mat.Gs * RHO_W;       // kg de sólidos
    this.hiMin = (1 + this.eMin) * Vs / (this.N * this.A);
    this.reset();
  }

  reset() {
    const { N, A, Vs, mat } = this;
    this.hi = new Float64Array(N);
    this.pc = new Float64Array(N);          // pressão de pré-adensamento
    this.a = new Float64Array(N);
    this._w = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      this.hi[i] = (Vs / N) * (1 + mat.e0) / A;
      this.pc[i] = mat.sigPc0;
    }
    this.fT = 1;                            // fator de rigidez (temperatura)
    this.sFloor = 1;                        // Pa – tensão "livre" (pé fora de contato)
    this.sTop = this.sFloor;                // tensão normalizada no topo
    this._atten();
  }

  get H() { let s = 0; for (let i = 0; i < this.N; i++) s += this.hi[i]; return s; }
  get rho() { return this.massa / (this.A * this.H); }                 // kg/m³ aparente
  ei(i) { return (this.A * this.hi[i] * this.N / this.Vs) - 1; }
  get e() { return this.A * this.H / this.Vs - 1; }
  get porosidade() { const e = this.e; return e / (1 + e); }
  get sigmaTopo() { return this.sTop * this.fT; }

  // fator de compressibilidade: 1 para e ≥ eRef, → 0,02 (mínimo) para e → e_min
  _f(e) {
    const { eMin } = this, eRef = this.mat.eRef;
    const t = (e - eMin) / (eRef - eMin);
    if (t >= 1) return 1;
    if (t <= 0) return 0.02;
    return Math.max(0.02, t * (2 - t));
  }

  _atten() {
    const k = 4 * this.mat.wall / this.D;
    let z = 0;
    for (let i = 0; i < this.N; i++) {
      z += this.hi[i] / 2;
      this.a[i] = Math.exp(-k * z);
      z += this.hi[i] / 2;
    }
  }

  // Compliância S = Σ h_i c_i g_i (m/Pa): dH = −S·dσ_topo. Guarda w_i = c_i g_i e o limite dsMax
  // (acréscimo de σ_topo até uma camada elástica atingir pc).
  _S(loading) {
    const { N, mat, hi, a, pc, _w, A, Vs, s0 } = this;
    const sT = this.sTop;
    let S = 0, dsMax = Infinity;
    for (let i = 0; i < N; i++) {
      const ai = a[i], s = ai * sT;
      const virgem = loading && s >= pc[i] * (1 - 1e-9);
      const opE = A * hi[i] * N / Vs;                 // 1 + e_i
      const c = (virgem ? mat.lambda : mat.kappa) * this.kD / opE * this._f(opE - 1);
      const g = virgem ? 1 / sT : ai / (s + s0);
      const w = c * g; _w[i] = w; S += hi[i] * w;
      if (loading && !virgem) { const lim = pc[i] / ai - sT; if (lim < dsMax) dsMax = lim; }
    }
    this._dsMax = dsMax;
    return Math.max(S, 1e-30);
  }

  // aplica a variação ds da tensão de topo (usa _w de _S). Retorna o encurtamento efetivo (m).
  _mover(ds) {
    const { N, hi, a, pc, _w, hiMin } = this;
    let dh = 0;
    for (let i = 0; i < N; i++) {
      let nv = hi[i] - hi[i] * _w[i] * ds;
      if (nv < hiMin) nv = hiMin;
      dh += hi[i] - nv; hi[i] = nv;
    }
    this.sTop = Math.max(this.sFloor, this.sTop + ds);
    for (let i = 0; i < N; i++) { const s = a[i] * this.sTop; if (s > pc[i]) pc[i] = s; }
    return dh;
  }

  // Aplica um encurtamento dh (m) ao topo (dh>0 compressão, dh<0 alívio).
  // Retorna o dh realmente aplicado (o alívio é limitado quando σ_topo atinge o piso).
  aplicar(dh) {
    let rest = dh, aplicado = 0;
    for (let it = 0; it < 80 && Math.abs(rest) > 1e-15; it++) {
      this._atten();
      const loading = rest > 0;
      const S = this._S(loading);
      let ds = rest / S;
      const cap = 0.3 * (this.sTop + 0.1 * this.s0);
      let alivioNoPiso = false;
      if (loading) {
        if (ds > cap) ds = cap;
        if (ds > this._dsMax) ds = this._dsMax + 1e-9 * this.sTop + 1e-12;
      } else {
        if (ds < -cap) ds = -cap;
        const lim = this.sFloor - this.sTop;
        if (ds <= lim) { ds = lim; alivioNoPiso = true; }
      }
      const d = this._mover(ds);
      rest -= d; aplicado += d;
      if (alivioNoPiso || this.sTop <= this.sFloor * (1 + 1e-9) && !loading) break;
      if (Math.abs(d) < 1e-3 * Math.abs(S * ds)) break;      // batente (e ≈ e_min): sem progresso
    }
    return aplicado;
  }

  // Leva a tensão de topo (normalizada) a um valor alvo, de forma quase estática. Retorna dh (m).
  irParaTensao(alvo) {
    const tgt = Math.max(this.sFloor, alvo);
    let dh = 0;
    for (let it = 0; it < 80; it++) {
      const dif = tgt - this.sTop;
      if (Math.abs(dif) <= 1e-9 * tgt) break;
      this._atten();
      const loading = dif > 0;
      this._S(loading);
      let ds = dif;
      const cap = 0.3 * (this.sTop + 0.1 * this.s0);
      if (ds > cap) ds = cap; else if (ds < -cap) ds = -cap;
      if (loading && ds > this._dsMax) ds = this._dsMax + 1e-9 * this.sTop + 1e-12;
      dh += this._mover(ds);
    }
    return dh;
  }

  // Rigidez elástica tangente no topo (N/m) e escala de comprimento L = Σ h_i c_i (m),
  // usadas para limitar o passo de tempo (cota conservadora: usa κ mesmo em camadas virgens).
  rigidez() {
    const { N, mat, hi, a, A, Vs, s0 } = this;
    const sT = this.sTop;
    let S = 0, L = 0;
    for (let i = 0; i < N; i++) {
      const opE = A * hi[i] * N / Vs;
      const c = mat.kappa * this.kD / opE * this._f(opE - 1);
      S += hi[i] * c * a[i] / (a[i] * sT + s0);
      L += hi[i] * c;
    }
    return { k: this.Af * this.fT / Math.max(S, 1e-30), L };
  }

  // reorganização de grãos a cada golpe: parte do pré-adensamento é perdida (ratcheting cíclico)
  relaxaCiclo() {
    const z = this.mat.zeta;
    for (let i = 0; i < this.N; i++) this.pc[i] = Math.max(this.sFloor, this.pc[i] * z);
  }

  inverter() {
    this.hi.reverse(); this.pc.reverse(); this._atten();
  }
  // perfil de densidade por camada (de cima para baixo), kg/m³
  perfil() {
    const out = [];
    for (let i = 0; i < this.N; i++) out.push(this.massa / this.N / (this.A * this.hi[i]));
    return out;
  }
}
