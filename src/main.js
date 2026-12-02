import { MarshallEngine } from './engine.js';
import { MATERIALS } from './materials.js';
import { Cena } from './cena.js';
import { desenhaGraficos } from './graficos.js';

const $ = (id) => document.getElementById(id);

// ---------- estado de configuração ----------
const ui = {
  matKey: 'cbuq',
  mat: { ...MATERIALS.cbuq },
  D: 101.6, hAlvo: 63.5, mMartelo: 4.536, queda: 457.2,
  golpesFace: 75, faces: 2, bpm: 60, temp: 150,
  velocidade: 1, slowmo: true, corte: true, particulas: true,
};

const POS = (v) => v > 0;
const CAMPOS_MAT = [
  ['Gs', 'Gs (dens. relativa dos sólidos)', 0.01, POS],
  ['e0', 'e₀ solto (índice de vazios inicial)', 0.01, POS],
  ['eRef', 'e de referência (define a massa do CP)', 0.005, POS],
  ['lambda', 'λ (compressão virgem, plástica)', 0.001, POS],
  ['kappa', 'κ (recarga elástica)', 0.0005, POS],
  ['zeta', 'ζ (reorganização cíclica por golpe, 0–1)', 0.005, (v) => v > 0 && v <= 1],
  ['mu', 'μ viscosidade (Pa·s)', 500, (v) => v >= 0],
  ['wall', 'k·μ atrito lateral no molde', 0.01, (v) => v >= 0],
  ['sigPc0', 'σ′pc inicial (Pa)', 100, POS],
];

// lê um <input>; devolve número válido ou null (vazio / não finito / fora da regra)
function leNumero(el, ok) {
  if (el.value.trim() === '') return null;
  const v = Number(el.value);
  return Number.isFinite(v) && ok(v) ? v : null;
}

let engine, cena, ultimoHash = '';

function construir() {
  const cfg = {
    mat: ui.mat, D: ui.D / 1000, hAlvo: ui.hAlvo / 1000,
    mMartelo: ui.mMartelo, queda: ui.queda / 1000,
    golpesFace: ui.golpesFace, faces: ui.faces, bpm: ui.bpm, temp: ui.temp,
  };
  engine = new MarshallEngine(cfg);
  engine.onGolpe = () => { atualizaBotoes(); };
  cena.novoEnsaio(engine, ui);
  ultimoHash = '';
  atualizaBotoes();
  hud(true);
}

// ---------- interface ----------
function montaUI() {
  const sel = $('material');
  for (const [k, m] of Object.entries(MATERIALS)) sel.add(new Option(m.nome, k));
  sel.value = ui.matKey;
  sel.onchange = () => { ui.matKey = sel.value; ui.mat = { ...MATERIALS[ui.matKey] }; if (ui.mat.termico) ui.temp = ui.mat.tempMistura; montaCamposMat(); construir(); };

  montaCamposMat();

  // liga um campo numérico ao estado; valores inválidos são ignorados (mantém o anterior) e o campo fica marcado
  const liga = (id, key, ok, { rebuild = true, saida, aoMudar } = {}) => {
    const el = $(id), out = saida && $(saida);
    el.value = ui[key];
    el.addEventListener('input', () => {
      const v = leNumero(el, ok);
      el.classList.toggle('inv', v === null);
      if (v === null) return;
      ui[key] = v; if (out) out.textContent = v;
      if (aoMudar) aoMudar();
      if (rebuild) agenda();
    });
    el.addEventListener('change', () => { el.value = ui[key]; el.classList.remove('inv'); });
    if (out) out.textContent = ui[key];
  };
  const custom = () => { $('presetD').value = ''; };
  const pos = (v) => v > 0;
  liga('D', 'D', (v) => v >= 40 && v <= 400, { aoMudar: custom });
  liga('hAlvo', 'hAlvo', (v) => v >= 10 && v <= 400, { aoMudar: custom });
  liga('mMartelo', 'mMartelo', (v) => v > 0 && v <= 100, { aoMudar: custom });
  liga('queda', 'queda', (v) => v >= 10 && v <= 2000, { aoMudar: custom });
  liga('golpesFace', 'golpesFace', (v) => Number.isInteger(v) && v >= 1 && v <= 1000);
  liga('faces', 'faces', (v) => v === 1 || v === 2);
  // temperatura: o rótulo acompanha o slider; o ensaio só é refeito ao soltar (evento 'change')
  $('temp').value = ui.temp; $('tempOut').textContent = ui.temp;
  $('temp').addEventListener('input', () => { $('tempOut').textContent = $('temp').value; });
  $('temp').addEventListener('change', () => { const v = leNumero($('temp'), pos); if (v === null) { $('temp').value = ui.temp; return; } ui.temp = Math.min(250, Math.max(20, v)); $('tempOut').textContent = ui.temp; construir(); });
  // taxa de golpes: ao vivo
  $('bpm').oninput = () => { const v = leNumero($('bpm'), pos); if (v === null) return; ui.bpm = Math.min(120, Math.max(20, v)); $('bpmOut').textContent = ui.bpm; engine.cfg.bpm = ui.bpm; };
  $('bpmOut').textContent = ui.bpm;
  // velocidade da simulação (escala log)
  const vel = () => { const lv = Number($('vel').value); ui.velocidade = Math.pow(10, Number.isFinite(lv) ? Math.min(1.3, Math.max(-2, lv)) : 0); $('velOut').textContent = ui.velocidade < 0.1 ? ui.velocidade.toFixed(3) + '×' : ui.velocidade.toFixed(2) + '×'; };
  $('vel').oninput = vel; vel();
  $('slowmo').onchange = () => ui.slowmo = $('slowmo').checked;
  $('corte').onchange = () => { ui.corte = $('corte').checked; cena.setCorte(ui.corte); };
  $('part').onchange = () => { ui.particulas = $('part').checked; cena.setParticulas(ui.particulas); };

  $('btnIniciar').onclick = () => {
    if (engine.running) { engine.passoUnico = false; engine.pausar(); } else engine.iniciar();
    atualizaBotoes();
  };
  $('btnPasso').onclick = () => { engine.passoUnico = true; engine.iniciar(); atualizaBotoes(); };
  $('btnReset').onclick = () => { construir(); };
  const poeCampos = () => {
    for (const k of ['D', 'hAlvo', 'mMartelo', 'queda', 'golpesFace', 'faces']) { $(k).value = ui[k]; $(k).classList.remove('inv'); }
  };
  $('btnPadrao').onclick = () => {
    Object.assign(ui, { D: 101.6, hAlvo: 63.5, mMartelo: 4.536, queda: 457.2, golpesFace: 75, faces: 2, bpm: 60 });
    ui.mat = { ...MATERIALS[ui.matKey] };
    if (ui.mat.termico) ui.temp = ui.mat.tempMistura;
    $('presetD').value = 'm';
    poeCampos(); montaCamposMat();
    $('bpm').value = 60; $('bpmOut').textContent = 60; construir();
  };
  $('presetD').onchange = () => {
    const v = $('presetD').value;
    if (v === 'm') Object.assign(ui, { D: 101.6, hAlvo: 63.5, mMartelo: 4.536, queda: 457.2, golpesFace: 75 });
    if (v === 'g') Object.assign(ui, { D: 152.4, hAlvo: 95.25, mMartelo: 10.21, queda: 457.2, golpesFace: 112 });   // ASTM D5581
    if (v === '') return;
    poeCampos(); construir();
  };
}

function montaCamposMat() {
  const box = $('camposMat'); box.innerHTML = '';
  for (const [k, rot, step, ok] of CAMPOS_MAT) {
    const l = document.createElement('label');
    l.innerHTML = `<span>${rot}</span><input type="number" step="${step}" value="${ui.mat[k]}">`;
    const inp = l.querySelector('input');
    inp.oninput = () => { const v = leNumero(inp, ok); inp.classList.toggle('inv', v === null); if (v === null) return; ui.mat[k] = v; agenda(); };
    inp.onchange = () => { inp.value = ui.mat[k]; inp.classList.remove('inv'); };
    box.appendChild(l);
  }
  $('blocoTemp').style.display = ui.mat.termico ? '' : 'none';
  $('temp').value = ui.temp; $('tempOut').textContent = ui.temp;
  $('cTemp').style.display = ui.mat.termico ? '' : 'none';
}

let tAgenda = 0;
function configValida() {
  const f = (v) => Number.isFinite(v) && v > 0;
  return [ui.D, ui.hAlvo, ui.mMartelo, ui.queda, ui.golpesFace, ui.bpm, ui.temp].every(f) && (ui.faces === 1 || ui.faces === 2) &&
    CAMPOS_MAT.every(([k, , , ok]) => Number.isFinite(ui.mat[k]) && ok(ui.mat[k]));
}
function agenda() { clearTimeout(tAgenda); tAgenda = setTimeout(() => { if (configValida()) construir(); }, 250); }

function atualizaBotoes() {
  $('btnPasso').disabled = engine.running;
  $('btnIniciar').textContent = engine.running ? '⏸ Pausar' : (engine.fase === 'fim' ? '↻ Novo ensaio' : (engine.fase === 'pronto' ? '▶ Iniciar ensaio' : '▶ Continuar'));
}

const fmt = (x, d = 1) => (x == null || isNaN(x)) ? '—' : x.toFixed(d);
let hudT = 0;
function hud(force) {
  const now = performance.now();
  if (!force && now - hudT < 80) return;
  hudT = now;
  const e = engine, s = e.esp;
  $('rGolpe').textContent = `${e.golpe} / ${e.totalGolpes}`;
  $('rFace').textContent = `${Math.min(e.face, e.cfg.faces)} / ${e.cfg.faces}`;
  $('rH').textContent = fmt(s.H * 1000, 2) + ' mm';
  $('rRho').textContent = fmt(s.rho / 1000, 3) + ' g/cm³';
  $('rE').textContent = fmt(s.e, 3);
  const vz = s.mat.termico ? 'Vv (vazios)' : 'n (porosidade)';
  $('rVLabel').textContent = vz;
  $('rV').textContent = fmt(s.porosidade * 100, 1) + ' %';
  const u = e.ultimoGolpe;
  $('rPico').textContent = u ? fmt(u.pico / 1000, 1) + ' kN' : '—';
  $('rVimpL').textContent = u ? 'Velocidade de impacto' : 'Velocidade de impacto (teórica)';
  $('rEnergL').textContent = u ? 'Trabalho sobre o CP' : 'Energia potencial (teórica)';
  $('rVimp').textContent = u ? fmt(u.vImp, 2) + ' m/s' : fmt(Math.sqrt(2 * 9.80665 * e.cfg.queda), 2) + ' m/s';
  const temDiss = !!(u && u.energiaDissipada != null);
  $('cDiss').style.display = temDiss ? '' : 'none';
  if (temDiss) $('rDiss').textContent = fmt(u.energiaDissipada, 1) + ' J';
  const temEsp = e.energiaEspecifica != null && isFinite(e.energiaEspecifica);
  $('cEsp').style.display = temEsp ? '' : 'none';
  if (temEsp) $('rEsp').textContent = fmt(e.energiaEspecifica / 1e6, 3);   // J/m³ → MJ/m³
  $('rEnerg').textContent = u ? fmt(u.energia, 1) + ' J' : fmt(e.cfg.mMartelo * 9.80665 * e.cfg.queda, 1) + ' J';
  $('rDh').textContent = u ? fmt(u.dh * 1000, 3) + ' mm' : '—';
  $('rT').textContent = e.temperatura != null ? fmt(e.temperatura, 0) + ' °C' : '—';
  $('rFase').textContent = ({ pronto: 'Pronto', sobe: 'Elevando soquete', cai: 'Queda livre', assenta: 'Impacto / assentamento', libera: 'Liberando', vira: 'Invertendo o CP', desce: 'Reposicionando', fim: 'Ensaio concluído' })[e.fase];
  desenhaGraficos(e);
}

// ---------- laço principal ----------
function iniciaLoop() {
  let tPrev = performance.now();
  const loop = (t) => {
    const dtReal = Math.min(0.05, (t - tPrev) / 1000); tPrev = t;
    if (engine.running) {
      let vel = ui.velocidade;
      if (ui.slowmo && (engine.fase === 'cai' || engine.fase === 'assenta')) {
        const gap = engine.yMartelo - engine.esp.H;
        const recente = engine.registro && (engine.t - engine.registro.t0 < 0.05);
        if ((engine.fase === 'cai' && gap < 0.03) || recente) vel = Math.min(vel, 0.02);
      }
      engine.avancar(dtReal * vel, 80000);
    }
    cena.atualiza(engine, dtReal);
    hud(false);
    atualizaBotoes();
    cena.render();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

cena = new Cena($('cena'));
montaUI();
construir();
iniciaLoop();

// gancho de depuração/automação (só com ?debug na URL): expõe o engine atual
if (new URLSearchParams(location.search).has('debug')) window.__eng = { get engine() { return engine; }, get cena() { return cena; } };
addEventListener('resize', () => cena.resize());
