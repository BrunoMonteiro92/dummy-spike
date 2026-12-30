# Dummy Spike

![JavaScript](https://img.shields.io/badge/JavaScript-ES2020-F7DF1E?logo=javascript&logoColor=black)
![HTML5 Canvas](https://img.shields.io/badge/HTML5-Canvas%202D-E34F26?logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-663399?logo=css&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Box2D](https://img.shields.io/badge/F%C3%ADsica-Box2D%202.0.1-4B8BBE)
![Web Audio API](https://img.shields.io/badge/Web%20Audio%20API-som%20sintetizado-FF6F00)
![Gamepad API](https://img.shields.io/badge/Gamepad%20API-suportado-2E7D32)
![Node.js test runner](https://img.shields.io/badge/Testes-node%3Atest-5FA04E?logo=nodedotjs&logoColor=white)
![i18n](https://img.shields.io/badge/i18n-PT%20%7C%20EN%20%7C%20ES-0A7EA4)

Vôlei de bonecos de pano (ragdoll) para navegadores modernos, refeito a partir do `RV.swf`, um jogo em Flash.
A **física e as regras são as do jogo original**; gráficos, sons, música e interface foram refeitos do zero.

**Em resumo:**

- **Física original preservada:** a Box2DFlashAS3 2.0.1, o motor do jogo em Flash, foi traduzida de
  ActionScript 3 para JavaScript por um conversor próprio (`tools/as3tojs.mjs`). A simulação roda no
  mesmo passo fixo de 30 Hz, e o desenho é interpolado na taxa do monitor (60/120/144 Hz).
- **Tecnologias:** JavaScript puro em módulos ES (ES2020), sem framework; renderização em **Canvas 2D**,
  com o cenário estático numa camada própria; interface em **HTML/CSS**; som e música sintetizados
  com a **Web Audio API**; controles por teclado, toque e **Gamepad API**; progresso salvo em
  `localStorage`; build com **Vite 8** e `vite-plugin-singlefile`, que gera um único `index.html`;
  testes da simulação com o executor nativo do Node (`node:test`).
- **Idiomas:** interface em português, inglês e espanhol.
- **Plataformas:** Chrome, Edge, Firefox e Safari atuais, no desktop e no celular.

## Como rodar

```bash
npm install
npm run dev        # servidor de desenvolvimento (http://localhost:5173)
npm run build      # gera dist/index.html: um arquivo único, que abre direto do disco
npm test           # testes headless da simulação (node:test)
```

O `dist/index.html` não depende de nada externo: pode ser hospedado em qualquer lugar ou aberto com
duplo clique. Funciona em Chrome, Edge, Firefox e Safari atuais, no desktop e no celular.

## Controles

| Ação                | Jogador 1 (esquerda) | Jogador 2 (direita) |
| ------------------- | -------------------- | ------------------- |
| Mover               | ← →                  | A D                 |
| Pular               | ↑                    | W                   |
| Agachar / firmar    | ↓                    | S                   |
| Sacar               | Espaço               | R                   |

Contra o computador, `W A S D` + `R` também controlam o jogador 1. `P`/`Esc` pausa, `M` silencia,
`F` tela cheia. Gamepads funcionam (controle 1 = jogador 1). Em telas de toque aparecem botões na tela.

## Como a física foi preservada

1. **Decompilação.** O `RV.swf` é um carregador MochiCrypt: o jogo de verdade está no binário
   `mochicrypt.Payload`, cifrado com RC4 (chave nos últimos 16 bytes, só os primeiros 128 KiB) e
   comprimido com zlib. Depois de decifrado, o SWF interno foi decompilado com JPEXS FFDec.
2. **Identificação do motor.** O jogo usa a **Box2DFlashAS3 2.0.1**. Comparando o código decompilado
   com o histórico do projeto, a versão é exatamente a revisão `fe0592cd` (junho de 2008): tem a
   correção de `b2Body.DestroyShape` e ainda tem o bug `cp.shape2 = c.m_shape1` do
   `b2ContactManager`. Todas as constantes de `b2Settings` e a lista de métodos de cada classe batem.
   A única modificação do jogo é o campo `b2Body.e_bodytype`.
3. **Tradução fiel.** `tools/as3tojs.mjs` traduz o fonte ActionScript 3 dessa revisão para um módulo
   JavaScript (`src/physics/box2d.js`), emulando o que o JS não tem: `this` implícito, acesso a
   membros estáticos e a semântica de `int`/`uint`/`Boolean` (por exemplo `var mid:int = (a + b) / 2`
   trunca). AS3 e JS usam o mesmo `double` IEEE 754, então as contas são as mesmas.
4. **Mesmo laço de jogo.** O SWF rodava a 30 quadros/s e chamava `Step(1/28, 10)` uma vez por quadro
   (`1/200` durante a câmera lenta depois de um ponto). O novo jogo faz exatamente isso em passo
   fixo de 30 Hz, e só **interpola o desenho** entre os passos para ficar fluido em monitores de
   60/120/144 Hz. A ordem dentro do quadro é a original: `Step` → controles → regras → bonebreakers
   → IA → limite de velocidade da bola. Rodar a física a 60 Hz (`Step(1/56)` duas vezes) mudaria
   as trajetórias; por isso a imagem é que roda na taxa do monitor, não a simulação.
   O cenário estático fica numa camada própria (a câmera o move com `transform` de CSS), e a
   resolução interna tem um teto e cai sozinha se o aparelho não sustentar a taxa do monitor.
5. **Mesmos dados.** Ordem de criação dos corpos (isso decide a ordem dos contatos), tamanhos,
   densidades, atritos (0,5 / 0,51 identificam cada jogador), restituições, limites das juntas,
   impulsos de pulo/movimento/saque, IA, parâmetros dos 5 níveis, regras de toque, o "quebra-ossos"
   (massa 400, perseguição com rajadas de velocidade por nível, inclusive o `case 4` que cai no
   `case 5`) e até a peculiaridade de `standPlayer` colocar os dois pés em `x - 7`.
6. **Timers.** Os `flash.utils.Timer` (saque em 6 s, contagem de toques, câmera lenta de 2 s, IA,
   botões, vida do quebra-ossos) são emulados no relógio da simulação (`src/game/Timer.js`), em
   aritmética inteira, sem depender do relógio da máquina.

`npm test` roda partidas completas sem navegador e confere regras, determinismo e estabilidade.

### Diferenças intencionais (fora da física)

- Visual, áudio (sintetizado com Web Audio), música e interface novos.
- Interface em português, inglês e espanhol (`src/i18n.js`). O idioma vem do navegador e pode ser
  trocado no menu principal ou em Opções; a escolha fica salva.
- A torcida pula o tempo todo, cada pessoa no seu ritmo, e só se agita de verdade (pulos mais altos
  e rápidos, braços para cima) por alguns segundos depois de cada ponto.
- Nome, personagens e arte originais não foram reaproveitados.
- Pausar congela o jogo por completo (no original, a física parava mas os controles e a IA continuavam
  agindo durante a pausa).
- Um toque muito curto na tecla de saque, entre dois quadros, não se perde mais.
- Os botões de prêmio são desenhados exatamente do tamanho da sua hitbox (caixa de 6 × 70 px com
  quinas vivas). No original o desenho era uma placa bem maior que a área física, o que escondia
  onde a bola realmente batia. A física é a mesma: na face a bola volta reta; na quina, sai na diagonal.
- O progresso do torneio e as opções ficam salvos no navegador (`localStorage`). O placar on-line e
  os links do portal original foram removidos.

## Estrutura

| Arquivo                         | Origem no jogo original                      |
| ------------------------------- | -------------------------------------------- |
| `src/physics/box2d.js`          | Box2DFlashAS3 2.0.1 (gerado, não editar)     |
| `src/game/Simulation.js`        | `world/world.as`, `game.as`, `MyContactListener.as` |
| `src/game/Ragdoll.js`           | `player/player.as`                           |
| `src/game/AI.js`                | `player/AI.as`                               |
| `src/game/Ball.js`              | `staff/ball.as`                              |
| `src/game/Arena.js`             | `staff/ground.as`, botões de `prizeButton.as`|
| `src/game/Bonebreaker.js`       | `staff/executer.as`, `staff/prizeButton.as`  |
| `src/game/levels.js`            | `world/playgameMenu.as`, `color_changer.as`  |
| `src/game/Input.js`             | `input/control.as` (+ toque e gamepad)       |
| `src/game/Timer.js`             | `flash.utils.Timer`                          |
| `src/render/*`, `src/audio/*`, `src/ui/*`, `index.html` | novos                |

Para regenerar o motor a partir do fonte AS3 da Box2DFlashAS3 (revisão `fe0592cd`, com o campo
`public var e_bodytype:uint = 0;` acrescentado em `b2Body`):

```bash
node tools/as3tojs.mjs caminho/para/Box2D src/physics/box2d.js
```

O `RV.swf` original não faz parte deste repositório: é um jogo de terceiros, protegido por direitos
autorais. Ele só é necessário para refazer a decompilação, não para rodar o jogo.

## Licenças

- Box2DFlashAS3 © 2006-2007 Erin Catto, licença zlib (aviso mantido em `src/physics/box2d.js`).
