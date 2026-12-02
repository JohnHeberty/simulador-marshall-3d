import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const NPART = 1100;

export class Cena {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.localClippingEnabled = true;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x14181d);
    this.scene.fog = new THREE.Fog(0x14181d, 1.6, 3.5);
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.01, 10);
    this.camera.position.set(0.5, 0.45, 1.05);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 0.26, 0);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.52;
    canvas.tabIndex = 0;
    this.controls.listenToKeyEvents(canvas);   // setas/PgUp/PgDn movem a câmera quando o canvas tem foco
    // materiais de aço compartilhados (não são recriados a cada ensaio)
    this.matAco = new THREE.MeshStandardMaterial({ color: 0xaeb6bf, metalness: 0.9, roughness: 0.3, transparent: true });
    this.matAco2 = new THREE.MeshStandardMaterial({ color: 0x4d5560, metalness: 0.85, roughness: 0.4, transparent: true });
    this.matPeso = new THREE.MeshStandardMaterial({ color: 0xd3a21e, metalness: 0.7, roughness: 0.35, transparent: true });
    this.hamA = 1; this.colA = 1; this.colMats = [];

    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x20242a, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(0.6, 1.2, 0.9); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -0.5, right: 0.5, top: 0.9, bottom: -0.3, near: 0.1, far: 3 });
    this.scene.add(sun);

    // piso e pedestal
    const piso = new THREE.Mesh(new THREE.CircleGeometry(2.5, 64), new THREE.MeshStandardMaterial({ color: 0x20262d, roughness: 0.95 }));
    piso.rotation.x = -Math.PI / 2; piso.position.y = -0.13; piso.receiveShadow = true; this.scene.add(piso);
    const grid = new THREE.GridHelper(2, 40, 0x2e3844, 0x242c36); grid.position.y = -0.129; this.scene.add(grid);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 0.3), new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.8 }));
    ped.position.y = -0.075; ped.castShadow = ped.receiveShadow = true; this.scene.add(ped);
    const placa = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.015, 48), new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.8, roughness: 0.35 }));
    placa.position.y = -0.0075; placa.castShadow = placa.receiveShadow = true; this.scene.add(placa);

    this.plano = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);   // mantém z ≤ 0 (metade traseira)
    this.corte = true; this.mostraPart = true;
    this.grupoEnsaio = null;
    this.resize();
  }

  resize() {
    const p = this.canvas.parentElement;
    const w = Math.max(1, p.clientWidth), h = Math.max(1, p.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  setCorte(v) { this.corte = v; this._aplicaClip(); }
  setParticulas(v) { this.mostraPart = v; if (this.part) this.part.visible = v; }
  _aplicaClip() {
    const c = this.corte ? [this.plano] : [];
    for (const m of this.matsClip) m.clippingPlanes = c;
  }

  novoEnsaio(eng, ui) {
    if (this.grupoEnsaio) {
      this.scene.remove(this.grupoEnsaio); this.scene.remove(this.grupoMartelo);
      const libera = (o) => {
        o.geometry?.dispose();
        if (o.material && !o.material.userData?.compartilhado) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
        if (o.isInstancedMesh) o.dispose();
      };
      this.grupoEnsaio.traverse(libera); this.grupoMartelo.traverse(libera);
    }
    this.matAco.userData.compartilhado = this.matAco2.userData.compartilhado = this.matPeso.userData.compartilhado = true;
    this.colMats = []; this.colA = 1; this.hamA = 1;
    const esp = eng.esp, D = esp.D, R = D / 2;
    const clip = ui.corte ? [this.plano] : [];
    this.matsClip = [];
    const mk = (opts) => { const m = new THREE.MeshStandardMaterial({ clippingPlanes: clip, ...opts }); this.matsClip.push(m); return m; };
    this.R = R;

    // pivô do conjunto molde+CP (gira 180° na inversão)
    this.mold = new THREE.Group();
    const hMolde = Math.max(0.0762, eng.cfg.hAlvo * 1.2 + 0.012);
    const hCol = 0.075;
    this.hMolde = hMolde;
    this.mold.position.y = hMolde / 2;
    const g = new THREE.Group(); g.position.y = -hMolde / 2; this.mold.add(g); this.gCorpo = g;
    this.grupoEnsaio = this.mold;

    const t = 0.007;
    const gCol = new THREE.Group(); g.add(gCol); this.gCol = gCol;
    const tubo = (h, y, cor, op, alvo = g, fade = false) => {
      const geo = new THREE.CylinderGeometry(R + t, R + t, h, 64, 1, true);
      const m = mk({ color: cor, metalness: 0.9, roughness: 0.3, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false });
      const me = new THREE.Mesh(geo, m); me.position.y = y; me.castShadow = false; alvo.add(me);
      if (fade) this.colMats.push([m, op]);
      const anel = (yy) => { const ma = mk({ color: 0xb7c0ca, metalness: 0.9, roughness: 0.25, transparent: fade }); if (fade) this.colMats.push([ma, 1]); const r = new THREE.Mesh(new THREE.TorusGeometry(R + t / 2, t / 2, 8, 64), ma); r.rotation.x = Math.PI / 2; r.position.y = yy; alvo.add(r); };
      anel(y - h / 2); anel(y + h / 2);
    };
    tubo(hMolde, hMolde / 2, 0x7d93a8, 0.28);
    tubo(hCol, hMolde + hCol / 2, 0x9aa8b6, 0.18, gCol, true);

    // matriz (fundo escuro) do corpo de prova
    const cor = new THREE.Color(...ui.mat.cor);
    this.corBase = cor;
    // matriz: 28 % da cor, com piso de luminância para materiais escuros (CBUQ) não sumirem no fundo
    const cm = cor.clone().multiplyScalar(0.28);
    const lum = 0.2126 * cm.r + 0.7152 * cm.g + 0.0722 * cm.b;
    if (lum < 0.12) { const k = 0.12 - lum; cm.setRGB(cm.r + k, cm.g + k, cm.b + k); }
    const matM = mk({ color: cm, emissive: 0x1a1a1c, roughness: 1, side: THREE.DoubleSide });
    this.matriz = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1, 64, 1, false), matM);
    this.matriz.receiveShadow = true;
    g.add(this.matriz);

    // partículas (agregados/grãos) – visual: acompanham a deformação das camadas
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mp = mk({ color: 0xffffff, roughness: 0.85, flatShading: true });
    this.part = new THREE.InstancedMesh(geo, mp, NPART);
    this.part.castShadow = true; this.part.visible = ui.particulas;
    this.pu = new Float32Array(NPART); this.px = new Float32Array(NPART); this.pz = new Float32Array(NPART);
    this.pr = new Float32Array(NPART); this.pc = new Float32Array(NPART * 3);
    const escala = D / 0.1016;
    let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < NPART; i++) {
      const r = 0.0028 * escala * (0.7 + 1.2 * rnd() ** 2);
      const rr = Math.sqrt(rnd()) * (R - r - 0.0005), a = rnd() * Math.PI * 2;
      this.px[i] = rr * Math.cos(a); this.pz[i] = rr * Math.sin(a); this.pu[i] = rnd(); this.pr[i] = r;
      const v = 0.75 + 0.5 * rnd();
      const pl = Math.max(0, 0.18 - (0.2126 * cor.r + 0.7152 * cor.g + 0.0722 * cor.b));   // piso para cores escuras
      this.pc[i * 3] = (cor.r + pl) * v; this.pc[i * 3 + 1] = (cor.g + pl) * v; this.pc[i * 3 + 2] = (cor.b + pl) * v;
    }
    this.part.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    g.add(this.part);
    this.dummy = new THREE.Object3D();

    // martelo: pé compactador + haste + peso deslizante + manopla
    const gm = new THREE.Group();
    const aço = this.matAco, aço2 = this.matAco2;
    const pe = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.97, R * 0.97, 0.014, 48), aço); pe.castShadow = true;
    const hasteL = eng.cfg.queda + 0.55;
    const haste = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, hasteL, 16), aço);
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 32), aço2);
    const rp = 0.028 * Math.cbrt(eng.cfg.mMartelo / 4.536);
    const hp = 0.13 * Math.cbrt(eng.cfg.mMartelo / 4.536);
    const peso = new THREE.Mesh(new THREE.CylinderGeometry(rp, rp, hp, 40), this.matPeso);
    peso.castShadow = true;
    const manopla = new THREE.Mesh(new THREE.SphereGeometry(0.017, 20, 14), aço2);
    gm.add(pe, haste, flange, peso, manopla);
    this.parts = { pe, haste, flange, peso, manopla, hasteL, hp };
    this.grupoMartelo = gm;
    this.scene.add(this.mold); this.scene.add(gm);
    this._ultimoH = -1;
    this.atualiza(eng, 0, true);
  }

  atualiza(eng, dt, forca) {
    const esp = eng.esp, g = this.gCorpo;
    // inversão do corpo de prova
    const vira = eng.fase === 'vira';
    const fl = vira ? eng.flip : 0;
    this.mold.rotation.z = Math.PI * fl;
    // eleva o pivô durante o giro para colar/anéis não atravessarem a placa-base
    this.mold.position.y = this.hMolde / 2 + (this.R + 0.1) * Math.sin(Math.PI * fl);
    // colar some durante o giro e reaparece depois; martelo também (fade, sem pop)
    const k = Math.min(1, dt * 5 || 0);
    this.colA += ((vira ? 0 : 1) - this.colA) * (forca ? 1 : k);
    this.hamA += ((vira ? 0 : 1) - this.hamA) * (forca ? 1 : k);
    if (vira && this.colA < 0.02) this.colA = 0;
    for (const [m, b] of this.colMats) m.opacity = b * this.colA;
    this.gCol.visible = this.colA > 0.01;
    for (const m of [this.matAco, this.matAco2, this.matPeso]) m.opacity = this.hamA;
    this.grupoMartelo.visible = this.hamA > 0.01;

    const H = esp.H;
    const hash = H.toFixed(6) + esp.hi[0].toFixed(6) + eng.golpe + eng.face;
    // durante o giro a ordem visual das camadas fica congelada (o motor inverte em u=0.5, mas a malha ainda gira até 180°)
    if (!vira && (hash !== this._hash || forca)) {
      this._hash = hash;
      this.matriz.scale.y = H; this.matriz.position.y = H / 2;
      this._atualizaParticulas(esp);
    }
    // martelo
    const yb = eng.yMartelo, p = this.parts;
    const yfoot = (typeof eng.yPe === 'number' && isFinite(eng.yPe)) ? eng.yPe : esp.H;   // topo do pé
    p.pe.position.y = yfoot + 0.007;
    const yw = Math.max(yb, yfoot) + 0.026 + p.hp / 2;     // peso apoiado sobre o flange
    p.peso.position.y = yw;
    p.haste.position.y = yfoot + p.hasteL / 2;
    p.flange.position.y = yfoot + 0.02;
    p.manopla.position.y = yfoot + p.hasteL + 0.012;
  }

  _atualizaParticulas(esp) {
    const N = esp.N, hi = esp.hi;
    // altura de base de cada camada, de baixo (k=0) para cima
    const base = new Float64Array(N + 1);
    for (let k = 0; k < N; k++) base[k + 1] = base[k] + hi[N - 1 - k];
    const mat = esp.mat, rel = new Float32Array(N);
    for (let k = 0; k < N; k++) { const e = esp.ei(N - 1 - k); rel[k] = Math.max(0, Math.min(1, (mat.e0 - e) / Math.max(1e-6, mat.e0 - mat.eRef))); }
    const h0 = (esp.Vs / N) * (1 + mat.e0) / esp.A;     // altura inicial da camada
    const d = this.dummy, col = new THREE.Color();
    for (let i = 0; i < NPART; i++) {
      const x = this.pu[i] * N, k = Math.min(N - 1, Math.floor(x)), f = x - k;
      const hk = hi[N - 1 - k];
      const y = base[k] + f * hk;
      const sq = Math.max(0.45, Math.min(1.05, hk / h0));
      d.position.set(this.px[i], y, this.pz[i]);
      d.scale.set(this.pr[i], this.pr[i] * (0.55 + 0.45 * sq), this.pr[i]);
      d.updateMatrix();
      this.part.setMatrixAt(i, d.matrix);
      const t = 0.8 + 0.35 * rel[k];
      col.setRGB(this.pc[i * 3] * t, this.pc[i * 3 + 1] * t, this.pc[i * 3 + 2] * t);
      this.part.setColorAt(i, col);
    }
    this.part.instanceMatrix.needsUpdate = true;
    if (this.part.instanceColor) this.part.instanceColor.needsUpdate = true;
  }

  // projeta a caixa 3D (mundo) de um objeto para coordenadas de tela (CSS px do viewport)
  bboxTela(obj) {
    const box = new THREE.Box3().setFromObject(obj);
    this.camera.updateMatrixWorld();
    const r = this.canvas.getBoundingClientRect();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const v = new THREE.Vector3(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      ).project(this.camera);
      const x = r.left + (v.x + 1) * 0.5 * r.width, y = r.top + (1 - v.y) * 0.5 * r.height;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // caixa quadrada em torno de um ponto (mundo), em coordenadas de tela
  pontoTela(x, y, z, meio = 16) {
    this.camera.updateMatrixWorld();
    const r = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const sx = r.left + (v.x + 1) * 0.5 * r.width, sy = r.top + (1 - v.y) * 0.5 * r.height;
    return { x: sx - meio, y: sy - meio, w: 2 * meio, h: 2 * meio };
  }

  render() { this.controls.update(); this.renderer.render(this.scene, this.camera); }
}
