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

- Mapa procedural com floresta, água, montanhas e minério, transições de terreno, decoração, ciclo de **dia e noite** com iluminação e estações.
- Ordens de **cortar** e **minerar**, **zonas de estoque** e **fazendas** (cenoura, batata, trigo).
- **Construção real**: o colono busca o material, leva até a obra e só então constrói. Colonos sem tarefa ajudam levando materiais.
- Cada alvo é reservado por um colono (ninguém trabalha duas vezes na mesma árvore/obra).
- Colonos com profissão, **habilidades que evoluem**, fome, sono (dormem à noite), humor, conversas, fuga quando feridos e balões de emoção.
- Feedback visual: árvores balançam, racham e caem; pedras racham e se despedaçam; partículas, textos flutuantes (+5 Madeira), barras de progresso e animações de ferramenta.
- **Toque em qualquer coisa** (item, árvore, pedra, obra, estrutura, plantação, zona, colono, invasor) para ver propriedades e cancelar/demolir/redirecionar.
- Invasores, esquadrão militar com ponto de encontro, novos colonos quando há camas, missão de campanha, estatísticas e log de eventos.
- Salvamento automático em IndexedDB.

## Estrutura

- `src/sim/`: simulação pura (mundo, pathfinding, colonos, tempo). Sem DOM.
- `src/render/`: câmera, desenho no canvas e efeitos visuais (partículas, iluminação).
- `src/art/`: paleta e sprites procedurais (arte original).
- `src/ui/`: input touch, HUD, inspeção de objetos e ferramentas.
- `.claude/skills/`: guias do projeto para o Claude.

## Deploy

Cada push dispara `.github/workflows/pages.yml`, que publica no GitHub Pages
(em Settings → Pages, escolha Source: GitHub Actions).
