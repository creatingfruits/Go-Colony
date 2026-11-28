---
name: canvas-mobile
description: Boas práticas de canvas/renderização 2D e input touch para o Go Colony no celular. Use ao mexer em câmera, zoom, desenho do mapa, sprites, performance, gestos ou UI mobile.
---

# Canvas e mobile

## Renderização
- Ajustar o canvas a `devicePixelRatio` (limitar a 2 para poupar bateria) e redimensionar em `resize`/`orientationchange`.
- `ctx.imageSmoothingEnabled = false` para pixel art nítido. Zoom em números inteiros ou com `image-rendering: pixelated`.
- Desenhar só os tiles visíveis (culling pela câmera). Mapa estático em chunks pré-renderizados em `OffscreenCanvas`, redesenhando só chunks alterados.
- Atlas de sprites único; evitar trocar de textura a cada tile.
- Nada de alocar objetos dentro do loop de render (reusar vetores/arrays).
- Loop com `requestAnimationFrame`; sim e render desacoplados.

## Input touch
- Pointer Events (`pointerdown/move/up`) com `touch-action: none` no canvas.
- Um dedo: selecionar/arrastar ordem. Dois dedos: pan e pinch-zoom. Diferenciar toque de arrasto com limiar (~8px).
- Alvos de toque com no mínimo 48px. Respeitar `safe-area-inset` (notch).
- Bloquear zoom da página e pull-to-refresh (`overscroll-behavior: none`).

## PWA
- `manifest.webmanifest` (orientação landscape, ícones) e service worker para offline.
- Testar em viewport de celular (ex.: 915x412) com Playwright.

## Performance
- Meta: 60 fps em celular médio. Medir com `performance.now()` e mostrar FPS em modo debug.
- Evitar `getImageData`, `shadowBlur` e filtros no canvas.
