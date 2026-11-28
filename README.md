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

## Estrutura

- `src/sim/`: simulação pura (mundo, pathfinding, colonos, tempo). Sem DOM.
- `src/render/`: câmera e desenho no canvas.
- `src/art/`: paleta e sprites procedurais (arte original).
- `src/ui/`: input touch e HUD.
- `.claude/skills/`: guias do projeto para o Claude.

## Deploy

Cada push dispara `.github/workflows/pages.yml`, que publica no GitHub Pages
(em Settings → Pages, escolha Source: GitHub Actions).
