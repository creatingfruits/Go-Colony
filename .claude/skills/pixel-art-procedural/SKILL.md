---
name: pixel-art-procedural
description: Criação de pixel art em código para o Go Colony (tiles, colonos, árvores, itens, ícones de UI) sem editor gráfico. Use ao criar ou trocar qualquer arte do jogo.
---

# Pixel art procedural

## Princípios
- **Arte original.** Nunca copiar sprites de Going Deeper, RimWorld ou outros jogos.
- Tiles 16x16, personagens 16x16 ou 16x24. Paleta única e pequena (16 a 32 cores) definida em `src/data/palette.ts`; toda cor vem dela.
- Contorno escuro de 1px (cor da paleta, não preto puro), 3 a 4 tons por material (sombra, base, luz, brilho).
- Luz sempre vindo do canto superior esquerdo.

## Como produzir
- Sprites descritos como matrizes de caracteres (cada letra = cor da paleta) em `src/art/*.ts`, convertidos para atlas em tempo de carga via `OffscreenCanvas`.
- Variações de tile (grama, terra, pedra) geradas com ruído determinístico por posição, para evitar repetição visível.
- Autotiling de bordas (grama/terra/água) por máscara de vizinhos de 4 ou 8 bits.
- Colonos: corpo + cabelo + roupa em camadas, cores variadas por colono.
- Ícones de UI: 24x24, mesmo traço e paleta.

## Verificação
- Gerar uma *sprite sheet* de revisão (`npm run art:sheet`) e conferir por screenshot com Playwright antes de commitar.
- Checar legibilidade em zoom pequeno (sprite deve ser reconhecível em 50%).

## Arte final
- Os arquivos em `src/art/` são substituíveis por PNGs: manter a mesma interface (`getSprite(id)`).

## Atualização: arte vetorial (v2)
A arte agora é vetorial suave (paths, contornos, gradientes) em `src/art/`: `kit.ts` (helpers), `icons.ts` (itens/ferramentas), `buildings.ts`, `nature.ts` (árvores), `people.ts` (colonos/inimigos animados por frame), `terrain.ts` (terreno em chunks). Sprites estáticos são cacheados em SS=4; personagens são desenhados por frame com membros/ferramentas animados. O renderer usa `imageSmoothingEnabled = true`.
