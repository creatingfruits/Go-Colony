# Go Colony

Jogo mobile de gerenciamento de colônia (estilo RimWorld / Going Deeper), em TypeScript + Canvas 2D.
Roda no navegador do celular (PWA) e será empacotado como APK com Capacitor.

## Comandos

```
npm install
npm run dev        # servidor de desenvolvimento
npm test           # testes da simulação (Vitest)
npm run build      # typecheck + build em dist/
node scripts/screenshot.mjs   # screenshot mobile (requer build + `npm run preview -- --port 4173`)
```

Adicione `?debug=1` à URL para ver FPS e usar `window.__colony`; `?seed=123` muda o mapa.

## O que o jogo tem

- **Dia de ~2 min 40 s** (a 1x; 80 s a 2x e 40 s a 4x), com noite iluminada por tochas, fogueiras e forjas, e estações do ano.
- **Colonos de verdade**: fome, energia, humor e vida mudam o desempenho (cansados e famintos trabalham e andam mais devagar). Só dormem quando a energia zera e só acordam cheios; **café** recupera energia sem dormir.
- **Funções fixas e prioridades** por colono (10 funções, 9 tipos de trabalho com prioridade 1–3 ou desligado, e foco temporário).
- **Comandos diretos**: mande um colono específico guardar um item, levar materiais a uma obra, cortar/minerar/pescar/colher, construir, trabalhar numa bancada, equipar, usar um item, dormir ou ir até um ponto (substituindo ou entrando numa fila).
- **12 bancadas** (fogueira, bancada de trabalho, serraria, fornalha, forja, cozinha, moinho, tear, curtume, pedreiro, cervejaria, enfermaria), cada uma com suas receitas. Em cada bancada você cria produções: "Fazer N", "Manter N" ou "Sempre".
- **Cerca de 80 itens** e **85 receitas**, com várias formas de obter o mesmo item (lingotes com madeira, carvão ou carvão vegetal; flechas, tecido, comidas, cerveja…).
- **13 culturas**, pesca, minério de ferro e carvão, espólios de invasores.
- **Equipamentos com durabilidade**: ferramentas aceleram o trabalho; armas (clava, faca, lança, espada, arco com flechas); armaduras, elmos e escudos; roupas com calor (inverno) e beleza. Tudo se desgasta e quebra.
- **Construção**: 8 tipos de parede/porta/janela/cerca, 3 pisos, camas de 3 níveis, mesa, cadeira, baú, decoração e iluminação. Colonos levam os materiais até a obra; invasores quebram paredes.
- **Invasores** de 3 tipos (saqueador, arqueiro, bruto), esquadrão com ponto de encontro, novos colonos quando há camas, missão de campanha, estatísticas e log de eventos.
- Toque em qualquer coisa para ver propriedades e cancelar/demolir/redirecionar. Feedback visual em todas as ações.
- **Mapa grande e aberto** (192×160), com biomas, rios com vaus, montanhas e clareiras. A **mina** abre um subsolo separado (cavernas, minérios, cristais, monstros); a câmera mostra um andar por vez (botão ⬇️/⬆️).
- **Armazenamento**: zonas de estoque com filtro (tudo, comida, materiais, equipamentos) e **baús** com 12 pilhas. Baús perto de estoques guardam o que sobra no chão; baús no quarto do colono são o armário pessoal dele (comida, café, equipamentos). Toque num baú para ver, filtrar e retirar itens.
- **Vida selvagem e caça** (coelhos, cervos, javalis que revidam), carne e novas receitas, chuva e neve (chuva acelera as plantações), espantalho, eventos aleatórios (viajantes, meteoros, bandos de animais).
- **Invasões com aviso**: batedores avistados (direção + contagem), alerta vermelho com setas para inimigos fora da tela, vinheta pulsante, som e soldados convocados automaticamente.
- **Defesa de castelo**: paliçada, muralha ameada, portões (colonos passam, invasores quebram), torres de vigia (arqueiros atiram de cima, fora do corpo a corpo), posto avançado, espinhos e balista automática.
- **Militares**: alerta, postura (segurar/defender/perseguir), ponto de encontro removível, ronda com pontos próprios, patrulha de soldados ociosos e postos individuais.
- **Bolsas de carga** (couro, mochila, explorador): mais itens por viagem, exigem nível de Organização e ocupam o lugar da armadura.
- **Novos colonos**: atratividade da colônia, viajantes e refugiados que pedem abrigo e Quadro de recrutamento com campanhas por função.
- **Velocidades 1x/2x/4x** (1x = 30 ticks por segundo), plantações lentas (planeje áreas grandes), invasões espaçadas com 2 minutos de aviso, prioridades de trabalho que valem na hora e obras que tiram itens do caminho.
- **Móveis grandes**: camas (1×2), mesas, bancadas e estantes (2×1), moinho e fonte (2×2). Uma cadeira na frente da bancada dá +30% de velocidade. Ferramenta Demolir por área.
- **Território da colônia**: os colonos reconhecem onde fica a colônia (onde há mais construção, muros e torres), passeiam só dentro dos limites e voltam para casa quando estão longe e ociosos. O esquadrão se reúne no centro quando não há ponto marcado (botão 🏠 leva a câmera até lá).
- **Girar peças** (botão ↻ ou tecla R): camas, mesas e bancadas passam de 1×2 para 2×1. Ao arrastar, uma pré-visualização mostra em verde onde a peça cabe e em vermelho onde não. Bancadas, mesa, estante, camas, moinho e fonte têm arte própria.
- **Mina com regras**: ao ficar pronta, você escolhe quem pode descer (ninguém, só expedições militares, mineradores ou todos). **Expedições** levam soldados à mina em formação: linha de frente de corpo a corpo (os mais fortes primeiro), arqueiros e magos atrás, todos focando o mesmo inimigo; voltam sozinhos se a vida ou a comida baixarem e trazem o que acharem. A defesa contra invasões usa a mesma formação.
- **Magia**: o papel de **Mago** tem afinidade (fogo, gelo, tempestade, natureza, luz, sombra) com magias de ataque, controle, suporte e cura que aprende por nível, mana, meditação, Poção de mana e cajados (Mesa arcana). Linhagens raras: **necromante** (ergue mortos como esqueletos), **invocador** (lobo, espírito, golem) e **metamorfo** (vira animais e monstros com a vida e os golpes deles). Efeitos: gelo, queimadura, raízes, medo, lentidão, velocidade, benção, escudo, regeneração.
- **Animações por atividade**: carregar nos braços, mexer panela, serrar, tecer, forjar, plantar, comer, conversar.
- **Mundo vivo com aldeias**: mapa 4× maior (384×320 + subsolo) com até 10 aldeias de 6 culturas (militar, mercantil, agrícola, arcana, mineradora e caçadora), cada uma com construções reais (casas, campos, oficinas, torres, muralhas), aldeões, guardas e economia própria. Elas crescem sozinhas, em ritmo parecido com o do jogador: constroem, produzem, comem, ganham população e se equipam (couro → ferro → aço).
- **Aldeias vivas e bem formadas**: o terreno da aldeia é nivelado (montanhas e lagos dão lugar a terra e grama), cada porta é ligada à praça por ruas pavimentadas e os prédios de expansão só ficam se forem alcançáveis (teste automático em várias sementes). Os aldeões têm ofício e rotina por hora do dia: lavradores plantam e colhem de verdade, lenhadores derrubam árvores (a mata se renova) e levam a madeira ao depósito, mineiros quebram pedra, ferreiros, cozinheiros e artesãos trabalham nas bancadas, carregadores levam mercadorias, à noite todos dormem em casa e há festas na praça.
- **Mundo para explorar**: 14 lugares espalhados pelo mapa (santuário antigo, fonte termal, ruínas, cabana do eremita, acampamento abandonado, caravana destruída, covil de bandidos, círculo de pedras, árvore ancestral, viajante perdido), cada um com um efeito único; visitantes errantes (bardo, curandeiro, peregrino, erudito, contador de histórias, mascate), caravanas viajando entre aldeias, conversas, presentes, lições e fofocas entre colonos e aldeões (guardas hostis encaram), e acontecimentos (cometa, migração de animais, tempestade, epidemia, feira, saque de bandidos, colheita farta).
- **Terreno das aldeias**: cada aldeia reserva uma área ao redor (marcada em vermelho ao construir ou criar zonas). Não se constrói, planta, demole nem comanda nada ali; camas, bancadas, baús, torres e lavouras delas não são usáveis nem visíveis por dentro (o cartão só mostra a quem pertencem). Depois de prontas, as aldeias seguem se expandindo em subúrbios fora da muralha e a população visível acompanha o crescimento, mesmo sem ninguém por perto.
- **Diplomacia**: cada aldeia tem uma relação com a colônia (−100 a 100) e pode ser amigável, neutra ou hostil. Dá para comerciar (preços variam com cultura, relação e escassez), dar presentes, pedir ajuda, firmar aliança, declarar guerra e pedir paz, convidar cidadãos, enviar colonos e até lançar expedições militares (com chance de vitória). As aldeias também têm relações e guerras entre si.
- **Interações**: colonos descobrem aldeias "sem querer" (curiosidade, medo, encantamento, amizade ou desafio, conforme o temperamento e a cultura); aldeias mandam mensageiros com cartas (saudações, convites para festivais, pedidos de ajuda, propostas de aliança, advertências, ultimatos), caravanas com preços melhores, batedores que observam a colônia (e podem ser expulsos por soldados) e ajuda sem pedir nada quando a colônia passa fome; em guerra, o exército cerca a colônia, exige tributo e ataca ao fim do prazo.
- **Economia**: moedas, livro-caixa, entradas e saídas das últimas 24 h e parceiros comerciais (aba Economia na Colônia). Menu Aldeias: mapa-múndi, ficha de cada aldeia e comércio; ✉️ na barra de recursos para cartas.
- **Estoque e baús**: pinte uma zona de estoque por cima de baús e eles se vinculam sozinhos (seguindo o filtro da zona); botão 🗂️ Organizar no baú (junta pilhas e ordena), indicador de pilhas usadas no mapa e resumo de armazenamento na aba Estoque (baús, pilhas, tiles livres, itens soltos).
- **Colonos com vida própria**: comem sentados à mesa (de preferência acompanhados), no próprio quarto ou perto de outros (comer em pé e sozinho, havendo mesa, desanima); à noite os ociosos se reúnem perto de fogueiras, mesas e fontes; cada colono tem um traço de personalidade (comilão, frugal, dorminhoco, disposto, otimista, pessimista, esforçado, preguiçoso, sociável, durão) que altera fome, cansaço, humor, trabalho ou dano.
- **ℹ️ Informações**: botão ℹ️ nos menus de construção, estoque, baús, produção, cartões de inspeção e barra de recursos. Mostra o que o item/bancada faz, atributos, como conseguir (receitas, culturas, caça, mineração), para que serve e links para itens relacionados.
- **Áudio procedural** (sem arquivos): efeitos sonoros ligados aos eventos do jogo (com distância e andar), música que muda com dia/noite/estação/subsolo/invasão e sons ambientes (vento, chuva, pássaros, grilos, gotas).
- **Configurações** (Jogo → ⚙️): volumes (geral, música, efeitos, ambiente), qualidade gráfica, nível de partículas, nomes/barras/balões/clima, FPS, mensagens, vibração, intervalo do autosave, pausar com menus; e regras do jogo: invasões (desligadas/raras/normais/frequentes), fome e cansaço, crescimento das plantações, limite de colonos, convocação automática, viajantes e pausa na invasão.
- Salvamento automático em IndexedDB (versão 6; saves de versões anteriores não são compatíveis por causa do novo tamanho do mapa).

## Balanceamento

Os números foram calibrados com um simulador de combate headless (`src/sim/balance.sim.test.ts`, só roda com `BALANCE=1`; variáveis `BALANCE_SIZES`, `BALANCE_DAY`, `BALANCE_SOLDIERS`, `BALANCE_SEEDS`, `BALANCE_OUT`). Ele lança invasões contra soldados com cada nível de equipamento e contra magos de vários níveis e mede vitórias e mortes. Metas: sem equipamento a primeira invasão custa vidas, couro basta no início, ferro/aço são necessários mais tarde, e um mago vale cerca de um soldado (não mais). Invasores ganham vida/dano com o tempo (`raidScale`), o tamanho da invasão cresce com o tempo, a missão e a colônia, a armadura tem teto de 60%, linhagens raras de magia somam ~9% e ferro/aço/cajados custam mais material e tempo.

Simuladores extras: `src/sim/economy.sim.test.ts` (economia da colônia, `ECON=1`) e `src/sim/village.sim.test.ts` (`VBAL=siege|econ|hostility`: cercos de cada cultura contra esquadras de vários equipamentos, arbitragem de preços e ritmo de ultimatos). Resultados que guiaram os números: aldeias agrícolas e mercantis são fracas, mineradoras médias, arcanas e caçadoras perigosas em força total e militares as mais duras (cerco só depois do dia 10, ~1 a cada 12 dias por aldeia hostil); a aldeia nunca paga mais de 75% do que cobraria pelo mesmo item. Opções de jogo permitem deixar as aldeias pacíficas, normais ou belicosas. Atalhos no PC: espaço (pausa), 1/2/3 (velocidade), R (girar), V (aldeias), L (cartas), Esc.

## Estrutura

- `src/data/`: itens, receitas, estruturas, plantações, funções (somente dados).
- `src/sim/`: simulação pura (mundo, pathfinding, colonos, combate, bancadas, equipamentos, comandos). Sem DOM.
- `src/render/`: câmera, desenho no canvas e efeitos visuais (partículas, iluminação).
- `src/art/`: arte vetorial procedural (colonos animados, animais, construções, terreno em blocos).
- `src/ui/`: input touch, HUD, inspeção de objetos e ferramentas.
- `.claude/skills/`: guias do projeto para o Claude.

## Deploy

Cada push dispara `.github/workflows/pages.yml`, que publica no GitHub Pages
(em Settings → Pages, escolha Source: GitHub Actions).
