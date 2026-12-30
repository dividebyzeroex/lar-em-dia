import { createFileRoute, notFound } from "@tanstack/react-router";
import { BarChart3, ClipboardList, LogOut, RefreshCw, Rocket, Settings, Sun, Users } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AiAdmin } from "@/components/lar/AdminAi";
import { BusinessAdmin, PricesAdmin } from "@/components/lar/AdminBusiness";
import { ChatRequestAdmin } from "@/components/lar/AdminChatRequest";
import { DayAdmin } from "@/components/lar/AdminDay";
import { FixedAdmin } from "@/components/lar/AdminFixed";
import { IdentityAdmin } from "@/components/lar/AdminIdentity";
import { PremiumAdmin } from "@/components/lar/AdminPremium";
import { AppPayAdmin } from "@/components/lar/AdminAppPay";
import { PayCompareAdmin } from "@/components/lar/AdminPayCompare";
import { FinanceAdmin } from "@/components/lar/AdminFinance";
import { PayTestAdmin } from "@/components/lar/AdminPayTest";
import { JobMailAdmin } from "@/components/lar/AdminJobMail";
import { ClientInvites, JobStats } from "@/components/lar/AdminJobs";
import { LaunchPanel } from "@/components/lar/AdminLaunch";
import { LiveAdmin } from "@/components/lar/AdminLive";
import { LinkBuilder } from "@/components/lar/AdminLinks";
import { LeadsAdmin } from "@/components/lar/AdminLeads";
import { SuggestedMessagesAdmin } from "@/components/lar/AdminMensagens";
import { NotesAdmin } from "@/components/lar/AdminRecados";
import { LoginChangesAdmin } from "@/components/lar/AdminLogin";
import { ClientsList, PinHelp, PlacesList, ProsList } from "@/components/lar/AdminLists";
import { NewClientPanel } from "@/components/lar/AdminNewClient";
import { ChannelsAdmin, GoalsAdmin, NumbersBar, type Metrics, type NumbersProps } from "@/components/lar/AdminNumbers";
import { PhoneBlocks, RequestsAdmin, ReviewsAdmin } from "@/components/lar/AdminOps";
import { NotifyAdmin, NotifyInvite } from "@/components/lar/AdminNotify";
import { OverviewAdmin } from "@/components/lar/AdminOverview";
import { PartnersAdmin } from "@/components/lar/AdminPartners";
import { NeighborhoodsAdmin } from "@/components/lar/AdminPlaces";
import { ReferencesAdmin } from "@/components/lar/AdminReferences";
import { PromosAdmin } from "@/components/lar/AdminPromos";
import { ReferralCashAdmin, RetentionAdmin } from "@/components/lar/AdminReferrals";
import { ReportsAdmin } from "@/components/lar/AdminReports";
import { SafetyAdmin } from "@/components/lar/AdminSafety";
import { AdminsAdmin, EmailAdmin, EmailLogAdmin, ExpressAdmin, NoticeAdmin, ServiceTypesAdmin, TrialAdmin } from "@/components/lar/AdminSettings";
import { AdminShell, useAdminPlace, type Area } from "@/components/lar/AdminShell";
import { ExpressList } from "@/components/lar/AdminExpress";
import { JourneyAdmin } from "@/components/lar/AdminJourney";
import { StepsAdmin } from "@/components/lar/AdminSteps";
import { markTeamDevice } from "@/lib/funnel";
import { PinAuth } from "@/components/lar/PinAuth";
import { Button } from "@/components/lar/ui";
import { adminCall } from "@/lib/admin";
import { useAdminLive, useAdminLiveDriver } from "@/lib/adminLive";
import { forgetAdminDevice, setPanelBadge, usePanelManifest } from "@/lib/adminPush";
import { panelHere } from "@/lib/host";
import { liveEnabled, supabase } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/admin")({
  beforeLoad: () => {
    if (!panelHere) throw notFound();
  },
  component: Admin,
});

type Access = { kind: "carregando" } | { kind: "entrar" } | { kind: "sem_acesso"; email: string } | { kind: "ok" };

function Admin() {
  useTitle("Painel do Lustrei");
  usePanelManifest();
  const [access, setAccess] = useState<Access>({ kind: "carregando" });

  const check = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    setAccess(data.session ? { kind: "ok" } : { kind: "entrar" });
  }, []);
  useEffect(() => {
    void check();
  }, [check]);

  const logout = useCallback(async () => {
    await forgetAdminDevice().catch(() => undefined);
    await supabase?.auth.signOut();
    setAccess({ kind: "entrar" });
  }, []);
  const denied = useCallback((email: string) => setAccess({ kind: "sem_acesso", email }), []);

  if (!liveEnabled) {
    return (
      <Plain>
        <p className="text-[18px]">O painel só funciona com o banco de dados ligado. Na demonstração não há números reais.</p>
      </Plain>
    );
  }
  if (access.kind === "ok") markTeamDevice();
  if (access.kind === "entrar") return <PinAuth audience="diarista" afterLogin="/admin" />;
  if (access.kind === "ok") return <Panel onLogout={() => void logout()} onDenied={denied} />;
  if (access.kind === "carregando") {
    return (
      <Plain>
        <p className="text-[18px] text-stone">Abrindo o painel…</p>
      </Plain>
    );
  }
  return (
    <Plain
      actions={
        <button type="button" onClick={() => void logout()} className="flex min-h-12 items-center gap-2 rounded-[16px] px-4 text-[16px] font-extrabold text-primary">
          <LogOut className="size-5" aria-hidden="true" /> Sair
        </button>
      }
    >
      <div className="card-lar flex flex-col gap-3 p-5">
        <h2 className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">Esta conta não é de administrador</h2>
        <p className="text-[17px]">
          Você entrou como <strong>{access.email}</strong>. Para liberar o painel, rode isto no editor SQL do Supabase:
        </p>
        <code className="block overflow-x-auto rounded-xl bg-night p-3 text-[14px] text-white">
          insert into public.admins (email) values ('{access.email.toLowerCase()}');
        </code>
        <Button full={false} icon={<RefreshCw className="size-5" aria-hidden="true" />} onClick={() => void check()}>
          Já liberei, carregar de novo
        </Button>
      </div>
    </Plain>
  );
}

function Plain({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[960px] flex-col gap-6 bg-background px-5 pb-16 pt-8">
      <header className="flex items-center justify-between gap-3">
        <div>
          <p className="font-display text-[22px] font-extrabold text-primary">Lustrei</p>
          <h1 className="font-display text-[32px] font-extrabold leading-tight">Painel</h1>
        </div>
        {actions}
      </header>
      {children}
    </main>
  );
}

/** Os números carregam à parte: se falharem, avisos de segurança e pedidos continuam no ar. */
function useNumbers(onDenied: (email: string) => void): NumbersProps {
  const [data, setData] = useState<Metrics | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(7);
  const round = useRef(0);

  // silent: a atualização automática não gira o botão nem mostra erro por uma falha de rede passageira.
  const load = useCallback(async (silent = false) => {
    if (!supabase) return;
    const mine = ++round.current;
    if (!silent) setLoading(true);
    const result = await supabase.rpc("admin_metrics", { p_days: days });
    if (mine !== round.current) return;
    setLoading(false);
    if (result.error?.message.includes("sem_acesso")) {
      const { data: session } = await supabase.auth.getSession();
      return onDenied(session.session?.user.email ?? "");
    }
    if (!silent || !result.error) setError(Boolean(result.error));
    if (!result.error) setData(result.data as Metrics);
  }, [days, onDenied]);
  useEffect(() => {
    void load();
  }, [load]);
  useAdminLive(() => load(true));

  return { data, error, loading, days, onDays: setDays, onRefresh: () => void load() };
}

/** Quantas coisas esperam você em cada área, para o menu. As telas abertas corrigem o número na hora. */
function useCounts() {
  const [day, setDay] = useState<number | null>(null);
  const [requests, setRequests] = useState(0);
  const load = useCallback(async () => {
    const [pending, team, open] = await Promise.all([
      adminCall<unknown[]>("admin_pending"),
      adminCall<unknown[]>("admin_team_alerts"),
      adminCall<unknown[]>("admin_requests", { p_filter: "abertos", p_query: "" }),
    ]);
    // Sem resposta, fica o último número certo.
    if (pending.data && team.data) setDay(pending.data.length + team.data.length);
    if (open.data) setRequests(open.data.length);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  // Atualiza junto com o resto do painel, inclusive quando chega um aviso no celular.
  useAdminLive(load);
  useEffect(() => {
    if (day !== null) setPanelBadge(day);
  }, [day]);
  return { day, setDay, requests, setRequests };
}

function Panel({ onLogout, onDenied }: { onLogout: () => void; onDenied: (email: string) => void }) {
  useAdminLiveDriver();
  const numbers = useNumbers(onDenied);
  const counts = useCounts();

  const areas: Area[] = [
    {
      id: "dia",
      label: "Meu dia",
      icon: Sun,
      count: counts.day ?? 0,
      topics: [
        {
          id: "hoje",
          label: "Meu dia",
          render: () => (
            <>
              <NotifyInvite />
              <DayAdmin action={<NewClientPanel />} onCount={counts.setDay} />
            </>
          ),
        },
        { id: "aovivo", label: "Ao vivo", about: "O que cada visita está fazendo no site agora", render: () => <LiveAdmin /> },
        { id: "pagar", label: "Pagar diaristas", about: "Ligar o pagamento pelo app e ver quem você precisa pagar", render: () => <AppPayAdmin /> },
        { id: "comparar", label: "Pagamento: ligado x desligado", about: "Quantos pedidos fecham com a chave em cada posição, e quem parou no pagamento", render: () => <PayCompareAdmin /> },
        { id: "financeiro", label: "Financeiro", about: "Quanto entrou, o que foi para as diaristas e o que ficou, direto do Stripe", render: () => <FinanceAdmin /> },
        { id: "testar", label: "Testar pagamento", about: "Pague R$ 1 no Pix ou no cartão para conferir se o Stripe está funcionando", render: () => <PayTestAdmin /> },
      ],
    },
    {
      id: "operar",
      label: "Pedidos",
      icon: ClipboardList,
      count: counts.requests,
      topics: [
        { id: "lista", label: "Lista de pedidos", render: () => <RequestsAdmin onOpenCount={counts.setRequests} /> },
        { id: "express", label: "Faxina express", render: () => <ExpressList /> },
        { id: "novo", label: "Pedir por uma cliente", render: () => <ChatRequestAdmin /> },
        { id: "fixas", label: "Diaristas fixas", render: () => <FixedAdmin /> },
        { id: "email", label: "E-mail das faxinas", render: () => <JobMailAdmin /> },
      ],
    },
    {
      id: "pessoas",
      label: "Pessoas",
      icon: Users,
      topics: [
        { id: "diaristas", label: "Diaristas", render: () => <ProsList /> },
        { id: "identidade", label: "Selo de identidade", render: () => <IdentityAdmin /> },
        { id: "premium", label: "Faxina premium", render: () => <PremiumAdmin /> },
        { id: "clientes", label: "Clientes", render: () => <ClientsList /> },
        { id: "login", label: "Trocas de celular", render: () => <LoginChangesAdmin /> },
        { id: "pin", label: "Esqueceu o PIN", render: () => <PinHelp /> },
        { id: "avaliacoes", label: "Avaliações", render: () => <ReviewsAdmin /> },
        { id: "referencias", label: "Referências de clientes antigas", render: () => <ReferencesAdmin /> },
        { id: "bloqueados", label: "Celulares bloqueados", render: () => <PhoneBlocks /> },
        { id: "denuncias", label: "Denúncias resolvidas", render: () => <ReportsAdmin solved /> },
      ],
    },
    {
      id: "crescer",
      label: "Crescer",
      icon: Rocket,
      index: true,
      topics: [
        { id: "mensagens", group: "Trazer diaristas", label: "Mensagens para as diaristas", about: "Textos prontos do Claude com o botão de WhatsApp de cada uma", render: () => <SuggestedMessagesAdmin /> },
        { id: "lancamento", group: "Trazer diaristas", label: "Lançamento por cidade", about: "Meta de diaristas e abertura de cada cidade", render: () => <LaunchPanel /> },
        { id: "leads", group: "Trazer clientes", label: "Leads de prospecção", about: "Quem o Muse abordou nas redes e quem virou pedido", render: () => <LeadsAdmin /> },
        { id: "recados", group: "Trazer clientes", label: "Recados com o Muse", about: "O que ele encontrou e o que você e o Claude responderam", render: () => <NotesAdmin /> },
        { id: "locais", group: "Trazer clientes", label: "Pedidos por local", about: "Cidades e bairros que mais pedem faxina", render: () => <PlacesList /> },
        { id: "permanencia", group: "Trazer diaristas", label: "Quanto tempo as diaristas ficam", about: "Meses pagos e custo por origem", render: () => <RetentionAdmin /> },
        { id: "promocoes", group: "Trazer clientes", label: "Promoções", about: "Ligar, teto do mês, Pix e meses grátis para dar", render: () => <PromosAdmin /> },
        { id: "premios", group: "Trazer diaristas", label: "Prêmios de indicação", about: "Pix para quem trouxe uma colega", render: () => <ReferralCashAdmin /> },
        { id: "convites", group: "Trazer diaristas", label: "Diaristas indicadas por clientes", about: "Quem as clientes trouxeram pelo convite", render: () => <ClientInvites /> },
        { id: "empresas", group: "Empresas", label: "Empresas e taxas", about: "Temporada, escritórios e imobiliárias", render: () => <BusinessAdmin /> },
        { id: "parceiros", group: "Empresas", label: "Empresas parceiras", about: "Condomínios e outras empresas que indicam", render: () => <PartnersAdmin /> },
        { id: "links", group: "Trazer clientes", label: "Link de divulgação", about: "Saiba de qual canal cada pessoa veio", render: () => <LinkBuilder /> },
        { id: "email", group: "Trazer clientes", label: "E-mail personalizado", about: "Escreva e mande um e-mail com a marca", render: () => <EmailAdmin /> },
      ],
    },
    {
      id: "resumo",
      label: "Números",
      icon: BarChart3,
      topics: [
        { id: "geral", label: "Visão geral", render: () => <OverviewAdmin days={numbers.days} onDays={numbers.onDays} /> },
        {
          id: "jornada",
          label: "Jornada da cliente",
          render: () => (
            <>
              <NumbersBar {...numbers} />
              <JourneyAdmin days={numbers.days} />
            </>
          ),
        },
        { id: "metas", label: "Metas", render: () => <GoalsAdmin {...numbers} /> },
        {
          id: "caminho",
          label: "Onde param no pedido",
          render: () => (
            <>
              <NumbersBar {...numbers} />
              <StepsAdmin days={numbers.days} />
            </>
          ),
        },
        { id: "faltas", label: "Faltas e pagamentos", render: () => <JobStats /> },
        { id: "canais", label: "De onde vieram", render: () => <ChannelsAdmin {...numbers} /> },
      ],
    },
    {
      id: "ajustes",
      label: "Ajustes",
      icon: Settings,
      index: true,
      topics: [
        { id: "servicos", group: "O que a cliente vê", label: "Serviços e preço mínimo", about: "O que a cliente pode pedir, a partir de quanto, e ligar ou desligar cada serviço", render: () => <ServiceTypesAdmin /> },
        { id: "bairros", group: "O que a cliente vê", label: "Cidades e bairros", about: "As cidades do Lustrei, os bairros de cada uma e as sugestões", render: () => <NeighborhoodsAdmin /> },
        { id: "express", group: "O que a cliente vê", label: "Faxina express", about: "Liga ou desliga o pedido rápido", render: () => <ExpressAdmin /> },
        { id: "teste", group: "Dinheiro", label: "Teste grátis das diaristas", about: "Quantos dias dura o teste", render: () => <TrialAdmin /> },
        { id: "precos", group: "Dinheiro", label: "Preços e taxas", about: "Plano e taxas cobradas pelo Lustrei", render: () => <PricesAdmin /> },
        { id: "aviso", group: "O que a cliente vê", label: "Aviso no site", about: "Faixa no alto das telas", render: () => <NoticeAdmin /> },
        { id: "ia", group: "Avisos e equipe", label: "IA do WhatsApp", about: "Chaves, modo de teste e o que ela fez", render: () => <AiAdmin /> },
        { id: "emails", group: "Avisos e equipe", label: "E-mails automáticos", about: "O que saiu e o que falhou", render: () => <EmailLogAdmin /> },
        { id: "avisos", group: "Avisos e equipe", label: "App e avisos no celular", about: "Instalar o painel e escolher o que chega neste aparelho", render: () => <NotifyAdmin /> },
        { id: "acesso", group: "Avisos e equipe", label: "Quem acessa o painel", about: "Administradores do Lustrei", render: () => <AdminsAdmin /> },
      ],
    },
  ];
  const { area, topic } = useAdminPlace(areas);

  return (
    <AdminShell
      areas={areas}
      area={area}
      topic={topic}
      onLogout={onLogout}
      alerts={
        <>
          <SafetyAdmin />
          <ReportsAdmin />
        </>
      }
    />
  );
}
