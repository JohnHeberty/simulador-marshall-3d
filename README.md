# Simulador 3D — Ensaio Marshall

Compactação de corpos de prova por impacto (ASTM D6926 / DNER-ME 043), em tempo real, no navegador.

🔗 **Demo online:** <https://simulador-marshall-3d.vercel.app/> — abre e usa direto no navegador, sem instalar nada.

**Documentação completa:** [`docs/`](docs/README.md) — tutorial passo a passo com capturas reais, guia de parâmetros, modelo físico e arquitetura.

## Uso local

Requer Node.js 18 ou superior.

```bash
npm install          # uma vez
npm run build        # gera dist/index.html (arquivo único, autocontido)
npm run preview      # serve dist/ em http://localhost:3000
npm test             # simulação completa do CBUQ no terminal (log por golpe)
node test.mjs areia|silte|argila|bgs|cbuq [golpesPorFace]
npm run calib        # calibra λ por material
```

O resultado é um único `dist/index.html` sem dependências externas (sem CDN): também abre direto no navegador.

## Como usar (pelo navegador)

1. **Abra** `dist/index.html` (duplo clique) ou o site publicado. A página tem três colunas:
   controles à esquerda, cena 3D no meio, leituras e gráficos à direita.
2. **Escolha o material** no topo da coluna esquerda. Para mistura asfáltica (CBUQ),
   aparece também a temperatura inicial da mistura (deslizador °C).
3. **Molde e martelo**: deixe *Padrão* em *Marshall 4"* (ou escolha *6"*, ou
   *Personalizado* para digitar diâmetro, altura, massa, queda e golpes por face).
4. **Pressione ▶ Iniciar ensaio.** O ensaio roda a ~60 golpes/min: o martelo sobe,
   cai e golpeia 75× cada face (o molde vira sozinho no meio) até completar 150 golpes.
   Use **⏭ 1 golpe** para avançar um de cada vez; **↺ Reiniciar** zera tudo.
5. **Câmera**: arraste para orbitar, role o mouse para dar zoom.
   - *Câmera lenta automática* deixa o impacto em 0,02× sozinha (marque/desmarque).
   - *Corte seccional* mostra metade do molde cortado; *partículas* liga os grãos.
6. **Siga o resultado** na coluna direita:
   - **Leituras**: altura final, densidade aparente, índice de vazios (ou Va), força de
     pico do último golpe, energia transferida, recalque, temperatura.
   - **Gráficos**: altura e densidade ao longo dos 150 golpes, vazios × golpes, curva
     força × tempo do golpe em curso, perfil de densidade camada a camada (topo → base).
7. **No fim**, a fase muda para *Ensaio concluído*; o botão vira *↻ Novo ensaio*.

**Interpretação rápida:** no padrão 4", o alvo é ~63,5 mm de altura; um Va final de
~4 % indica compactação próxima do estado de projeto. Alterar qualquer parâmetro
constitutivo (aba *Parâmetros constitutivos*) reinicia o ensaio automaticamente.

## Deploy manual na Vercel

Raiz do projeto = esta pasta (`marshall`). Configurações (já em `vercel.json`):

- Framework Preset: **Other**
- Install Command: `npm install`
- Build Command: `npm run build`
- Output Directory: `dist`

Opção 1 — CLI, a partir da pasta `marshall`:

```bash
npm i -g vercel
vercel          # preview
vercel --prod   # produção
```

Opção 2 — pelo site: suba a pasta para um repositório Git, em vercel.com clique em *Add New → Project*, importe o repositório, defina o *Root Directory* como a pasta `marshall` (se for subpasta) e confirme as configurações acima.

## Modelo físico

- **Martelo**: corpo rígido (`cannon-es`) em queda livre guiada, fase a fase
  (`pronto → sobe → cai → assenta → libera → vira → desce → fim`).
- **Corpo de prova**: coluna de 10 camadas em série com modelo constitutivo
  Cam-clay 1D (edométrico):
  - carregamento virgem/elástico: `dε = c·d ln σ′`, com `c = λ/(1+e)` ou `κ/(1+e)`;
  - atrito lateral tipo Janssen: `σ_i = σ_topo·exp(−4·k·μ·z_i/D)`;
  - viscosidade `μ` (força de contato) e, para misturas asfálticas (CBUQ),
    enrijecimento térmico conforme o molde esfria (Newton–Fourier).
- **Ratcheting cíclico**: parte do pré-adensamento é perdida a cada golpe
  (parâmetro `ζ`), reproduzindo a densificação progressiva do ensaio.
- **Inversão do CP** (2ª face) no meio do ensaio, como no procedimento real.

Os parâmetros `λ`, `κ` de cada material são calibrados (`calib.mjs`) para que
150 golpes atinjam a altura-alvo do padrão (4" → 63,5 mm). É um modelo de
ensino: não substitui ensaio de laboratório.

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/main.js` | interface, laço de animação, HUD |
| `src/engine.js` | máquina de estados do ensaio + física do martelo |
| `src/specimen.js` | corpo de prova (Cam-clay 1D em 10 camadas) |
| `src/materials.js` | materiais pré-definidos (editáveis na UI) |
| `src/cena.js` | cena Three.js (molde, partículas, corte seccional, inversão) |
| `src/graficos.js` | mini-gráficos em canvas 2D |
| `template.html` | layout da página (bundle injetado no placeholder `/*BUNDLE*/`) |
| `build.mjs` | empacota tudo em `dist/index.html` (esbuild) |
| `preview.mjs` | servidor estático local para `dist/` (porta 3000) |
| `vercel.json` | configuração de build, rotas e cabeçalhos |
| `test.mjs` / `calib.mjs` | simulação e calibração no terminal |

## Interface

- **Material**: 5 pré-definidos + todos os parâmetros constitutivos editáveis.
- **Molde e martelo**: padrões Marshall 4" / 6" ou personalizado (D, altura, massa, queda, golpes/face, faces).
- **Velocidade**: escala logarítmica (0,01× – 20×), câmera lenta automática no impacto, taxa de golpes ao vivo (20–120 bpm).
- **Visualização**: corte seccional do molde, 1100 partículas (agregados) com deformação por camada.
- **Leituras**: golpe/face, altura, densidade aparente, índice de vazios (ou Va), força de pico, velocidade de impacto, trabalho sobre o CP, recalque, temperatura.
- **Gráficos**: altura/densidade × golpes, vazios × golpes, força × tempo do golpe atual, perfil de densidade por camada.

## Limitações e calibração

- Modelo didático, calibrado para o Marshall padrão de 4": martelo de 4,536 kg, queda de 457,2 mm, 75 golpes por face (150 no total), CP de 101,6 mm de diâmetro e altura-alvo de 63,5 mm.
- Os parâmetros dos materiais são aproximados; não substituem ensaio de laboratório nem dosagem real.
- A **estabilidade e a fluência Marshall** (ruptura do CP por compressão diametral a 60 °C) são um ensaio distinto e **não são simuladas**; o simulador cobre apenas a compactação.
