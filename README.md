# Lar em Dia (nome provisório)

Protótipo de teste do app para diaristas: agenda, clientes, cobrança por Pix e link para o cliente marcar faxina em 4 toques.
Todos os dados são de exemplo. Nenhum pagamento real acontece.

## Rodar
```
npm install
npm run dev
```

## Publicar na Vercel
Framework: Vite · Build: `npm run build` · Saída: `dist`. O `vercel.json` já manda todas as rotas para o `index.html`.

## Rotas
- `/` início da demonstração
- `/diarista` app da diarista (Hoje, Agenda, Clientes, Eu)
- `/maria` link da diarista para o cliente
- `/guia` guia da marca
