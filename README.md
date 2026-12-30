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

Vôlei de bonecos de teste com física ragdoll, feito para rodar direto no navegador.
Dois bonecos, uma bola, uma lança no lugar da rede e armadilhas nas paredes: vence quem fizer 10 pontos.

**Em resumo:**

- **Física ragdoll:** motor Box2D 2.0.1 em JavaScript, em passo fixo de 30 Hz e determinístico (a mesma
  partida com os mesmos comandos sempre termina igual). O desenho é interpolado entre os passos,
  então fica fluido em monitores de 60, 120 ou 144 Hz.
- **Tecnologias:** JavaScript puro em módulos ES (ES2020), sem framework; renderização em **Canvas 2D**,
  com o cenário estático numa camada própria; interface em **HTML/CSS**; som e música sintetizados
  com a **Web Audio API**; controles por teclado, toque e **Gamepad API**; progresso salvo em
  `localStorage`; build com **Vite 8** e `vite-plugin-singlefile`, que gera um único `index.html`;
  testes da simulação com o executor nativo do Node (`node:test`).
- **Modos:** torneio contra o computador em 5 níveis e partida local para 2 jogadores.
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
duplo clique.

## Como jogar

- A partida vai até **10 pontos**: faça a bola tocar o chão do lado do adversário.
- Cada lado pode tocar a bola no máximo **3 vezes** antes de mandá-la para o outro lado, e quem saca
  não pode tocar de novo logo em seguida. Segurar a bola por mais de 6 segundos no saque dá ponto
  para o adversário.
- Se a bola acertar o **botão na parede** do seu lado, um **quebra-ossos** cai da escotilha e persegue
  você até explodir. O botão tem quinas vivas: na face a bola volta reta, na quina sai na diagonal.
- No **torneio**, cada ponto marcado vale 100 × nível e cada ponto sofrido custa 25 × nível. Vencer
  um nível libera o próximo; o último já começa com um quebra-ossos em campo.

### Controles

| Ação                | Jogador 1 (esquerda) | Jogador 2 (direita) |
| ------------------- | -------------------- | ------------------- |
| Mover               | ← →                  | A D                 |
| Pular               | ↑                    | W                   |
| Agachar / firmar    | ↓                    | S                   |
| Sacar               | Espaço               | R                   |

Contra o computador, `W A S D` + `R` também controlam o jogador 1. `P`/`Esc` pausa, `M` silencia,
`F` tela cheia. Gamepads funcionam (controle 1 = jogador 1). Em telas de toque aparecem botões na tela.

## Destaques técnicos

- **Simulação separada do desenho.** `src/game` não toca no DOM: recebe comandos, avança um passo e
  emite eventos (toque, ponto, explosão, som). O renderizador e o áudio só reagem a esses eventos.
  Por isso a simulação roda sem navegador nos testes.
- **Passo fixo e interpolação.** A física avança sempre `Step(1/28, 10)` a 30 Hz (`1/200` durante a
  câmera lenta depois de um ponto). O renderizador guarda a posição de cada corpo antes do passo e
  desenha um ponto intermediário entre os dois últimos passos, na taxa do monitor.
- **Temporizadores determinísticos.** Saque, contagem de toques, câmera lenta, IA e armadilhas usam
  um relógio próprio da simulação (`src/game/Timer.js`), em aritmética inteira, sem depender do
  relógio da máquina.
- **Desempenho.** O cenário estático é pintado uma vez numa camada própria, e a câmera o move com
  `transform` de CSS. A vinheta é uma camada de CSS. A resolução interna tem um teto e cai sozinha
  se o aparelho não sustentar a taxa do monitor.
- **Visual.** Bonecos articulados com 12 juntas, rastro e brilho na bola, partículas, câmera lenta
  com zoom no ponto, placar de 7 segmentos e uma torcida animada que comemora cada ponto.
- **Áudio.** Todos os efeitos e as músicas do menu e da partida são sintetizados em tempo real com
  a Web Audio API, sem arquivos de som.
- **Internacionalização.** Os textos ficam em `src/i18n.js`. O idioma vem do navegador e pode ser
  trocado no menu principal ou em Opções; a escolha fica salva. Para acrescentar um idioma, basta
  incluir mais um bloco de textos (um teste confere que todos os idiomas têm as mesmas chaves).

`npm test` roda partidas completas sem navegador e confere regras, determinismo, estabilidade, a
colisão com os botões da parede e as traduções.

## Estrutura

| Caminho                    | Conteúdo                                                        |
| -------------------------- | --------------------------------------------------------------- |
| `src/physics/box2d.js`     | Box2D 2.0.1 em JavaScript (gerado, não editar)                  |
| `src/game/Simulation.js`   | Partida: regras, pontuação, contatos, câmera lenta, eventos     |
| `src/game/Ragdoll.js`      | Bonecos articulados: corpos, juntas, pulo, saque, movimento     |
| `src/game/AI.js`           | Adversário controlado pelo computador                           |
| `src/game/Ball.js`         | Bola e limites de velocidade                                    |
| `src/game/Arena.js`        | Paredes, teto, chão, lança e botões                             |
| `src/game/Bonebreaker.js`  | Quebra-ossos e armadilhas                                       |
| `src/game/levels.js`       | Parâmetros dos níveis do torneio e cores dos uniformes          |
| `src/game/Input.js`        | Teclado, toque e gamepad                                        |
| `src/game/Timer.js`        | Relógio e temporizadores da simulação                           |
| `src/game/Store.js`        | Progresso e opções salvos no `localStorage`                     |
| `src/render/`              | Renderizador em Canvas 2D, partículas, paleta e placar          |
| `src/audio/Audio.js`       | Efeitos e música sintetizados                                   |
| `src/ui/preview.js`        | Miniaturas dos bonecos na tela de opções                        |
| `src/i18n.js`              | Textos em português, inglês e espanhol                          |
| `src/main.js`, `index.html`, `src/style.css` | Menus, HUD e laço principal                   |
| `tests/`                   | Testes da simulação                                             |
| `tools/as3tojs.mjs`        | Conversor que gera `src/physics/box2d.js`                       |

### Regenerar o motor de física

`src/physics/box2d.js` é gerado a partir do fonte ActionScript 3 da Box2DFlashAS3 2.0.1 (revisão
`fe0592cd`, com o campo `public var e_bodytype:uint = 0;` acrescentado em `b2Body`). O conversor
emula o que o JavaScript não tem: `this` implícito, acesso a membros estáticos e a semântica de
`int`/`uint`/`Boolean` (por exemplo, `var mid:int = (a + b) / 2` trunca).

```bash
node tools/as3tojs.mjs caminho/para/Box2D src/physics/box2d.js
```

## Licenças

- Box2DFlashAS3 © 2006-2007 Erin Catto, licença zlib (aviso mantido em `src/physics/box2d.js`).
