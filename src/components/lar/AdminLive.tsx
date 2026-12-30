// Painel: o que cada visita está fazendo no site agora. Só números de visita, sem nome nem contato.
import { ArrowRight, ChevronLeft, Monitor, Smartphone, Waypoints } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { VisitFlow } from "@/components/lar/AdminVisitFlow";
import { fieldLabel } from "@/lib/gestures";
import { adminCall } from "@/lib/admin";
import { useAdminLive, useVisitNews } from "@/lib/adminLive";
import { cn } from "@/lib/utils";

interface Visit {
  id: string;
  n: number;
  started: string;
  last: string;
  origin: string;
  device: "celular" | "computador";
  contact: boolean;
  sent: boolean;
  steps: { s: string; at: string }[];
}
interface Live {
  now: string;
  total: number;
  online: number;
  contact: number;
  sent: number;
  /** Abriram uma tela e saíram sem nenhum gesto: fora das contas. */
  silent?: number;
  visits: Visit[];
}

const ORIGIN: Record<string, string> = { google: "do Google", redes: "das redes sociais", whatsapp: "do WhatsApp", muse: "do Muse", link: "de um link de divulgação", outro: "de outro site", direto: "direto" };
const STEP: Record<string, string> = {
  inicial: "Página inicial",
  pagina: "Página de bairro, serviço ou diarista",
  area_diarista: "Área da diarista",
  area_empresa: "Área de empresas",
  area_conta: "Tela de entrar",
  pedido_aberto: "Página do pedido",
  tipo: "Começou o pedido",
  detalhes: "Detalhes da casa",
  quando: "Escolha do dia",
  dados: "Dados de contato",
  enviado: "Enviou o pedido",
  livres_escolheu: "Escolheu diarista livre",
  livres_todas: "Pediu para todas as livres",
  express_abriu: "Abriu a express",
  express_dia: "Dia da express",
  express_reserva: "Preço fechado da express",
  express_reservou: "Pagou a reserva",
  express_contato: "Bairro da express",
  express_fechar: "Tela de fechar a express",
  express_chamou: "Chamou diaristas",
  express_aceitou: "Uma diarista aceitou",
  express_ninguem: "Ninguém aceitou ainda",
  express_fechou: "Fechou a express",
};
const labelOf = (id: string) => STEP[id] ?? (id.startsWith("campo_") ? fieldLabel(id) : id);
const PLACES = new Set(["inicial", "express_abriu", "area_conta", "pagina"]);
const GOOD = new Set(["express_reservou", "enviado", "express_fechou", "express_aceitou"]);

/** Perguntas seguidas viram um item só, e voltar para uma tela aparece como volta. */
function pathOf(steps: Visit["steps"]): { text: string; good: boolean }[] {
  const seen = new Set<string>();
  const path: { text: string; good: boolean }[] = [];
  let questions = 0;
  for (const { s } of steps) {
    if (s.startsWith("pergunta_")) {
      questions += 1;
      const text = questions === 1 ? "Respondeu 1 pergunta da casa" : `Respondeu ${questions} perguntas da casa`;
      if (questions > 1) path[path.length - 1] = { text, good: false };
      else path.push({ text, good: false });
      continue;
    }
    questions = 0;
    const label = labelOf(s);
    const again = seen.has(s) && PLACES.has(s);
    path.push({ text: again ? `Voltou: ${label.charAt(0).toLowerCase()}${label.slice(1)}` : label, good: GOOD.has(s) });
    seen.add(s);
  }
  return path;
}

const LIVE_MS = 2 * 60_000;
function ago(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `há ${Math.max(1, minutes)} min`;
  return `há ${Math.floor(minutes / 60)} h`;
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl bg-card p-3">
      <p className="text-[26px] font-extrabold leading-none">{value}</p>
      <p className="mt-1 text-[14px] font-bold text-stone">{label}</p>
    </div>
  );
}

function Head({ visit, idle }: { visit: Visit; idle: number }) {
  const live = idle < LIVE_MS;
  const Device = visit.device === "celular" ? Smartphone : Monitor;
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-[18px] font-extrabold">Visita {visit.n}</h3>
        <p className="flex items-center gap-1.5 text-[15px] font-semibold text-stone">
          <Device className="size-4 shrink-0" aria-hidden="true" />
          {visit.device === "celular" ? "Celular" : "Computador"}, veio {ORIGIN[visit.origin] ?? "de outro site"}
        </p>
      </div>
      <span className={cn("shrink-0 rounded-full px-3 py-1 text-[14px] font-extrabold", live ? "bg-success-bg text-success-deep" : "bg-mist text-stone")}>{live ? "Agora" : ago(idle)}</span>
    </div>
  );
}

/** Uma visita só, acompanhada ao vivo. */
function OneVisit({ picked, skew, onBack }: { picked: Visit; skew: number; onBack: () => void }) {
  const [, tick] = useState(0);
  // Os gestos só são buscados aqui, para a lista continuar leve.
  const [visit, setVisit] = useState(picked);
  const { id } = picked;
  const load = useCallback(async () => {
    const result = await adminCall<Pick<Visit, "last" | "contact" | "sent" | "steps"> | null>("admin_visit", { p_id: id });
    if (result.data) setVisit((old) => ({ ...old, ...result.data }));
  }, [id]);
  useEffect(() => void load(), [load]);
  useAdminLive(load);
  useVisitNews(load, true);
  useEffect(() => {
    const timer = window.setInterval(() => tick((value) => value + 1), 1_000);
    window.scrollTo({ top: 0, behavior: "instant" });
    return () => window.clearInterval(timer);
  }, []);
  const now = Date.now() + skew;
  const idle = now - Date.parse(visit.last);
  return (
    <section className="flex flex-col gap-4" aria-label={`Caminho da visita ${visit.n}`}>
      <button type="button" onClick={onBack} className="flex min-h-12 items-center gap-1 self-start pr-4 text-[17px] font-extrabold text-primary">
        <ChevronLeft className="size-6" aria-hidden="true" /> Todas as visitas
      </button>
      <div className="card-lar flex flex-col gap-4 p-4">
        <Head visit={visit} idle={idle} />
        <p className="text-[15px] font-semibold text-stone">Quanto mais larga a faixa, mais tempo na tela. Cada risco branco é um gesto, e o relógio ao lado conta desde que a tela abriu.</p>
        <VisitFlow steps={visit.steps} label={labelOf} now={now} live={idle < LIVE_MS} />
      </div>
    </section>
  );
}

export function LiveAdmin() {
  const [picked, setPicked] = useState<Visit | null>(null);
  const [data, setData] = useState<Live | null>(null);
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  // Diferença entre o relógio do banco e o deste aparelho.
  const [skew, setSkew] = useState(0);
  const [, tick] = useState(0);
  const load = useCallback(async () => {
    const result = await adminCall<Live>("admin_visits", { p_all: all });
    setError(result.error ?? "");
    if (!result.data) return;
    setData(result.data);
    setSkew(Date.parse(result.data.now) - Date.now());
  }, [all]);
  useEffect(() => void load(), [load]);
  useAdminLive(load);
  useVisitNews(load);
  // O "há 3 min" anda sozinho, e quem só está rolando a tela continua como "Agora".
  useEffect(() => {
    const timer = window.setInterval(() => {
      tick((value) => value + 1);
      if (document.visibilityState === "visible") void load();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (picked) return <OneVisit key={picked.id} picked={picked} skew={skew} onBack={() => setPicked(null)} />;
  const now = Date.now() + skew;
  const online = data?.visits.filter((visit) => now - Date.parse(visit.last) < LIVE_MS).length ?? 0;
  return (
    <section className="flex flex-col gap-4" aria-label="Ao vivo">
      <p className="text-[16px] font-semibold text-stone">As visitas de hoje, atualizadas na hora. Você vê o caminho, nunca quem é a pessoa nem o que ela escreveu.</p>
      <div className="flex gap-2" role="group" aria-label="Quais visitas mostrar">
        {[false, true].map((value) => (
          <button key={String(value)} type="button" aria-pressed={all === value} onClick={() => setAll(value)} className={cn("min-h-12 rounded-full px-5 text-[16px] font-extrabold", all === value ? "bg-primary text-primary-foreground" : "border-2 border-mist bg-card text-stone")}>
            {value ? "Todas" : "Clientes"}
          </button>
        ))}
      </div>
      {error ? <p role="alert" className="rounded-2xl bg-error-bg p-3 font-bold text-error-deep">{error}</p> : null}
      {data ? (
        <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Tile label="No site agora" value={online} />
            <Tile label="Visitas hoje" value={data.total} />
            <Tile label="Chegaram aos dados" value={data.contact} />
            <Tile label="Enviaram o pedido" value={data.sent} />
          </div>
          {data.silent ? (
            <p className="text-[15px] font-semibold text-stone">
              Fora da conta: {data.silent} {data.silent === 1 ? "visita que abriu a página e não fez" : "visitas que abriram a página e não fizeram"} nenhum gesto. Costumam ser robôs.
            </p>
          ) : null}
          {data.visits.length === 0 ? <p className="rounded-2xl bg-card p-4 font-semibold text-stone">Nenhuma visita hoje ainda. Este aparelho não conta, porque abre o painel.</p> : null}
          {data.visits.map((visit) => {
            const idle = now - Date.parse(visit.last);
            const path = pathOf(visit.steps);
            return (
              <article key={visit.id} className="card-lar flex flex-col gap-3 p-4">
                <Head visit={visit} idle={idle} />
                <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-[15px] font-bold">
                  {path.map((item, index) => (
                    <li key={index} className="flex items-center gap-1.5">
                      {index > 0 ? <ArrowRight className="size-4 shrink-0 text-stone" aria-hidden="true" /> : null}
                      <span className={cn("rounded-xl px-2.5 py-1", item.good ? "bg-success-bg text-success-deep" : index === path.length - 1 ? "bg-sol-tint" : "bg-mist/50")}>{item.text}</span>
                    </li>
                  ))}
                </ol>
                {visit.contact && !visit.sent && idle > 5 * 60_000 ? <p className="rounded-2xl bg-error-bg p-3 text-[15px] font-bold text-error-deep">Chegou aos dados e não enviou o pedido.</p> : null}
                <button type="button" onClick={() => setPicked(visit)} aria-label={`Ver o caminho da visita ${visit.n}`} className="flex min-h-12 items-center justify-center gap-2 rounded-[16px] border-2 border-mist px-5 text-[16px] font-extrabold text-primary">
                  <Waypoints className="size-5" aria-hidden="true" /> Ver o caminho
                </button>
              </article>
            );
          })}
        </>
      ) : null}
    </section>
  );
}
