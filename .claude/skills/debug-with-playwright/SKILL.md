---
name: debug-with-playwright
description: Fluxo de correção de bugs e verificação visual do Go Colony com Vitest e Playwright (Chromium já instalado). Use ao investigar bug, validar mudança de UI/gameplay ou gerar screenshots para o usuário.
---

# Depuração e verificação

## Fluxo de bug
1. Reproduzir: bug de lógica vira teste Vitest com seed fixa; bug visual vira script Playwright.
2. Achar a causa raiz (log do estado da sim, `?debug=1` mostra FPS, grid, ids e caminhos). Não mascarar o sintoma.
3. Corrigir com a menor mudança possível e manter o teste.
4. Rodar `npm run typecheck && npm test`.
5. Reportar ao usuário: causa, correção e como foi verificado.

## Playwright
- `require('playwright')` já funciona; `chromium.launch()` sem opções. **Não** rodar `playwright install`.
- Emular celular em landscape: viewport 915x412, `isMobile: true`, `hasTouch: true`. Para dispositivo nomeado, não definir `deviceScaleFactor`.
- Screenshots que o usuário vai ver: `deviceScaleFactor: 2`. Para uso interno: 1.
- Expor `window.__colony` em modo debug (avançar ticks, ler estado, forçar eventos) para testes determinísticos, sem esperar tempo real.
- Capturar `console.error` e `pageerror`; falhar o teste se aparecer algum.
- Suites de teste rodam com `--trace off`, a menos que seja para depurar uma falha.

## Checklist antes de dizer "pronto"
- Sem erros no console.
- Fluxo principal funciona com toque (arrastar, zoom, menus).
- Screenshot final conferido visualmente.
