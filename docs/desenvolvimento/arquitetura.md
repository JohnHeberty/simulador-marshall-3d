# Arquitetura

Visão do código para quem vai modificar o simulador. O projeto é **single-file no
output**: todo o JS de `src/` é bundlado por esbuild e injetado em `template.html`,
gerando um único `dist/index.html` (~680 KB) sem dependências de CDN.

```
marshall/
├── src/
│   ├── main.js       UI + estado + laço principal (rAF)
│   ├── engine.js     MarshallEngine — física da máquina (soquete) e orquestração de golpes
│   ├── specimen.js   Specimen — corpo de prova, modelo constitutivo Cam-clay 1D
│   ├── materials.js  MATERIALS — parâmetros dos 5 materiais pré-definidos
│   ├── cena.js       Cena — Three.js (molde, martelo, partículas, clipping, OrbitControls)
│   └── graficos.js   desenhaGraficos — 4 mini-gráficos em <canvas>
├── template.html     a página; contém placeholder /*BUNDLE*/
├── build.mjs         esbuild bundle → injeta em template → dist/index.html
├── preview.mjs       http estático de dist/ (npm start, porta 3000)
├── test.mjs          roda ensaios completos via CLI e imprime resultados
├── calib.mjs         busca binária de λ para acertar a altura-alvo
├── vercel.json       deploy (rewrite */ → /index.html)
└── scripts/
    └── captura.mjs   Playwright: opera a UI real e gera docs/images/*.png
```

## Fluxo de dados

```
DOM (coluna esquerda)
   │  ui{} (estado puro JS: mat, D, hAlvo, mMartelo, queda, golpesFace, faces, bpm, temp, vel, slowmo…)
   ▼
construir() → new MarshallEngine(cfg) + cena.novoEnsaio(engine, ui)
   │
   ▼
laço rAF (main.js::iniciaLoop)
   │  dtReal × velocidade (slowmo pode reduzir a 0,02× perto do impacto)
   ▼
engine.avancar(dt)                     ← avança fase/física
   │  ├─ hammer/foot: cannon-es como guardas de massa+posição; integração manual "kick"
   │  └─ specimen.aplicar(dh) / irParaTensao / rigidez / relaxaCiclo / inverter
   ▼
cena.atualiza(engine, dtReal) → render (Three.js)
hud(false)                             ← DOM coluna direita (rFase, rGolpe… + graficos.js)
```

Regras importantes:

- **`ui{}` é a fonte da verdade.** Toda mudança de parâmetro reconstrói o engine
  (`construir()`), exceto `velocidade` e `bpm`, que agem ao vivo no laço.
- **O engine é determinístico** dado `cfg`: `test.mjs` roda a mesma classe em Node
  sem nenhum módulo de DOM — por isso o resultado do navegador casa com o CLI.
- **HUD vs motor:** o HUD lê `engine.*` a cada quadro (rAF); o motor avança em
  subpassos de ~2 ms. Automação/tests devem observar o **estado interno**, não o DOM
  (gancho: `?debug` expõe `window.__eng.engine`).

## `MarshallEngine` (engine.js, ~360 linhas)

Campos principais: `fase`, `faseT`, `durFase`, `face`, `golpesNaFace`, `cicloT`,
`registro` (último golpe), `historico` [{n,h,rho,e,T}], `temperatura`, `bpm`.

| Método | Responsabilidade |
|---|---|
| `avancar(dt)` | máquina de estados + integração; divide `dt` em subpassos via `_escolheDt()` |
| `_escolheDt()` | passo base 2 ms; em contato: min(2 ms, cK√(m/k), cL·L/v) — k,L de `esp.rigidez()` |
| `_forcaCP(v)` | força do CP sobre o pé: Af·σ′_topo·f_T − (c_v+c_c)·v_p |
| `_impactoHF()` | impulso soquete↔pé, restituição 0,3/0 e amortecedor cc |
| `_descarrega()` | resolve estado quase-estático (peso do pé sobre o CP) |
| `_fechaGolpe()` | registra golpe no histórico quando quieto 0,02 s e ciclo ≥ 60/bpm |
| `_tQueda` (getter) | √(2·queda/g) — usado pra dimensionar a fase *sobe* |

Constantes físicas: G = 9,81, m_F (pé do soquete) = 0,4 kg, ζ_c derivado de r.

## `Specimen` (specimen.js, ~215 linhas)

Campos: `hi[N]` (alturas), `pc[N]` (pré-adensamento), `a[N]` (fatores Janssen),
`sTop` (tensão normalizada no topo, piso 1 Pa), `fT` (fator térmico da rigidez).

| Método | O que faz |
|---|---|
| `aplicar(dh)` | Newton ≤80 iter.: converte encurtamento pedido → Δσ′_topo via compliância S; retorna dh efetivo |
| `_S(loading)` | compliância global + ds_max (limite p/ camada elástica virar virgem) |
| `_mover(ds)` | aplica Δσ′: atualiza hi[], pc[] (memória de carregamento), sTop |
| `irParaTensao(alvo)` | leva σ′_topo a um valor alvo quase-estaticamente (usado no descarregamento) |
| `rigidez()` | {k (N/m), L (m)} no topo — limita dt do engine |
| `relaxaCiclo()` | pc_i ← ζ·pc_i (ratcheting pós-golpe) |
| `inverter()` | reverse(hi), reverse(pc) + _atten() |
| `perfil()` | densidade por camada, topo→base (gráfico g4) |
| getters | H, rho, e, porosidade, sigmaTopo (= sTop·fT) |

`saneiaMaterial()` sanitiza qualquer material do usuário (nunca NaN): limites
documentados na tabela de [Parâmetros](../referencias/parametros.md).

## `Cena` (cena.js) — Three.js

- **Molde:** tubo aberto (corte seccional = clipping plane quando `#corte`), cor
  metálica; fundo gradiente.
- **Corpo de prova:** malha cilíndrica deformada por `hi[]` (escala Y por seção),
  cor do material.
- **Martelo:** caixa + coluna de guia; posição lida do `engine.hammer`.
- **Partículas:** `InstancedMesh` ~1100 esferas distribuídas no CP; **ilustrativas**
  (acompanham a deformação média, sem física própria) — toggle `#part`.
- **OrbitControls:** orbit/zoom/pan; reset na reconstrução.

## `desenhaGraficos` (graficos.js)

4 canvas 2D sem biblioteca: cada um recebe o `engine` e redesenha a série completa
(a cada quadro é barato: ≤150 pontos). Cores fixas por grandeza (altura laranja,
densidade azul, vazios verde, força roxa, perfil gradiente).

## Build e deploy

- `build.mjs`: esbuild (bundle, minify, iife, target es2020, legalComments none) →
  escapa `</script>` → injeta em `/*BUNDLE*/` → injeta meta description / favicon SVG
  / theme-color (se ausentes) → `dist/index.html`. Limpa `dist/` antes.
- `preview.mjs`: servidor estático mínimo (SPA fallback para index.html), porta `$PORT||3000`.
- `vercel.json`: `"rewrites": [{"source": "/(.*)", "destination": "/index.html"}]` —
  deploy = enviar a pasta `dist/` para Vercel (ou qualquer host estático).

## Teste e calibração (CLI, headless)

- **`test.mjs`** — instânciaia `MarshallEngine` com cada material padrão, corre
  `avancar` até `fase === 'fim'` e imprime resumo (golpes, H final, ρ, T). Sem DOM,
  sem WebGL. Serve de smoke-test do modelo.
- **`calib.mjs`** — busca binária de `λ` (passo fino 1/60 s) minimizando
  |H_final − h_alvo|. É assim que os valores de `materials.js` foram obtidos.
- **`scripts/captura.mjs`** — Playwright headless (WebGL por software, arg
  `--enable-unsafe-swiftshader`); usa `?debug` → `window.__eng.engine` e
  `window.__eng.cena` para sincronizar frames exatos (por fase/estado, polling 10 ms).
  Cada print é recortado na região do passo e recebe anotações SVG sobre a página
  (moldura vermelha, seta, rótulo e máscara de foco) com coordenadas medidas do DOM
  (`boundingBox`) e da projeção 3D→tela (`cena.bboxTela`).

## Como estender

**Novo material:** adicione uma entrada em `MATERIALS` (materials.js) — nome, Gs,
e0, eRef, lambda (rode `calib.mjs`), kappa, zeta, restit, mu, wall, cor. A interface
passa a oferecê-lo automaticamente. Para misturas asfálticas: `termico: true` +
tempMistura/tempRef/tempMolde/tauT/bT/bMu.

**Novo gráfico:** adicione um `<canvas id="gN">` em `template.html`, uma função
`gN(engine)` em graficos.js chamada por `desenhaGraficos`, e pronto (sem re-bundle
extra — `npm run build`).

**Nova fase/movimento:** altere apenas `MarshallEngine` (transições + duração);
`Cena` e o HUD reagem via `engine.fase`. Mantenha `_escolheDt()` conservador se a
nova fase tiver contato.

**Construção:** `npm run build` sempre após tocar em `src/` ou `template.html`;
depois `node test.mjs` (sanity do modelo) e, se mudou física, `node calib.mjs`.

## Gotchas conhecidos

1. **Passo fixo fora de contato:** `_escolheDt` volta a 2 ms em fases prescreitas
   (sobe/libera/vira/desce) — o tempo simulado corre mais devagar que o real em
   máquinas lentas. Não “corrija” acelerando: é o que mantém o rAF suave.
2. **Slowmo é multiplicativo** com o slider de velocidade (`Math.min` no laço),
   nunca substitui.
3. **Temperatura só ao soltar** (evento `change` do slider) — evitou reconstruir
   a cada tick durante o arraste.
4. **`Vs` depende de `e_ref`** (não de `e0`): mudar e_ref muda a **massa** do CP;
   mudar e0 muda só o ponto de partida da curva.
5. **ζ ≈ 0,97–0,995**: abaixo disso a compactação colapsa rápido demais; acima,
   o platô some (ratcheting inexiste).
