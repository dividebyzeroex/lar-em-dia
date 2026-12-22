-- Mensalidade por Pix: cada Pix pago vale um mês. O Stripe não renova Pix sozinho,
-- então cada pagamento é avulso. A tabela evita contar o mesmo Pix duas vezes.
create table public.pix_payments (
  session_id text primary key,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  payment_intent text,
  amount int not null,
  paid_until date not null,
  created_at timestamptz not null default now()
);
create index pix_payments_profile on public.pix_payments (profile_id);
alter table public.pix_payments enable row level security;
-- Sem políticas: só o servidor (chave secreta) lê e escreve.
