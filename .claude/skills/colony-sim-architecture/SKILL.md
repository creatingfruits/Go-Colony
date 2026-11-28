---
name: colony-sim-architecture
description: Regras de arquitetura para o Go Colony (colony sim estilo RimWorld/Going Deeper em TypeScript). Use ao criar ou alterar simulação, colonos, tarefas, zonas, fazendas, save/load ou qualquer lógica de jogo.
---

# Arquitetura da simulação

## Separação obrigatória
- `src/sim/`: lógica pura (mundo, colonos, tarefas, zonas, tempo). **Nunca** importa DOM, canvas ou PixiJS.
- `src/render/`: desenha o estado da simulação. Só lê, nunca altera.
- `src/ui/`: menus e input touch. Emite *comandos* para a simulação.
- `src/data/`: definições em dados, sem lógica: `items.ts`, `recipes.ts`, `structs.ts`, `crops.ts`, `defs.ts` (funções, habilidades, tipos de trabalho). **Conteúdo novo entra aqui primeiro** (item → receita → ícone em `art/sprites.ts`). Um teste valida que receitas só usam itens e bancadas existentes.
- `src/sim/`: `game.ts` (estado, loop, motor de tarefas), `craft.ts` (produções), `gear.ts` (equipamentos), `combat.ts` (invasores), `commands.ts` (ordens diretas), `needs.ts` (eficiência e humor), `common.ts` (calendário e constantes).

## Regras
- Tick fixo (ex.: 10 ticks/s). Velocidades 1x/2x/3x multiplicam ticks por frame, não o delta.
- RNG com seed (mulberry32). Nada de `Math.random()` na sim: tem que ser reproduzível em testes.
- Estado serializável (objetos simples, sem classes com referências circulares). Ids numéricos em vez de referências diretas.
- Grid em arrays tipados (`Uint8Array`) indexados por `y * largura + x`.
- Pathfinding A* com cache e limite de nós por tick; nunca recalcular tudo no mesmo frame.
- IA dos colonos: lista de tarefas ordenada por prioridade (necessidade crítica > ordem do jogador > trabalho por profissão). Cada tarefa é uma máquina de estados pequena.
- Ordens do jogador (cortar, minerar, plantar, estocar) viram `Job` no quadro de tarefas; colonos reivindicam jobs, ninguém é "empurrado".
- Save em IndexedDB com campo `version` e migrações.

## Testes
- Vitest para `src/sim`. Todo bug de sim ganha um teste que reproduz com seed fixa.
- Rodar `npm test` e `npm run typecheck` antes de cada commit.
