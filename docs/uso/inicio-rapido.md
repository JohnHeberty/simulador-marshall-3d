# Uso rápido

Do zero ao primeiro ensaio em ~2 minutos.

## 1. Obter o simulador

```bash
git clone <repo> marshall && cd marshall
npm install
npm run build
```

O build gera **um único arquivo**: `dist/index.html` (~680 KB, sem dependências de CDN).

## 2. Abrir

- **Demo online** (mais rápido, nada para instalar): <https://simulador-marshall-3d.vercel.app/>
- **Sem servidor**: duplo clique em `dist/index.html` (ou arraste para a janela do navegador).
- **Com preview local**: `npm start` → abre em `http://localhost:3000/`.
- **Publicado**: qualquer host estático serve `dist/` (ex.: Vercel, Netlify, GitHub Pages).

## 3. Rodar o primeiro ensaio (padrão Marshall 4")

1. A página já vem com **Mistura asfáltica (CBUQ)** selecionada e todos os parâmetros do
   padrão: molde 101,6 mm, martelo 4,536 kg, queda 457,2 mm, 75 golpes por face, 2 faces.
2. Clique **▶ Iniciar ensaio**.
3. Acompanhe na coluna da direita: altura do corpo de prova caindo golpe a golpe,
   densidade subindo, e os 4 gráficos atualizando em tempo real.
4. No fim: fase **“Ensaio concluído”**, altura ≈ **63,5 mm**, Va ≈ **4 %**.

## 4. O que mexer primeiro (de mais a menos importante)

| Controle | Efeito típico |
|---|---|
| **Material** (select no topo) | muda tudo (rigidez, vazios finais, cor). CBUQ ativa o campo de temperatura |
| **Temperatura inicial** (só CBUQ) | mais quente → mistura mais mole → mais compacta → Va menor |
| **Taxa de golpes** (bpm) | mais golpes/min → cada ciclo mais curto; a altura final muda pouco, a energia por unidade muda |
| **Velocidade da simulação** | só afina a visualização (0,01× a 20×), não o resultado |
| **Corte seccional / partículas** | visual puro: ver o interior do CP |

Para voltar ao padrão em um clique: **Restaurar padrão Marshall**.

## 5. Ler o resultado

- **Altura do CP** ≈ 63,5 mm (4") ou 95,3 mm (6") indica estado de projeto atingido.
- **Vv/Va final**: para CBUQ, ~4 % é o alvo típico de projeto.
- **Índice de vazios e**: quanto menor, mais denso.
- **Força de pico (último)** cai ao longo do ensaio — o material endurece.
- **Perfil por camada** (gráfico g4): mostra a densificação não uniforme (topo vs base).

> Simula apenas a **compactação por impacto**. Estabilidade e fluência Marshall são outro
> ensaio (prensa) — não estão incluídos aqui.

**Próximo passo** → [tutorial completo com capturas](../tutorial.md) ·
[parâmetros detalhados](../referencias/parametros.md)
