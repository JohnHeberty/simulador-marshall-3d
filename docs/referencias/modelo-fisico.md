# Modelo físico

O que o simulador calcula, equação por equação. É um **modelo de ensino**:
reproduz a macro-comportamento do ensaio Marshall (altura final, densidade, curva de
compactação), não a mecânica granular partícula a partícula.

Duas sub-estruturas trabalham juntas:

1. **O soquete/martelo** — corpo rígido em queda livre, com impacto resolvido por
   impulso (módulo `engine.js`).
2. **O corpo de prova (CP)** — coluna de 10 camadas em série com lei constitutiva
   tipo Cam-clay 1D (edométrico) + atrito lateral de Janssen (módulo `specimen.js`).

---

## 1. Geometria e massa

```
A  = π·D²/4                      área da seção do molde
Af = π·(0,968·D)²/4              área do soquete (diâmetro 98,4 mm no molde de 101,6 — ASTM D6926)
Vs = A·h_alvo / (1 + e_ref)      volume de sólidos (FIXO durante o ensaio)
m  = Vs · Gs · ρ_w               massa do CP (ρ_w = 1000 kg/m³)
```

O volume de sólidos é constante — compactação só reduz o volume total de vazios.

## 2. Ciclos de golpe (máquina)

Máquina de estados por fase (`engine.js`):

```
pronto → sobe → cai → assenta → libera ─┬→ sobe (mesma face)
                                        └→ vira → desce → cai … (meio do ensaio, face++)
                                          … → fim (após golpesFace × faces)
```

| Fase | Comportamento |
|---|---|
| **sobe** | movimento prescrito suave `y(u) = u²(3−2u)`; duração = ciclo − t_queda − 0,1 s |
| **cai** | queda livre exata: solto na altura H + h_q; t_queda = √(2·h_q/g); v_impacto = √(2·g·h_q) |
| **assenta** | dinâmica real do contato até quietude (critério: 0,02 s parado + ciclo ≥ 60/bpm) |
| **libera** | 0,8 s separando soquete do CP |
| **vira** | 2,0 s; no meio, `face++` e `inverter()` (a matriz de camadas é reversa) |
| **desce** | 0,7 s reposicionando antes do próximo ciclo |

Cada golpe fechado registra no histórico: {n, H, ρ, e, T}, força de pico, velocidade de
impacto, energia trabalhada, recalque permanente, restituição efetiva, perda de energia
no impacto.

### Impacto soquete–soquete de base

Quando o martelo (massa m_M) atinge o pé do soquete (m_F = 0,4 kg), aplica-se um impulso
de contato com coeficiente de restituição:

```
r = 0,3 se v_rel > 0,05 m/s, senão 0          (acoplamento rígido a baixas velocidades)
ζ_c = −ln(r) / √(π² + ln² r)                  amortecimento crítico equivalente
c_c = 2·ζ_c·√(k_cp · (m_M + m_F))            amortecedor de contato (Hertz linearizado)
```

## 3. Corpo de prova — lei constitutiva Cam-clay 1D

O CP é dividido em N = 10 camadas em série. Cada camada i tem vazios

```
e_i = (A·h_i·N / Vs) − 1
```

e obedece à lei edométrica:

| Ramo | Condição | Lei |
|---|---|---|
| **Virgem** (plástico) | σ′_i ≥ σ′pc_i | dε = λ/(1+e) · d(ln σ′) |
| **Elasto-plástico** | σ′_i < σ′pc_i | dε = κ/(1+e) · d(ln(σ′ + s₀)) |

com `s₀ = sig0` (padrão 2×10⁴ Pa) — tensão de “assentamento” que dá rigidez finita para
σ′ → 0 e limita a recuperação elástica (sem piso arbitrário de tensão).

### Enrijecimento perto do empacotamento máximo

```
f(e) = max(0,02; ((e − e_min)/(e_ref − e_min))·(2 − t)),  e_min = 0,5·e_ref
c_i  = c_i,fundo · f(e_i)        → compressibilidade → 0 quando e → e_min
```

Isso impede e ≤ 0 (e evita ρ > Gs·ρ_w) e modela o endurecimento final da compactação.

### Pré-adensamento e ratcheting cíclico

Durante o carregamento, cada camada atualiza `σ′pc_i ← max(σ′pc_i, σ′_i)` (memória de
carregamento). Ao fim de cada golpe:

```
σ′pc_i ← ζ · σ′pc_i        (ζ ∈ 0,97…0,995, por material)
```

— parte do pré-adensamento ganho no golpe se perde por reorganização de grãos
(**ratcheting**), o que produz o padrão real de compactação: ganhos grandes nos primeiros
golpes, ganhos decrescentes depois (curva altura×golpe com inflexão).

### Atrito lateral (Janssen)

A tensão que a parede do molde retém atenua a carga com a profundidade:

```
σ′_i = σ′_topo · exp(−4·(k·μ)_wall · z_i / D)
```

(z_i = centro da camada; recalculado a cada mudança de geometria). Camadas mais profundas
recebem carga menor → compactam menos → perfil de densidade não uniforme (gráfico g4).

### Resolução numérica do contato

No `assenta`, o soquete aplica força `F = Af·σ′_topo − (c_v + c_c)·v_p` ao topo, onde
`c_v = Af·μ_material·f(T)/H` é a viscosidade interna do material. O encurtamento resultante
é obtido por iteração (Newton, ≤ 80 iterações) sobre a compliância global:

```
S = Σ h_i · c_i · g_i         (m/Pa),   dH = −S · dσ′_topo
```

com limitadores: |dσ′| ≤ 0,3·(σ′_topo + 0,1·s₀) por passo e dσ′ ≤ ds_max (evita que uma
camada elástica salte para o ramo virgem de um salto só). Piso de tensão σ′_floor = 1 Pa.

### Inversão do CP (meio do ensaio)

`inverter()` simplesmente reverte as vetores de alturas e pré-adensamentos
(hi.reverse(), pc.reverse()) — após a virada, a antiga base (menos compactada) fica no topo.

## 4. Efeito da temperatura (CBUQ apenas)

```
T(t)     = T_molde + (T₀ − T_molde)·e^(−t/τ_T)         resfriamento exponencial (τ_T = 900 s)
f_T      = exp(−b_T·(T − T_ref))    (limitado 0,1…30)   rigidez   — mais frio → mais rígido
f_μ      = exp(−b_μ·(T − T_ref))    (limitado 0,05…100) viscosidade
```

`T_ref` é **fixa** (150 °C para o CBUQ padrão): misturar mais frio que o referência
deixa o CP mais rígido durante todo o ensaio → maior Va final. Isso captura qualitativamente
o efeito de perder calor antes do acabamento da compactação.

## 5. Integração temporal e estabilidade

- Passo base **dt = 2 ms**; nas fases de contato, limitado por:
  `dt ≤ 0,05·√(m_ef/k_cp)` (oscilação elástica) e `dt ≤ 0,002·L/v` (swept-volume),
  com k_cp a rigidez tangente no topo (N/m) e L = Σ h_i·c_i.
- Quase-estático fora do contato: o estado é resolvido analiticamente
  (tensão do peso do pé distribuída pelas camadas), sem acumular erro.
- O laço avança no máximo 80 000 subpassos por quadro; o multiplicador de velocidade
  da UI escala o tempo simulado pedido por quadro (não o passo interno).

## 6. Calibração

`λ` de cada material foi buscado numericamente (`npm run calib`, busca binária com passo
de 1/60 s do navegador) para que o ensaio padrão (150 golpes, 4") termine em
**H ≈ 63,5 mm ± 1,4 mm**. Verificação: `npm run test` roda o ensaio completo por CLI
(para o CBUQ: 150 golpes, H final ≈ 63,47 mm, ρ ≈ 2400 kg/m³, T 150→141 °C).

## 7. Limitações (leia antes de ensinar)

| Aspecto | Status |
|---|---|
| Altura/densidade final, curva de compactação, perfil por camada | reproduzido com fidelidade de ordem grandeza |
| Estabilidade Marshall e fluência (prensa, 1 mm/min, 35 °C) | **NÃO simulado** — ensaio diferente |
| Mecânica granular real (rotação de grãos, segregação) | aproximada pelo ratcheting ζ + f(e) |
| Contato Hertziano real (area variável) | linearizado (af·σ′ + amortecedor) |
| Temperatura espacial (gradiente no CP) | média única (T(t) global) |
| Partículas na cena | **ilustrativas** (~1100 esferas animadas pela deformação da malha, sem física própria) |
| Valores de pico de força (kN) | ordem de grandeza plausível, não validados contra press transducers |

> Este simulador serve para **ensino conceitual** do fenômeno de compactação por impacto.
> Para projeto de mistura asfáltica, use laboratório (ASTM D6926 / DNER-ME 043) e softwares
> específicos (Hve, Marshall Analyzer, etc.).
