# PublicEye — Frontend

Interface web do PublicEye. Primeira tela: **intro com o ícone formado por partículas**
sobre fundo preto.

## Stack

- [Vite](https://vite.dev/) + React + TypeScript
- Canvas 2D puro para o efeito de partículas (sem dependências de gráficos)

## Como rodar

```bash
npm install
npm run dev      # servidor de desenvolvimento (HMR)
npm run build    # typecheck (tsc -b) + build de produção em dist/
npm run preview  # serve o build de produção
npm run lint     # oxlint
```

Abra `http://localhost:5173/` (porta padrão do Vite).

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
