# Lustrei

App para diaristas autônomas: clientes marcam faxina pelo link da diarista, ela organiza a agenda, cobra por Pix (direto na conta dela, sem comissão) e paga uma assinatura mensal ao Lustrei.

**Modelo de receita:** assinatura de R$ 59/mês (configurável em `VITE_PLAN_PRICE`) com 14 dias grátis, cobrada pelo Asaas (Pix, boleto ou cartão). Se a mensalidade atrasar, o link público da diarista pausa até o pagamento.

## Como funciona

| Parte | Onde |
|---|---|
| Site de vendas, termos e privacidade | `/`, `/termos`, `/privacidade` |
| Login sem senha (código por e-mail) | `/entrar` |
| App da diarista: Hoje, Agenda, Clientes, Eu, Meus dados | `/diarista/*` |
| Página pública da diarista (cliente pede faxina, acompanha, paga o Pix e avalia) | `/<link-da-diarista>` |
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
2. Rode a migração: `supabase link --project-ref <ref> && supabase db push`, ou cole `supabase/migrations/20261221000000_init.sql` no SQL Editor.
3. **Authentication → Providers → Email:** ligado. **Authentication → Email Templates → Magic Link e Confirm signup:** troque o corpo dos dois para mostrar o código, por exemplo `Seu código do Lustrei: {{ .Token }}`.
4. **Authentication → URL Configuration:** Site URL = seu domínio (ex.: `https://lustrei.com.br`).
5. **Authentication → SMTP:** configure um SMTP próprio (Resend, Brevo, SES). O e-mail padrão do Supabase tem limite baixo de envios por hora e não serve para produção.
6. Copie a URL, a chave publicável (anon/publishable) e a chave secreta (service_role).

### 2. Asaas (cobrança da assinatura)
1. Abra a conta PJ no Asaas e conclua a verificação. Para testar, use antes uma conta do sandbox (`sandbox.asaas.com`).
2. Gere a chave de API (Integrações).
3. Crie o webhook (Integrações → Webhooks): URL `https://<seu-dominio>/api/asaas-webhook`, com um token de autenticação secreto, eventos de **Cobranças** (`PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`, `PAYMENT_CHARGEBACK_REQUESTED`) e de **Assinaturas** (`SUBSCRIPTION_DELETED`, `SUBSCRIPTION_INACTIVATED`).

### 3. Vercel (hospedagem)
1. Importe o repositório (o `vercel.json` já define build, rotas e cabeçalhos de segurança).
2. Em **Settings → Environment Variables**, preencha tudo do `.env.example`. As chaves `SUPABASE_SERVICE_ROLE_KEY`, `ASAAS_API_KEY` e `ASAAS_WEBHOOK_TOKEN` **nunca** levam o prefixo `VITE_`.
3. Ligue **Analytics** no projeto (contagem de visitas sem cookies).
4. Aponte o domínio. Se não for `lustrei.com.br`, troque também em `index.html` (canonical), `public/robots.txt` e `public/sitemap.xml`.

### 4. Teste antes de divulgar
1. Com `ASAAS_ENV=sandbox`: crie uma conta, complete o cadastro, peça uma faxina pelo seu link em outro celular, aceite, cobre, avalie.
2. Em Eu → Assinar: pague a fatura do sandbox e confira que o aviso "link pausado" some e o plano aparece em dia.
3. Troque para `ASAAS_ENV=production` com a chave de produção e refaça o webhook na conta de produção.

### 5. Jurídico
- Preencha `VITE_COMPANY_NAME`, `VITE_COMPANY_CNPJ` e `VITE_SUPPORT_EMAIL`: aparecem no rodapé, nos termos e na política de privacidade.
- Os textos de `/termos` e `/privacidade` são um ponto de partida sólido, mas peça a um advogado para revisar antes do lançamento.

## Segurança
- Cada diarista só lê e altera os próprios dados (Row Level Security em todas as tabelas).
- O cliente não tem conta: usa só funções públicas (`public_profile`, `create_booking_request`, `booking_status`, `submit_review`). O pedido é acompanhado por um código secreto guardado só no aparelho dele.
- A chave Pix e o celular da diarista só aparecem para o cliente depois que ela aceita o pedido.
- Os campos do plano (`plan_status`, `paid_until`…) só mudam pelo servidor; o navegador não consegue alterá-los.
- Limites contra abuso: até 3 pedidos esperando por telefone e 30 pedidos por dia por diarista.

## Próximos passos sugeridos
- Aviso de pedido novo por e-mail ou push (hoje o app confere a cada 20 s quando está aberto).
- Lembrete automático para a diarista confirmar a faxina na véspera.
- Monitoramento de erros (Sentry) e painel interno de assinantes.
