import * as CANNON from 'cannon-es';
import { Specimen, saneiaMaterial } from './specimen.js';

const G = 9.80665;
const pos = (x, d) => (Number.isFinite(x) && x > 0 ? x : d);

// Motor do ensaio. Corpos rígidos (cannon-es guarda massa/posição/velocidade):
//   - soquete (peso deslizante, 4,536 kg) em queda livre guiada;
//   - pé de compactação + haste (mFoot, 0,4 kg), apoiado no corpo de prova.
// O soquete bate no flange do pé (aço × aço, impulso com restituição rHF ≈ 0,3, vários microimpactos
// até o acoplamento); o pé carrega o corpo de prova com a pressão na área do pé Af = π(0,968·D/2)².
// A resposta do corpo de prova vem do modelo constitutivo (Cam-clay 1D em camadas, specimen.js)
// + amortecimento viscoso (mu, dependente de T) + amortecedor de contato com razão de amortecimento
// ζc obtida do coeficiente de restituição do material (mat.restit).
// A integração é feita aqui (não por world.step) porque exige tratamento de eventos (impactos) e
// passos limitados pela rigidez local; o esquema é "kick" com posição de 2ª ordem (exato em queda livre).
export class MarshallEngine {
  constructor(cfg) { this.configurar(cfg); }

  configurar(cfg = {}) {
    cfg = cfg || {};
    const mat = saneiaMaterial(cfg.mat);
    const D = pos(cfg.D, 0.1016);
    this.cfg = {
      mat, D, hAlvo: pos(cfg.hAlvo, 0.0635),
      mMartelo: pos(cfg.mMartelo, 4.536), queda: pos(cfg.queda, 0.4572),
      mFoot: pos(cfg.mFoot, 0.4),
      // 6" (D > 140 mm): 112 golpes/face por padrão; 4": 75
      golpesFace: Math.max(1, Math.round(pos(cfg.golpesFace, D > 0.14 ? 112 : 75))),
      faces: cfg.faces === 1 ? 1 : 2,
      bpm: Math.min(200, Math.max(10, Number.isFinite(cfg.bpm) ? cfg.bpm : 60)),
      temp: Number.isFinite(cfg.temp) ? cfg.temp : null,
      rHF: Math.min(0.9, Math.max(0, Number.isFinite(cfg.rHF) ? cfg.rHF : 0.3)),   // restituição soquete–pé
    };
    this.esp = new Specimen(mat, { D, hAlvo: this.cfg.hAlvo });
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -G, 0) });
    this.world.allowSleep = false;
    const mk = (mass, hx, hy) => {
      const b = new CANNON.Body({ mass, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hx)) });
      b.linearDamping = 0; b.angularDamping = 1;
      b.linearFactor.set(0, 1, 0); b.angularFactor.set(0, 0, 0);
      this.world.addBody(b);
      return b;
    };
    this.hammer = mk(this.cfg.mMartelo, 0.04, 0.05);
    this.foot = mk(this.cfg.mFoot, 0.049, 0.01);
    // razão de amortecimento do contato a partir da restituição do material
    const lr = Math.log(mat.restit);
    this.zetaC = -lr / Math.sqrt(Math.PI * Math.PI + lr * lr);
    this.cK = 0.05; this.cL = 0.002; this.dtEscala = 1;          // (diagnóstico) multiplica os limites de passo dinâmico
    this.dtMaxDin = Infinity;   // (diagnóstico) teto do passo em contato
    this.reiniciar();
  }

  reiniciar() {
    this.esp.reset();
    this.t = 0; this._tT = -1; this._carry = 0;
    this.golpe = 0;            // golpes totais
    this.face = 1;
    this.golpesNaFace = 0;
    this.fase = 'pronto';      // pronto | sobe | cai | assenta | libera | vira | desce | fim
    this.faseT = 0;
    this.yAlvo0 = 0; this.yAlvo1 = 0; this.durFase = 1;
    this.flip = 0;             // 0..1 progresso do giro do molde
    this.cicloT = 0;
    this.ultimoGolpe = null;   // {pico, vImp, energia, energiaDissipada, dh, tt[], FF[]}
    this.registro = null;
    this.running = false;
    this.passoUnico = false;
    this.pendFlip = false;
    this.energiaAcum = 0;      // J – Σ m·g·(queda+Δh)
    this._acopl = false; this._parado = true; this._rigOk = false; this._tQuieto = 0;
    this._Wesp = 0; this._perdaImp = 0;
    this._atualizaT();
    this._descarrega();
    this.hammer.position.set(0, this.foot.position.y + this.cfg.queda, 0);
    this.hammer.velocity.set(0, 0, 0);
    this.historico = [{ n: 0, h: this.esp.H, rho: this.esp.rho, e: this.esp.e, T: this._T }];
  }

  get yMartelo() { return this.hammer.position.y; }       // face inferior do peso deslizante
  get yPe() { return this.foot.position.y; }              // topo do pé (flange)
  get temperatura() { return this._T; }
  get totalGolpes() { return this.cfg.golpesFace * this.cfg.faces; }
  // energia específica de compactação acumulada (J/m³)
  get energiaEspecifica() { return this.energiaAcum / (this.esp.A * this.esp.H); }
  get _pesoTotal() { return (this.cfg.mMartelo + this.cfg.mFoot) * G; }

  // T(t) do corpo de prova; rigidez e viscosidade referidas a Tref FIXA do material
  // (mais frio → mais rígido → menos compactação).
  _atualizaT() {
    if (this.t - this._tT < 0.01 && this.t > 0) return;
    this._tT = this.t;
    const m = this.cfg.mat;
    if (!m.termico) { this._T = null; this.esp.fT = 1; this._fMu = 1; return; }
    const T0 = this.cfg.temp ?? m.tempMistura;
    this._T = m.tempMolde + (T0 - m.tempMolde) * Math.exp(-this.t / m.tauT);
    const dT = this._T - m.tempRef;
    this.esp.fT = Math.min(30, Math.max(0.1, Math.exp(-m.bT * dT)));
    this._fMu = Math.min(100, Math.max(0.05, Math.exp(-m.bMu * dT)));
  }

  iniciar() {
    if (this.fase === 'fim') this.reiniciar();
    this.running = true;
    if (this.fase === 'pronto') this._comecaSubida();
  }
  pausar() { this.running = false; this.passoUnico = false; }

  get _tQueda() { return Math.sqrt(2 * this.cfg.queda / G); }

  _comecaSubida() {
    this.fase = 'sobe'; this.faseT = 0;
    this.yAlvo0 = this.hammer.position.y;
    this.yAlvo1 = this.esp.H + this.cfg.queda;
    const ciclo = 60 / this.cfg.bpm;
    this.durFase = Math.max(0.08, Math.min(ciclo - this._tQueda - 0.1, 1.5));
    this.cicloT = 0;
  }

  // Avança o tempo simulado (s). Retorna quantos subpassos usou.
  // O passo depende só do estado (nunca do tamanho do bloco); o tempo excedente/faltante é
  // carregado entre chamadas → a trajetória é idêntica para qualquer fatiamento de `tempo`.
  avancar(tempo, maxSteps = 60000) {
    let orc = tempo + this._carry, steps = 0;
    while (orc > 1e-12 && steps < maxSteps) {
      const dt = this._escolheDt();
      this._passo(dt);
      orc -= dt; steps++;
    }
    this._carry = Math.min(orc, 0.05);
    return steps;
  }

  // tempo para o soquete percorrer `gap` com velocidade de aproximação `va` e aceleração g
  _tChegada(gap, va) {
    gap = Math.max(gap, 0); va = Math.max(va, 0);
    return (-va + Math.sqrt(va * va + 2 * G * gap)) / G;
  }

  _rigidez() {
    if (!this._rigOk) { this._rig = this.esp.rigidez(); this._rigOk = true; }
    return this._rig;
  }

  _escolheDt() {
    if (!this.running) return 2e-3;
    if (this.fase !== 'cai' && this.fase !== 'assenta') return 2e-3;
    const hm = this.hammer, ft = this.foot, esp = this.esp;
    const yM = hm.position.y, vM = hm.velocity.y, yP = ft.position.y, vP = ft.velocity.y;
    let dt = 2e-3;
    if (!this._acopl) {
      const gap = yM - yP, va = -(vM - vP);
      if (va > 1e-9 || gap > 0) dt = Math.min(dt, this._tChegada(gap, va));
    }
    if (!this._parado) {
      const tocando = esp.sTop > esp.sFloor * (1 + 1e-6) && yP - esp.H < 1e-9;
      if (tocando) {
        const { k, L } = this._rigidez();
        const mEf = this._acopl ? this.cfg.mMartelo + this.cfg.mFoot : this.cfg.mFoot;
        const vl = Math.max(Math.abs(vP), this._acopl ? 0 : Math.abs(vM), 1e-3);
        dt = Math.min(dt, this.cK * Math.sqrt(mEf / k) * this.dtEscala, this.cL * L / vl * this.dtEscala, this.dtMaxDin);
      } else if (vP < 0) {
        dt = Math.min(dt, this._tChegada(yP - esp.H, -vP));
      }
    }
    return Math.max(dt, 1e-6);
  }

  // Força do corpo de prova sobre o pé (N), estado/velocidade atuais.
  _forca(vP) {
    const esp = this.esp;
    if (!(esp.sTop > esp.sFloor * (1 + 1e-6) && this.foot.position.y - esp.H < 1e-9)) return 0;
    const { k } = this._rigidez();
    const cv = esp.Af * esp.mat.mu * (esp.mat.termico ? this._fMu : 1) / esp.H;       // viscosidade do material
    const cc = 2 * this.zetaC * Math.sqrt(k * (this.cfg.mMartelo + this.cfg.mFoot));  // amortecimento de contato
    return Math.max(0, esp.Af * esp.sigmaTopo - (cv + cc) * vP);
  }

  _passo(dt) {
    this.t += dt; this._atualizaT();
    if (!this.running) return;
    const hm = this.hammer, esp = this.esp;

    if (this.fase === 'sobe' || this.fase === 'desce' || this.fase === 'libera') {
      this.faseT += dt;
      const u = Math.min(1, this.faseT / this.durFase);
      const s = u * u * (3 - 2 * u);
      hm.position.y = this.yAlvo0 + (this.yAlvo1 - this.yAlvo0) * s;
      hm.velocity.set(0, 0, 0);
      this.foot.position.y = esp.H;
      this.cicloT += dt;
      if (u >= 1) {
        if (this.fase === 'libera') { this.fase = 'vira'; this.faseT = 0; this.durFase = 2.0; }
        else { this._soltar(); }
      }
      return;
    }
    if (this.fase === 'vira') {
      this.faseT += dt;
      const u = Math.min(1, this.faseT / this.durFase);
      this.flip = u;
      if (u >= 0.5 && !this.pendFlip) { this.pendFlip = true; esp.inverter(); }
      if (u >= 1) {
        this.flip = 0; this.pendFlip = false;
        this.fase = 'desce'; this.faseT = 0; this.durFase = 0.7;
        this.yAlvo0 = hm.position.y; this.yAlvo1 = esp.H + this.cfg.queda;
      }
      return;
    }
    if (this.fase === 'cai' || this.fase === 'assenta') this._dinamica(dt);
  }

  // Quase-estática: solta o pé sobre o corpo de prova (só o peso do pé) e o deixa parado.
  _descarrega() {
    const esp = this.esp, ft = this.foot, hm = this.hammer;
    esp.irParaTensao(this.cfg.mFoot * G / esp.Af / esp.fT);
    ft.position.y = esp.H; ft.velocity.y = 0;
    if (hm.position.y < esp.H) hm.position.y = esp.H;
    hm.velocity.y = 0;
    this._acopl = false; this._parado = true; this._tQuieto = 0; this._rigOk = false;
  }

  _energiaMec() {
    const hm = this.hammer, ft = this.foot, mM = this.cfg.mMartelo, mF = this.cfg.mFoot;
    return 0.5 * mM * hm.velocity.y ** 2 + 0.5 * mF * ft.velocity.y ** 2 + mM * G * hm.position.y + mF * G * ft.position.y;
  }

  _soltar() {
    this.fase = 'cai'; this.faseT = 0;
    this.cicloT = this.durFase;          // o ciclo conta a partir do início da subida (ou da descida pós-giro)
    this.foot.position.y = this.esp.H; this.foot.velocity.y = 0;
    this.hammer.position.y = this.esp.H + this.cfg.queda;
    this.hammer.velocity.set(0, 0, 0);
    this._acopl = false; this._parado = true; this._tQuieto = 0; this._rigOk = false;
    this.registro = null;
    this._Wesp = 0; this._perdaImp = 0; this._Ei = this._energiaMec();
  }

  _iniciaGolpe(vImp) {
    this.esp.relaxaCiclo();
    this.registro = {
      t0: this.t, vImp, pico: 0, dur: 0, tt: [], FF: [], trab: 0, h0: this.esp.H,
      vReb: 0, Ereb: 0, gravando: true,
    };
    this.fase = 'assenta'; this.faseT = 0; this._tQuieto = 0;
  }

  _dinamica(dt) {
    const hm = this.hammer, ft = this.foot, esp = this.esp;
    const mM = this.cfg.mMartelo, mF = this.cfg.mFoot;
    const yM0 = hm.position.y, vM0 = hm.velocity.y, yP0 = ft.position.y, vP0 = ft.velocity.y;
    let yM, vM, yP = yP0, vP = vP0;
    const F0 = this._parado ? 0 : this._forca(vP0);

    if (this._parado) {
      vM = vM0 - G * dt; yM = yM0 + vM0 * dt - 0.5 * G * dt * dt;
    } else if (this._acopl) {
      const a = (F0 - (mM + mF) * G) / (mM + mF);
      vM = vP = vP0 + a * dt; yP = yP0 + vP0 * dt + 0.5 * a * dt * dt; yM = yP;
    } else {
      vM = vM0 - G * dt; yM = yM0 + vM0 * dt - 0.5 * G * dt * dt;
      const aP = F0 / mF - G;
      vP = vP0 + aP * dt; yP = yP0 + vP0 * dt + 0.5 * aP * dt * dt;
    }

    // o corpo de prova segue o pé (compressão) ou o acompanha na expansão enquanto em contato
    let F1 = 0;
    if (!this._parado) {
      if (yP < esp.H) { esp.aplicar(esp.H - yP); yP = esp.H; }
      else if (yP > esp.H && esp.sTop > esp.sFloor * (1 + 1e-6)) esp.aplicar(-(yP - esp.H));
      this._rigOk = false;
      if (this._acopl) yM = yP;
      ft.position.y = yP; ft.velocity.y = vP;
      F1 = this._forca(vP);
      this._Wesp += 0.5 * (F0 + F1) * (yP0 - yP);
    }

    // impacto soquete × flange do pé
    let impactou = false;
    if (!this._acopl && yM <= yP) {
      const vr = vM - vP;
      if (this.fase === 'cai') { this._iniciaGolpe(-vM); impactou = true; }
      if (vr < 0) {
        const r = -vr > 0.05 ? this.cfg.rHF : 0;
        const vcm = (mM * vM + mF * vP) / (mM + mF);
        const Eantes = 0.5 * mM * vM * vM + 0.5 * mF * vP * vP;
        const vrn = -r * vr;
        vM = vcm + mF / (mM + mF) * vrn; vP = vcm - mM / (mM + mF) * vrn;
        this._perdaImp += Eantes - (0.5 * mM * vM * vM + 0.5 * mF * vP * vP);
        if (r === 0) this._acopl = true;
      }
      yM = yP;
      if (this._parado) { this._parado = false; this._rigOk = false; }
      ft.velocity.y = vP;
      F1 = this._forca(vP);
    }
    hm.position.y = yM; hm.velocity.y = vM;
    if (!this._parado) { ft.position.y = yP; ft.velocity.y = vP; }

    const r = this.registro;
    if (!r) return;
    this.faseT += dt; this.cicloT += dt;
    const trel = this.t - r.t0;
    r.dur = trel;
    r.trab += this._parado ? 0 : 0.5 * (F0 + F1) * (yP0 - yP);
    if (F1 > r.pico) r.pico = F1;
    if (!impactou && vM > r.vReb) r.vReb = vM;
    if (vM > 0) { const E = 0.5 * mM * vM * vM + 0.5 * mF * vP * vP; if (E > r.Ereb) r.Ereb = E; }
    if (r.gravando) {
      r.tt.push(trel); r.FF.push(F1);
      if (trel > 0.06 || (trel > 0.003 && F1 < 0.02 * r.pico)) r.gravando = false;
    }

    // fim do golpe: soquete+pé em repouso estável sobre o corpo de prova e ciclo cumprido
    const peso = this._pesoTotal;
    const quieto = this._acopl && Math.abs(vP) < 0.005 && !this._parado &&
      esp.sTop > esp.sFloor * (1 + 1e-6) && Math.abs(F1 - peso) < 0.08 * peso;
    this._tQuieto = quieto ? this._tQuieto + dt : 0;
    if ((this._tQuieto >= 0.02 && this.cicloT >= 60 / this.cfg.bpm) || this.faseT > 4) this._proximo();
  }

  _fechaGolpe() {
    const esp = this.esp, r = this.registro, cfg = this.cfg;
    const resid = this._energiaMec() - this._Ei + this._Wesp + this._perdaImp;   // deve ser ≈ 0
    this._descarrega();                         // mede H sem o peso do soquete (mesma tensão antes/depois)
    const dh = r.h0 - esp.H;                    // recalque PERMANENTE do golpe
    const mgh = cfg.mMartelo * G * (cfg.queda + Math.max(0, dh));
    this.golpe++; this.golpesNaFace++;
    this.energiaAcum += mgh;
    this.ultimoGolpe = {
      pico: r.pico, vImp: r.vImp, energia: r.trab, tt: r.tt, FF: r.FF,
      dh, dhPerm: dh,
      energiaDissipada: mgh - r.Ereb,
      restituicao: r.vImp > 0 ? r.vReb / r.vImp : 0,
      perdaImpacto: this._perdaImp, residuoEnergia: resid, duracao: r.dur,
    };
    this.historico.push({ n: this.golpe, h: esp.H, rho: esp.rho, e: esp.e, T: this._T });
    this.registro = null;
    if (this.onGolpe) this.onGolpe(this);
  }

  _proximo() {
    const esp = this.esp;
    if (this.registro) this._fechaGolpe();
    if (this.golpe >= this.totalGolpes) {
      this.fase = 'fim'; this.running = false; this.passoUnico = false;
      this.hammer.position.y = esp.H + this.cfg.queda + 0.1;
      this.hammer.velocity.set(0, 0, 0);
      return;
    }
    if (this.golpesNaFace >= this.cfg.golpesFace) {
      this.face++; this.golpesNaFace = 0;
      this.fase = 'libera'; this.faseT = 0; this.durFase = 0.8;
      if (this.passoUnico) { this.passoUnico = false; this.running = false; }
      this.yAlvo0 = this.hammer.position.y; this.yAlvo1 = esp.H + this.cfg.queda + 0.2;
      return;
    }
    this._comecaSubida();
    if (this.passoUnico) { this.passoUnico = false; this.running = false; }
  }
}
