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

- Mapa procedural com floresta, água, montanhas e minério.
- Ordens de **cortar** e **minerar**, **zonas de estoque** e **fazendas** (cenoura, batata, trigo) com estações do ano.
- Colonos autônomos com profissões, fome, sono, humor, vida e transporte de itens.
- **Construção** (parede, cama, fornalha) e fundição de lingotes.
- **Invasores**, esquadrão militar com ponto de encontro, novos colonos quando há camas.
- **Missão** de campanha (entregar lingotes), estatísticas com gráficos e log de eventos.
- Salvamento automático em IndexedDB.

## Estrutura

- `src/sim/`: simulação pura (mundo, pathfinding, colonos, tempo). Sem DOM.
- `src/render/`: câmera e desenho no canvas.
- `src/art/`: paleta e sprites procedurais (arte original).
- `src/ui/`: input touch e HUD.
- `.claude/skills/`: guias do projeto para o Claude.

## Deploy

Cada push dispara `.github/workflows/pages.yml`, que publica no GitHub Pages
(em Settings → Pages, escolha Source: GitHub Actions).
