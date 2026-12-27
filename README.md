# Lustrei

Faxina por leilão: a cliente publica o pedido (tipo, dia, horário, bairro), as diaristas livres da cidade mandam um preço e a cliente escolhe por preço e reputação. A diarista organiza a agenda, cobra por Pix (direto na conta dela, sem comissão) e paga uma assinatura mensal ao Lustrei.

**Modelo de receita:** só a assinatura da diarista, R$ 59/mês (configurável em `VITE_PLAN_PRICE`) com 14 dias grátis, cobrada pelo Stripe (cartão, com portal para trocar o cartão e ver recibos). Indicação: a diarista indicada ganha 30 dias grátis e quem indicou ganha uma mensalidade de crédito quando a indicada paga a primeira. Sem comissão e sem cobrança da cliente. Se a mensalidade atrasar, os lances da diarista somem para as clientes e ela não consegue dar lance novo até pagar.

**Promoções** (painel → Crescer → Promoções; nascem desligadas, migração `20261227120000_promocoes.sql`):
- *Repasse:* a cada 3 clientes próprias passadas para uma amiga, novas no Lustrei e com faxina paga, 1 mês grátis. A equipe confere; no cartão, o crédito sai pelo cron `/api/garantia`.
- *Cliente indica cliente:* R$ 20 + R$ 20. A cliente paga `value - client_discount` e a equipe completa por Pix para a diarista.
- *Indique 5:* R$ 30 por colega na 2ª mensalidade, bônus de R$ 30 na 3ª e na 5ª.
- `promo_teto` limita as duas primeiras por mês (R$ 500).

**Regras do leilão:**
- Lances fechados: cada diarista vê só o próprio lance; a cliente vê todos, com nota, número de faxinas e última avaliação.
- Preço mínimo por tipo de faxina na tabela `service_types` (padrão R$ 150, pesada R$ 200, rápida R$ 100, pós-obra R$ 250, passar roupa R$ 80). A equipe muda pelo painel do Supabase; o banco recusa lance abaixo.
- No máximo 2 faxinas por semana (segunda a domingo) da mesma diarista para a mesma cliente (`max_per_client_week()`), por causa do risco de vínculo de empregada doméstica (LC 150/2015). Para clientes diferentes não há limite. Vale também para faxinas anotadas à mão (gatilho em `jobs`).
- A diarista só vê pedidos da cidade dela, dos serviços que faz, em dias que trabalha e ainda tem vaga. Telefone e endereço só aparecem para a escolhida.
- O pedido fica aberto até 24 h (ou até a meia-noite do dia da faxina, o que vier antes).

## Como funciona

| Parte | Onde |
|---|---|
| Site de vendas, termos e privacidade | `/`, `/termos`, `/privacidade` |
| Login sem senha (código por e-mail) | `/entrar` |
| Cliente pede faxina | `/pedir` |
| Cliente acompanha lances, escolhe, paga o Pix e avalia | `/pedido/<id>` |
| App da diarista: Hoje, Pedidos (lances), Agenda, Clientes, Eu | `/diarista/*` |
| Página de reputação da diarista | `/<endereco-da-diarista>` |
| Demonstração com dados de exemplo, sem servidor | `/demo` |
| Cobrança da assinatura, webhook de pagamento, exclusão de conta | `api/*` (funções da Vercel) |
| Banco, segurança (RLS) e funções públicas | `supabase/migrations/` |

Sem as variáveis do Supabase o site roda inteiro como demonstração (tudo fica no navegador).

## Rodar no computador
```
npm install
cp .env.example .env   # preencha ou deixe vazio para o modo demonstração
npm run dev
```
`npm run build` gera o site e confere os tipos do app e das funções `api/`.

## Colocar no ar (checklist)

### 1. Supabase (banco e login)
1. Crie um projeto em supabase.com (região São Paulo).
2. Rode as migrações: `supabase link --project-ref <ref> && supabase db push`, ou cole os arquivos de `supabase/migrations/` no SQL Editor, em ordem.
3. **Authentication → Providers → Email:** ligado. **Authentication → Email Templates → Magic Link e Confirm signup:** troque o corpo dos dois para mostrar o código, por exemplo `Seu código do Lustrei: {{ .Token }}`.
4. **Authentication → URL Configuration:** Site URL = seu domínio (ex.: `https://lustrei.com.br`).
5. **Authentication → SMTP:** configure um SMTP próprio (Resend, Brevo, SES). O e-mail padrão do Supabase tem limite baixo de envios por hora e não serve para produção.
6. Copie a URL, a chave publicável (anon/publishable) e a chave secreta (service_role).

### 2. Stripe (cobrança da assinatura)
1. Use a conta do Stripe da empresa. Teste primeiro com as chaves de teste (`sk_test_...`).
2. Rode `STRIPE_SECRET_KEY=sk_... node scripts/stripe-setup.mjs https://<seu-dominio>`. Ele cria o webhook (`/api/stripe-webhook`) e o portal da assinatura, e imprime `STRIPE_WEBHOOK_SECRET` e `STRIPE_PORTAL_CONFIG`.
3. Não precisa criar produto nem preço: o Checkout usa `VITE_PLAN_PRICE` em reais.
4. Indicação: o crédito de quem indicou é um saldo negativo no cliente do Stripe, que desconta sozinho da próxima fatura.

### 3. Vercel (hospedagem)
1. Importe o repositório (o `vercel.json` já define build, rotas e cabeçalhos de segurança).
2. Em **Settings → Environment Variables**, preencha tudo do `.env.example`. As chaves `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET` **nunca** levam o prefixo `VITE_`.
3. Ligue **Analytics** no projeto (contagem de visitas sem cookies).
4. Aponte o domínio. Se não for `lustrei.com.br`, troque também em `index.html` (canonical), `public/robots.txt` e `public/sitemap.xml`.

### 4. Teste antes de divulgar
1. Com a chave de teste do Stripe: crie uma conta de diarista com cidade, solicite uma faxina em `/pedir` em outro celular, responda com um preço, escolha a diarista como cliente, cobre, avalie.
2. Em Eu → Assinar: pague no Checkout com o cartão `4242 4242 4242 4242` e confira que o plano aparece em dia e o pagamento entra no histórico.
3. Falha na renovação: no Stripe, avance o relógio de teste (Test clocks) ou use o cartão `4000 0000 0000 0341`. O app mostra o aviso com "Pagar agora" e "Trocar cartão".
4. Indicação: abra `/indicacao/<endereço-da-diarista>` em outro aparelho, crie a conta, assine. Quem indicou ganha o crédito no histórico.
5. Troque para as chaves reais e rode o `stripe-setup.mjs` de novo com a chave real.

### 5. Jurídico
- Preencha `VITE_COMPANY_NAME`, `VITE_COMPANY_CNPJ` (CNPJ ou CPF), `VITE_COMPANY_ADDRESS` e `VITE_SUPPORT_EMAIL`: aparecem no rodapé, nos termos e na política de privacidade.
- Os textos de `/termos` e `/privacidade` são um ponto de partida sólido, mas peça a um advogado para revisar antes do lançamento.

## Segurança
- Cada diarista só lê e altera os próprios dados (Row Level Security em todas as tabelas).
- A cliente não tem conta: usa só funções públicas (`create_open_request`, `request_status`, `accept_bid`, `cancel_request`, `submit_review`, `public_profile`). O pedido é acompanhado por um código secreto guardado só no aparelho dela.
- A diarista dá lance só por funções (`pro_feed`, `place_bid`, `withdraw_bid`); a tabela `bids` não aceita escrita direta e cada uma lê só os próprios lances.
- A chave Pix e o celular da diarista só aparecem para a cliente depois que ela escolhe o lance; telefone e endereço da cliente, só para a diarista escolhida.
- Os campos do plano (`plan_status`, `paid_until`…) só mudam pelo servidor; o navegador não consegue alterá-los.
- Limites contra abuso: até 3 pedidos abertos por telefone e 300 pedidos por hora no total.

## Próximos passos sugeridos
- Aviso de pedido novo e de lance escolhido por e-mail, WhatsApp ou push (hoje o app confere a cada 20 s quando está aberto).
- Painel interno para mudar os preços mínimos e acompanhar pedidos sem lance.
- Lembrete automático para a diarista confirmar a faxina na véspera.
- Monitoramento de erros (Sentry) e painel interno de assinantes.
