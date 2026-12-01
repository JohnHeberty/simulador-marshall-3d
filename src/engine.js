import * as CANNON from 'cannon-es';
import { Specimen } from './specimen.js';

const G = 9.80665;

// Motor do ensaio: martelo = corpo rígido (cannon-es) em queda livre guiada;
// o contato martelo–corpo de prova é resolvido por força vinda do modelo constitutivo
// (Cam-clay 1D em camadas + amortecimento viscoso dependente de temperatura).
export class MarshallEngine {
  constructor(cfg) { this.configurar(cfg); }

  configurar(cfg) {
    this.cfg = {
      mat: cfg.mat, D: cfg.D ?? 0.1016, hAlvo: cfg.hAlvo ?? 0.0635,
      mMartelo: cfg.mMartelo ?? 4.536, queda: cfg.queda ?? 0.4572,
      golpesFace: cfg.golpesFace ?? 75, faces: cfg.faces ?? 2,
      bpm: cfg.bpm ?? 60, temp: cfg.temp ?? null,
    };
    this.esp = new Specimen(cfg.mat, { D: this.cfg.D, hAlvo: this.cfg.hAlvo });
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -G, 0) });
    this.world.allowSleep = false;
    this.hammer = new CANNON.Body({ mass: this.cfg.mMartelo, shape: new CANNON.Box(new CANNON.Vec3(0.04, 0.05, 0.04)) });
    this.hammer.linearDamping = 0; this.hammer.angularDamping = 1;
    this.hammer.linearFactor.set(0, 1, 0); this.hammer.angularFactor.set(0, 0, 0);
    this.world.addBody(this.hammer);
    this.reiniciar();
  }

  reiniciar() {
    this.esp.reset();
    this.t = 0;
    this.golpe = 0;            // golpes totais
    this.face = 1;
    this.golpesNaFace = 0;
    this.fase = 'pronto';      // pronto | sobe | cai | assenta | libera | vira | desce | fim
    this.faseT = 0;
    this.yAlvo0 = 0; this.yAlvo1 = 0; this.durFase = 1;
    this.hammer.position.set(0, this.esp.H + this.cfg.queda, 0);
    this.hammer.velocity.set(0, 0, 0);
    this.flip = 0;             // 0..1 progresso do giro do molde
    this.ciclo = 0;
    this.historico = [{ n: 0, h: this.esp.H, rho: this.esp.rho, e: this.esp.e }];
    this.ultimoGolpe = null;   // {pico, vImp, energia, t[], F[]}
    this.registro = null;
    this.running = false;
    this.pendFlip = false;
    this._atualizaT();
  }

  get yMartelo() { return this.hammer.position.y; }       // face inferior do martelo
  get temperatura() { return this._T; }
  get totalGolpes() { return this.cfg.golpesFace * this.cfg.faces; }

  _atualizaT() {
    const m = this.cfg.mat;
    if (!m.termico) { this._T = null; this.esp.fT = 1; return; }
    const T0 = this.cfg.temp ?? m.tempMistura;
    this._T = m.tempMolde + (T0 - m.tempMolde) * Math.exp(-this.t / m.tauT);
    this.esp.fT = Math.exp(-m.bT * (this._T - T0));    // enrijece ao esfriar (≥ 1)
  }

  iniciar() {
    if (this.fase === 'fim') this.reiniciar();
    this.running = true;
    if (this.fase === 'pronto') this._comecaSubida();
  }
  pausar() { this.running = false; }

  _comecaSubida() {
    this.fase = 'sobe'; this.faseT = 0;
    this.yAlvo0 = this.hammer.position.y;
    this.yAlvo1 = this.esp.H + this.cfg.queda;
    const ciclo = 60 / this.cfg.bpm;
    this.durFase = Math.max(0.08, Math.min(ciclo - 0.305 - 0.1, 1.5));
    this.cicloT = 0;
  }

  // avança o tempo simulado (s). Retorna quantos subpassos usou.
  avancar(tempo, maxSteps = 60000) {
    let steps = 0;
    while (tempo > 1e-9 && steps < maxSteps) {
      const dt = this._escolheDt(tempo);
      this._passo(dt);
      tempo -= dt; steps++;
    }
    return steps;
  }

  _escolheDt(restante) {
    if (!this.running && this.fase !== 'cai' && this.fase !== 'assenta') return Math.min(restante, 2e-3);
    const gap = this.hammer.position.y - this.esp.H;
    const v = this.hammer.velocity.y;
    let dt;
    if (this.fase === 'cai' || this.fase === 'assenta') {
      if (gap > 2e-3 && v < 0) dt = Math.min(2e-3, gap / (-v + 1e-6) / 4);
      else if (gap > 2e-3) dt = 2e-3;
      else dt = 4e-6;
      if (this.fase === 'assenta' && Math.abs(v) < 0.02 && gap < 1e-3) dt = 5e-4;
      dt = Math.max(dt, 4e-6);
    } else dt = 2e-3;
    return Math.min(dt, restante);
  }

  _passo(dt) {
    this.t += dt; this._atualizaT();
    const esp = this.esp, hm = this.hammer;
    if (!this.running) return;

    if (this.fase === 'sobe' || this.fase === 'desce' || this.fase === 'libera') {
      this.faseT += dt;
      const u = Math.min(1, this.faseT / this.durFase);
      const s = u * u * (3 - 2 * u);
      const alvo = this.fase === 'sobe' || this.fase === 'desce'
        ? this.yAlvo1 : this.yAlvo1;
      // o alvo em 'sobe' acompanha o topo da amostra (que muda pouco)
      hm.position.y = this.yAlvo0 + (alvo - this.yAlvo0) * s;
      hm.velocity.set(0, 0, 0);
      this._contato(0, true);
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
    if (this.fase === 'cai' || this.fase === 'assenta') {
      this.faseT += dt; this.cicloT += dt;
      const v = hm.velocity.y;
      const F = this._contato(v, false);
      hm.force.set(0, F, 0);
      this.world.step(dt);
      if (this.registro) {
        const r = this.registro;
        if (F > 0) {
          r.dur += dt;
          if (F > r.pico) r.pico = F;
          r.tt.push(r.dur); r.FF.push(F);
          r.trab += F * (-v) * dt;           // trabalho do martelo sobre o corpo de prova (J)
        }
      }
      if (this.fase === 'cai' && hm.position.y - esp.H <= 0 && !this.registro) {
        this._iniciaGolpe(v);
      }
      if (this.registro && hm.position.y > esp.H + 2e-4 && esp.sTop <= esp.sFloor * 1.0001 && this.registro.dur > 0) {
        this._fechaGolpeSeAssentou();
      }
      if (this.fase === 'assenta') {
        const gap = hm.position.y - esp.H;
        const ciclo = 60 / this.cfg.bpm;
        const quieto = Math.abs(hm.velocity.y) < 0.03 && gap < 2e-3;
        if ((quieto && this.cicloT >= ciclo) || this.faseT > 4) this._proximo();
      }
    }
  }

  _soltar() {
    this.fase = 'cai'; this.faseT = 0;
    this.hammer.velocity.set(0, 0, 0);
    this.registro = null;
  }

  _iniciaGolpe(v) {
    this.esp.relaxaCiclo();
    this.registro = { t0: this.t, vImp: -v, pico: 0, dur: 0, tt: [], FF: [], trab: 0, h0: this.esp.H };
    this.fase = 'assenta'; this.faseT = 0;
  }

  _fechaGolpeSeAssentou() { /* o fechamento ocorre em _proximo para pegar o assentamento final */ }

  // Força de contato (N) para a posição/velocidade atuais do martelo.
  // ativo=false → modo scriptado (martelo fora do contato, apenas acompanha o topo).
  _contato(v, scriptado) {
    const esp = this.esp, hm = this.hammer;
    const gap = hm.position.y - esp.H;
    const emContato = esp.sTop > esp.sFloor * 1.0001;
    if (gap < 0) {
      esp.aplicar(-gap);
    } else if (emContato && gap > 0) {
      esp.aplicar(-gap);           // expansão elástica seguindo o martelo
    }
    if (scriptado) return 0;
    const noContato = hm.position.y - esp.H <= 1e-7 && esp.sTop > esp.sFloor * 1.0001;
    if (!noContato) return 0;
    const visc = (esp.mat.mu * (esp.mat.termico ? esp.fT : 1)) * Math.max(0, -v) / esp.H;
    const F = esp.A * (esp.sigmaTopo + visc);
    return F;
  }

  _proximo() {
    const esp = this.esp;
    if (this.registro) {
      const r = this.registro;
      this.golpe++; this.golpesNaFace++;
      this.ultimoGolpe = { pico: r.pico, vImp: r.vImp, energia: r.trab, tt: r.tt, FF: r.FF, dh: r.h0 - esp.H };
      this.historico.push({ n: this.golpe, h: esp.H, rho: esp.rho, e: esp.e, T: this._T });
      this.registro = null;
      if (this.onGolpe) this.onGolpe(this);
    }
    if (this.golpe >= this.totalGolpes) {
      this.fase = 'fim'; this.running = false;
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
