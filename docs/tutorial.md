# Tutorial passo a passo (com capturas reais anotadas)

Todas as imagens desta página foram tiradas **automaticamente** operando a interface
real do simulador (Playwright) — não são mockups. Em cada print, o ponto do passo está
destacado com **moldura vermelha, seta e rótulo**, e o resto da tela escurece
(máscara de foco), para não restar dúvida de onde olhar.

> 🔗 **Abra a demo online para acompanhar:** <https://simulador-marshall-3d.vercel.app/>

Sequência: abrir → escolher material → iniciar → seguir os ciclos de golpe →
pulso de força → inversão do molde → 2ª face → resultado final → curvas.

## 1. A página inicial

![Página inicial: CBUQ no padrão Marshall 4", fase Pronto, com as seis áreas numeradas](images/01-inicio-cbuq.png)

A interface tem **três colunas**. As caixas numeradas mostram onde fica cada coisa:

1. **Material + temperatura** — o select de material e (só no CBUQ) o slider de
   temperatura inicial da mistura.
2. **Molde e soquete** — preset *Marshall 4"* / *6"* / *Personalizado*, com diâmetro,
   altura-alvo, massa do martelo, altura de queda e golpes por face.
3. **Velocidade e ritmo** — multiplicador de tempo (0,01×–20×) e taxa de golpes (20–120 bpm).
4. **Iniciar / reiniciar** — o ensaio começa no ▶ e volta do zero no ↺.
5. **Cena 3D** — molde cilíndrico em corte, corpo de prova, soquete e guia;
   arraste para orbitar, role o mouse para dar zoom.
6. **Leituras e gráficos** — painel direito com todas as grandezas e os 4 gráficos.

A fase **“Pronto”** (topo da cena) significa que tudo está calibrado para começar.

## 2. Trocar de material

![Troca de material para Areia: caixa vermelha no select; parâmetros constitutivos em destaque tracejado](images/02-material-areia.png)

O select destacado muda o conjunto constitutivo **inteiro**:

- a **cor** do CP muda na cena (areia clara, argila avermelhada, CBUQ escura);
- aparecem/desaparecem campos: só o CBUQ tem **temperatura**;
- o ensaio é **reconstruído** automaticamente (volta a “Pronto”) — nada para perder.

O bloco tracejado são os **parâmetros constitutivos editáveis** (λ, κ, e₀, atrito…):
eles mudam junto com o material. Cada material tem λ calibrado para acertar a
altura-alvo no padrão 4" (75 golpes/face × 2 faces ⇒ ~63,5 mm).

## 3. O primeiro golpe: subida e queda livre

![Soquete no meio da queda livre, com o peso de 4,536 kg destacado](images/03-martelo-queda.png)

Depois de **▶ Iniciar ensaio**, cada ciclo eleva o soquete (fase *Elevando soquete*)
até **h_q = 457,2 mm** acima do corpo de prova e o **solta**. A caixa vermelha marca o
peso de 4,536 kg em queda livre: a velocidade cresce com g e chega ao impacto em
≈ 2,98 m/s (v = √(2·g·h_q)).

## 4. O impacto (câmera lenta automática)

![Impacto: o pé do soquete em contato com o CP, visto em 0,02×](images/04-impacto-lento.png)

Ao tocar o CP, a interface ativa a **câmera lenta automática** (0,02×) — a moldura
mostra o pé do soquete no contato. É o momento em que o soquete comprime o CP
(modelo Cam-clay 1D): parte da energia vira deformação plástica permanente
(recalque), parte rebate. No padrão, este instante dura vários segundos em tela;
aproveite para notar que as camadas superiores compactam mais que as inferiores.

## 5. O pulso de força do golpe

![Gráfico Força × tempo do golpe atual, em destaque](images/05-forca-golpe.png)

O gráfico **Força de contato × tempo** (g3) desenha, em tempo real, o pulso do golpe
atual: sobe até o **pico** (mostrado também em “Força de pico (último)”) e volta a zero
no assentamento. A largura do pulso é a duração do contato (poucos ms) — por isso a
câmera lenta existe.

## 6. No meio do ensaio: o molde vira

![Molde girando 180° (fase “Invertendo o CP”, 2,0 s)](images/06-inversao-molde.png)

Após **75 golpes** na primeira face, o molde é **invertido** sozinho — o destaque marca
o conjunto girando. A base, menos compactada, passa a receber os próximos golpes,
exatamente como no laboratório. O módulo `specimen.js` literalmente reverte a pilha de
camadas no meio da animação.

## 7. A segunda face

![Primeiro impacto da face 2: peso compactando e leitura “Face 2 / 2” em destaque](images/07-face2-compactando.png)

As próximas 75 golpes batem agora na face que era a base. As duas caixas mostram o
peso compactando e a leitura **Face = 2 / 2** no painel; repare que a altura continuou
caindo — ela já está perto do estado de projeto.

## 8. Ensaio concluído

![Ensaio completo: altura final, 150 golpes e fase final em destaque](images/08-ensaio-concluido.png)

Terminou: a fase muda para **“Ensaio concluído”** e o botão principal vira
**↻ Novo ensaio**. O destaque da imagem aponta as três leituras que fecham o ensaio.
Resultados típicos para o padrão 4":

| Grandeza | Valor esperado |
|---|---|
| Golpes totais | 150 (75 × 2) |
| Altura final | ≈ **63,5 mm** |
| Densidade aparente | ≈ 2 390–2 400 kg/m³ |
| Vazios finais (Va, CBUQ) | ≈ 4 % |
| Temperatura (CBUQ) | resfriou de 150 → ~141 °C durante o ensaio |

## 9. As curvas do ensaio inteiro

![Os quatro gráficos no fim do ensaio, numerados de 1 a 4](images/09-curvas-finais.png)

Leitura guiada dos gráficos (números na imagem):

1. **Altura × golpes (laranja) e densidade × golpes (azul)** — a curva clássica de
   compactação: quedas grandes nos primeiros golpes, platô no final (ratcheting +
   enrijecimento f(e)).
2. **Vazios × golpes** — descendo de e₀ (~0,30) até e_ref (~0,042) para CBUQ.
3. **Força × tempo** — o último pulso de contato do golpe atual (kN vs ms).
4. **Densidade por camada** — o efeito Janssen: a base recebeu tensão menor e ficou
   levemente menos densa que o topo.

## Dica: acelerar para acompanhar um ensaio inteiro

Durante o ensaio, os sliders **velocidade** (0,01×–20×) e **taxa de golpes** (20–120 bpm)
agem **ao vivo**. Para ver um ensaio inteiro em segundos: velocidade 20× + 120 bpm.
Para estudar o impacto, volte para 1× e deixe a câmera lenta ligada.

## Regenerar estas imagens

```bash
node scripts/captura.mjs   # requer npm install antes
```

O script sobe o preview em `localhost:3123`, opera a UI real, recorta cada passo e
desenha as anotações (moldura, seta, rótulo e máscara de foco) por cima da página,
reescrevendo `docs/images/*.png`.
