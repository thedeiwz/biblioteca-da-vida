# Biblioteca da Vida

PWA pessoal para gestão de biblioteca particular: estante visual de lombadas, catálogo com busca inteligente, acompanhamento de progresso de leitura, sorteador anti-monotonia, curadoria com Barista IA, Nerd Stats e estúdio de Stories.

## Estrutura do Projeto

- [`index.html`](index.html) — Estrutura HTML da interface e modais.
- [`style.css`](style.css) — Estilos visuais (modo claro, modo noturno Torra Escura e responsivo mobile).
- [`app.js`](app.js) — Lógica do aplicativo, cache offline, integração com a API do Apps Script, gráficos Chart.js, câmera ISBN e gerador de Stories.
- [`sw.js`](sw.js) e [`manifest.json`](manifest.json) — Service Worker (network-first) e manifesto PWA.
- [`apps-script/`](apps-script/README.md) — Backend Google Apps Script sincronizado via `clasp` e GitHub Actions (`.github/workflows/deploy-gas.yml`).
