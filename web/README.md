# PublicEye — Frontend

Interface web do PublicEye. Primeira tela: **intro com o ícone formado por partículas**
sobre fundo preto.

## Stack

- [Vite](https://vite.dev/) + React + TypeScript
- Canvas 2D puro para o efeito de partículas (sem dependências de gráficos)

## Como rodar

Requer o projeto Python instalado (veja o README da raiz) e `uv` no PATH.

```bash
npm install
npm run dev      # sobe a ponte Python + Vite (HMR)
npm run api      # opcional: rodar a ponte separada em 127.0.0.1:8765
npm run build    # typecheck (tsc -b) + build de produção em dist/
npm run preview  # serve o build de produção (também sobe a ponte)
npm run lint     # oxlint
```

Abra `http://localhost:5173/` (porta padrão do Vite).

O Vite faz proxy de `/api/*` para a ponte local (`vite.config.ts`) e inicia a
ponte automaticamente se ela ainda não estiver rodando (usa `.venv` do
projeto, ou `PUBLICEEYE_PYTHON` para escolher o interpretador). Se a porta
8765 já estiver ocupada pela ponte, ela é reaproveitada.

## Terminal

Depois de clicar na tela, o prompt `publiceye@osint:~$` é um terminal real:

- digite qualquer comando da CLI sem o prefixo `publiceye`: `scan example.com`,
  `cep 01310-100`, `coin bitcoin`, `fipe Fiat Uno --ano 2019`, `cache info`...
- `help` lista todos os comandos; `↑`/`↓` navegam no histórico.
- `cls` (ou `clear`, ou `Ctrl+L`) limpa a tela e volta ao menu de botões.
- clicar num botão do menu preenche o comando de exemplo no prompt.
- `--json` funciona; `-o/--output` é bloqueado na ponte (o navegador não tem
  acesso ao arquivo) — salve relatórios usando a CLI no sistema.

A ponte (`src/publiceye/server.py`, na raiz do projeto) usa só a stdlib:
escuta apenas em `127.0.0.1`, aceita origens locais, valida os argumentos e
executa `python -m publiceye <args>` sem shell.

## Tela inicial (partículas)

`src/components/ParticleEye.tsx`:

1. Carrega a imagem indicada (`public/publiceye.png`) num canvas offscreen.
2. Usa o **canal alfa** para extrair os pixels do glifo (o ícone é branco sobre
   transparente; o limiar `ALPHA_THRESHOLD` separa o glifo do brilho ao redor).
3. Cria uma partícula para cada ponto e as faz convergir do espalhamento até a
   silhueta, com leve oscilação, rastro e repulsão pelo cursor.
4. Respeita `prefers-reduced-motion` (partículas já nascem no alvo).

`src/App.tsx` orquestra a tela: dispara o CTA/título quando a montagem termina
(`onAssembled`) e trata o clique de entrada.

## Estrutura

```
src/
  App.tsx                 # tela inicial
  App.css                 # estilos da intro
  index.css               # reset / tema escuro global
  components/
    ParticleEye.tsx       # canvas de partículas
public/
  publiceye.png           # ícone usado no efeito
```

## Próximos passos

- Transição da intro para o shell da aplicação.
- Grafo de correlação e tabela de `findings` (ver roadmap do projeto).
