# Documentação — Simulador Marshall 3D

Simulador interativo (no navegador) do ensaio Marshall de compactação por impacto
(ASTM D6926 / DNER-ME 043): um soquete de 4,5 kg cai livremente sobre um corpo de prova
e o compacta até o estado de projeto (~63,5 mm no molde 4").

🔗 **Demo online:** <https://simulador-marshall-3d.vercel.app/> — não precisa instalar nada.

## Comece por aqui

| Documento | Para quem | O que responde |
|---|---|---|
| [**Tutorial passo a passo**](tutorial.md) | qualquer pessoa | **Como usar**: captura real da interface em cada etapa, da escolha do material ao resultado final |
| [Uso rápido](uso/inicio-rapido.md) | quem quer rodar agora | instalar, abrir, primeiro ensaio, parâmetros que mais importam |
| [Parâmetros do ensaio](referencias/parametros.md) | técnico / aluno | tabela de todos os parâmetros da interface (molde, soquete, material) e seus valores padrão |
| [Modelo físico](referencias/modelo-fisico.md) | quem quer entender o cálculo | equações usadas: queda livre, contato, modelo constitutivo Cam-clay, Janssen, térmico — e as limitações |
| [Arquitetura](desenvolvimento/arquitetura.md) | desenvolvedor | estrutura do código, papéis dos módulos, como estender (novo material, novo gráfico) |

## Estrutura da pasta

```
docs/
├── README.md                  ← este índice
├── tutorial.md                ← tutorial visual (prints reais da UI via Playwright)
├── uso/
│   └── inicio-rapido.md
├── referencias/
│   ├── parametros.md
│   └── modelo-fisico.md
├── desenvolvimento/
│   └── arquitetura.md
└── images/                    ← capturas geradas por scripts/captura.mjs
    ├── 01-inicio-cbuq.png
    ├── 02-material-areia.png
    ├── 03-martelo-queda.png
    ├── 04-impacto-lento.png
    ├── 05-forca-golpe.png
    ├── 06-inversao-molde.png
    ├── 07-face2-compactando.png
    ├── 08-ensaio-concluido.png
    └── 09-curvas-finais.png
```

Para regenerar as imagens do tutorial: `node scripts/captura.mjs` (requer
`npm install` e `npm run build` antes). Cada imagem é recortada na região do passo e
recebe moldura vermelha, seta e rótulo desenhados sobre a página.

> **Aviso (disclaimer)**: o simulador reproduz apenas a **compactação por impacto**.
> Estabilidade Marshall e fluência são outro ensaio (prensa) e **não** estão incluídos.
> É um modelo de ensino — não substitui um ensaio de laboratório.
