# Parâmetros do ensaio

Todos os parâmetros da interface, com valores padrão e o que cada um faz.
Os nomes das variáveis batem com o código (`src/main.js` → objeto `ui`, e
`src/materials.js`).

## Molde e martelo (coluna esquerda)

| Campo | id | Padrão (Marshall 4") | Marshall 6" | Faixa / regras | Papel no modelo |
|---|---|---|---|---|---|
| Padrão (preset) | `#presetD` | `m` (4") | `g` (6") | 4", 6", Personalizado | preenche D, altura-alvo, massa, queda e golpes/face |
| Diâmetro do molde **D** (mm) | `#D` | 101,6 | 152,4 | 40–400 | área A = πD²/4; área do soquete Af = π(0,968·D)²/4 (ASTM D6926); aparece na lei de Janssen |
| Altura-alvo **h** (mm) | `#hAlvo` | 63,5 | 95,3 | 10–400 | define o volume de sólidos Vs = A·h/(1+eRef) → massa do CP |
| Massa do martelo **m** (kg) | `#mMartelo` | 4,536 | 10,21 | >0, ≤100 | energia por golpe E = m·g·queda |
| Queda **h_q** (mm) | `#queda` | 457,2 | 457,2 | 10–2000 | velocidade de impacto v = √(2·g·h_q) ≈ 2,98 m/s |
| Golpes por face | `#golpesFace` | 75 | 112 | inteiro 1–1000 | nº de ciclos por face antes da inversão |
| Faces | `#faces` | 2 | 2 | 1 ou 2 | 2 faces ⇒ inversão do CP no meio do ensaio |

Predefinições: **Marshall 4"** = 101,6 mm · 63,5 mm · 4,536 kg · 457,2 mm · 75 golpes/face;
**Marshall 6"** = 152,4 mm · 95,3 mm · 10,21 kg · 457,2 mm · 112 golpes/face.
Qualquer alteração nestes campos reconstrói o ensaio (volta a “Pronto”).

## Simulação (ao vivo — não alteram o resultado final)

| Controle | id | Padrão | Faixa | Efeito |
|---|---|---|---|---|
| Velocidade | `#vel` | 1× | 10⁻²…10¹·³ ≈ 0,01×–20× | multiplica o tempo simulado por quadro |
| Taxa de golpes | `#bpm` | 60 | 20–120 | tempo de ciclo = 60/bpm s entre impactos consecutivos |
| Câmera lenta automática | `#slowmo` | ✔ | — | perto do impacto (folga < 3 cm) estica o tempo para 0,02× |
| Corte seccional | `#corte` | ✔ | — | recorta o molde ao meio (clipping plane) |
| Partículas | `#part` | ✔ | — | ~1100 esferas instanciadas ilustrando a granularidade |

Botões: **▶ Iniciar / ⏸ Pausar / ▶ Continuar** (`#btnIniciar`), **⏭ 1 golpe**
(`#btnPasso`), **↺ Reiniciar** (`#btnReset`), **Restaurar padrão Marshall** (`#btnPadrao`).

## Materiais pré-definidos (`src/materials.js`)

Modelo Cam-clay 1D — [ver equações em Modelo físico](modelo-fisico.md).

| Parâmetro | Significado | Areia (SP) | Silte (ML) | Argila (CL) | Brita (BGS) | CBUQ |
|---|---|---|---|---|---|---|
| Gs | densidade relativa dos sólidos | 2,65 | 2,68 | 2,70 | 2,72 | 2,50* |
| e₀ | vazios iniciais (solto) | 0,95 | 1,25 | 1,60 | 0,55 | 0,30* |
| e_ref | vazios de referência (define a massa) | 0,62 | 0,72 | 0,85 | 0,27 | 0,042* |
| λ | compressibilidade virgem (plástica) | 0,0221 | 0,0456 | 0,0851 | 0,0184 | 0,0306 |
| κ | compressibilidade elástica | 0,0055 | 0,0114 | 0,0213 | 0,0046 | 0,0046 |
| ζ | fração de pré-adensamento mantida por golpe (0–1) | 0,97 | 0,97 | 0,97 | 0,97 | 0,993 |
| restit | coef. de restituição do contato soquete–CP | 0,60 | 0,50 | 0,50 | 0,65 | 0,60 |
| μ | viscosidade do material (Pa·s) | 2×10³ | 8×10³ | 3×10⁴ | 3×10³ | 2×10⁴ |
| k·μ | atrito lateral parede–material (Janssen) | 0,28 | 0,30 | 0,35 | 0,22 | 0,20 |
| σ′pc0 | pré-adensamento inicial (Pa) | 10³ | 10³ | 10³ | 10³ | 10³ |
| térmico | enrijecimento com o resfriamento | — | — | — | — | ✔ |

\* Para CBUQ: “sólido” = agregado + ligante; e = Va/(1−Va), com Va ≈ 4 % no estado compactado.

**λ foi calibrado** (`npm run calib`) para que 150 golpes (75×2, padrão 4") levem a
altura a ≈ 63,5 mm.

### Campos editáveis na interface

Ao escolher um material, a interface exibe 9 campos constitutivos editáveis:
`Gs`, `e₀`, `e_ref`, `λ`, `κ`, `ζ`, `μ`, `k·μ` (wall) e `σ′pc0`.
Valores inválidos são ignorados (o campo fica marcado em vermelho).

### Temperatura (apenas CBUQ)

| Parâmetro | Padrão | Papel |
|---|---|---|
| T inicial da mistura (`#temp`) | 150 °C | ponto de partida da curva de resfriamento |
| tempRef | 150 °C | referência **fixa**: mais frio ⇒ mais rígido (maior Va) |
| tempMolde | 90 °C | temperatura ambiente do molde (assíntota do resfriamento) |
| τ_T | 900 s | constante de tempo de resfriamento |
| bT | 0,03 °C⁻¹ | sensibilidade da rigidez à temperatura |
| bMu | 0,05 °C⁻¹ | sensibilidade da viscosidade à temperatura |

O slider de temperatura só refaz o ensaio ao **soltar** (evento `change`).

## Leituras exibidas (coluna direita)

| Item | Definição |
|---|---|
| Fase | pronto → sobe → cai → assenta → libera → (vira/desce no meio) → fim |
| Golpe / Face | n° do golpe atual (0–total) e face atual (n/2) |
| Altura do CP | Σ h_i das 10 camadas (mm) |
| Densidade aparente | ρ = massa / (A·H) (kg/m³) |
| Índice de vazios e | A·H/Vs − 1 (para CBUQ: Vv = e/(1+e)) |
| Força de pico (último) | máximo de F no último impacto (kN) |
| Velocidade de impacto (teórica) | √(2·g·queda) (m/s) |
| Energia potencial (teórica) | m·g·queda (J) |
| Recalque no golpe | encurtamento permanente do último golpe (mm) |
| Temperatura | T(t) atual (CBUQ) |

**Gráficos:** g1 altura+densidade × golpes · g2 vazios × golpes ·
g3 força × tempo (ms) do golpe atual · g4 densidade por camada (topo→base).
