// Painel: "Precisa de você", só o que está parado, com o WhatsApp já escrito para resolver.
import { publicOrigin } from "@/lib/host";
import { AlertTriangle, Check, MessageCircle, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { TeamAlertItem, type TeamAlert } from "@/components/lar/AdminAi";
import { ReleaseButton, ReleasedNotice, whenText, type Released } from "@/components/lar/AdminAssign";
import { ClientNotice } from "@/components/lar/AdminClientNotice";
import { RequestAddress } from "@/components/lar/AdminContact";
import { NotifyPros } from "@/components/lar/AdminOps";
import { adminCall } from "@/lib/admin";
import { firstName, hour, todayKey, whatsappLink } from "@/lib/model";
import { cn } from "@/lib/utils";

interface Pending {
  kind: "sem_resposta" | "sem_escolha" | "sem_endereco" | "sem_confirmacao" | "desistiu" | "avisar_cliente" | "atrasada";
  request_id: string;
  job_id: string | null;
  since: string;
  answers: number;
  urgent: boolean;
  client_name: string;
  client_phone: string;
  client_path: string;
  pro_name: string | null;
  pro_phone: string | null;
  direct: boolean;
  declined: boolean;
  service: string;
  neighborhood: string;
  city: string;
  address: string;
  date: string;
  start_time: string;
  pro_ok: boolean | null;
  client_ok: boolean;
  /** A cliente já contou que a diarista não chegou. */
  waiting?: boolean | null;
  eta_at?: string | null;
  /** Ainda dá para chamar outra hoje, neste horário. */
  today_at?: string | null;
}

function waited(since: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(since).getTime()) / 60000));
  if (minutes < 60) return `há ${minutes} min`;
  if (minutes < 48 * 60) return `há ${Math.round(minutes / 60)} h`;
  return `há ${Math.round(minutes / 1440)} dias`;
}

function title(item: Pending): string {
  const client = firstName(item.client_name);
  const pro = firstName(item.pro_name ?? "") || "a diarista";
  switch (item.kind) {
    case "sem_resposta":
      if (item.declined) return `${pro} não pode ir. ${client} precisa abrir o pedido para as outras`;
      if (item.direct) return `${pro} ainda não respondeu para ${client}`;
      return `Nenhuma diarista respondeu para ${client}`;
    case "sem_escolha":
      return `${client} ainda não escolheu (${item.answers === 1 ? "1 proposta" : `${item.answers} propostas`})`;
    case "sem_endereco":
      return `Falta o endereço de ${client}`;
    case "desistiu":
      return `${pro} não vai mais. ${client} está sem diarista`;
    case "avisar_cliente":
      return `Conte para ${client}: ${pro} não vai mais`;
    case "atrasada":
      return item.waiting ? `${pro} não chegou na casa de ${client}` : `${pro} já chegou na casa de ${client}? Ninguém marcou`;
    default:
      if (item.pro_ok) return `Falta ${client} confirmar que vai estar em casa`;
      return item.client_ok ? `Falta ${pro} confirmar que vai` : `Falta ${pro} e ${client} confirmarem`;
  }
}

function clientMessage(item: Pending): string {
  const link = `${publicOrigin()}${item.client_path}`;
  const hello = `Oi, ${firstName(item.client_name)}! Aqui é do Lustrei.`;
  const when = whenText(item.date, item.start_time);
  const pro = firstName(item.pro_name ?? "") || "a diarista";
  switch (item.kind) {
    case "sem_resposta":
      return item.declined
        ? `${hello} ${pro} não pode ir ${when}. Toque aqui para abrir o seu pedido para outras diaristas: ${link}`
        : `${hello} Ainda estamos procurando diarista para a sua faxina ${when}. Você poderia fazer em outro dia ou horário? Assim fica mais fácil achar.`;
    case "sem_endereco":
      return `${hello} Falta o endereço da sua faxina com ${pro}, ${when}. Toque aqui e escreva a rua, o número e o apartamento: ${link}`;
    case "desistiu":
      return `${hello} ${pro} não vai conseguir fazer a sua faxina ${when}. Sentimos muito! Toque aqui para escolher outro dia e chamamos outras diaristas: ${link}`;
    case "atrasada":
      return `${hello} ${pro} já chegou para a sua faxina? Toque aqui para responder. Se não chegou, a gente ajuda a resolver: ${link}`;
    case "avisar_cliente":
      return `${hello} ${pro} não vai conseguir fazer a sua faxina ${when}. Sentimos muito! Seu pedido já está aberto de novo e estamos chamando outras diaristas. Acompanhe aqui: ${link}`;
    default:
      return `${hello} Sua faxina com ${pro} é ${when}. Toque aqui para confirmar que você vai estar em casa: ${link}`;
  }
}

function proMessage(item: Pending): string {
  const hello = `Oi, ${firstName(item.pro_name ?? "")}! Aqui é do Lustrei.`;
  const when = whenText(item.date, item.start_time);
  const client = firstName(item.client_name);
  if (item.kind === "atrasada") return `${hello} ${client} está esperando você para a faxina das ${hour(item.start_time)}. Já chegou? Toque aqui e marque, ou avise a que horas chega: ${publicOrigin()}/diarista/faxina/${item.job_id}`;
  return item.kind === "sem_resposta"
    ? `${hello} ${client} pediu faxina direto para você ${when}. Toque aqui para responder com o seu preço ou avisar que não pode: ${publicOrigin()}/diarista/pedido/${item.request_id}`
    : `${hello} Você confirma a faxina na casa de ${client} ${when}? Toque aqui e confirme: ${publicOrigin()}/diarista/faxina/${item.job_id}`;
}

const releaseRow = (item: Pending) => ({
  id: item.request_id,
  name: item.client_name,
  service: item.service,
  date: item.date,
  start_time: item.start_time,
  address: item.address,
  neighborhood: item.neighborhood,
});

function WhatsApp({ phone, text, children, quiet = false }: { phone: string; text: string; children: React.ReactNode; quiet?: boolean }) {
  return (
    <a
      href={whatsappLink(phone, text)}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-center text-[16px] font-extrabold",
        quiet ? "border-2 border-mist bg-card text-success-deep" : "bg-success text-primary-foreground",
      )}
    >
      <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> {children}
    </a>
  );
}

function Item({ item, onChanged, onReleased }: { item: Pending; onChanged: () => void; onReleased: (item: Pending, value: Released) => void }) {
  const client = firstName(item.client_name);
  const pro = firstName(item.pro_name ?? "");

  const confirmFor = async (who: "diarista" | "cliente") => {
    const name = who === "diarista" ? pro : client;
    if (!window.confirm(`${name} já confirmou com você? Vamos marcar como confirmado.`)) return;
    const result = await adminCall<boolean>("admin_confirm_job", { p_job: item.job_id, p_who: who });
    if (result.error) return void toast.error(result.error);
    toast.success(`${name}: confirmado`);
    onChanged();
  };
  const told = async () => {
    const result = await adminCall<boolean>("admin_client_told", { p_request: item.request_id });
    if (result.error) return void toast.error(result.error);
    toast.success(`${client}: aviso feito`);
    onChanged();
  };
  const arrived = async () => {
    if (!window.confirm(`${pro} já está na casa de ${client}?`)) return;
    const result = await adminCall<string>("admin_job_arrival", { p_request: item.request_id, p_action: "chegou" });
    if (result.error) return void toast.error(result.error);
    toast.success("Chegada marcada");
    onChanged();
  };
  const callToday = async () => {
    const text = `Chamar outra diarista para ${client} hoje, às ${hour(item.today_at ?? "")}? Combine antes com ${client}.${item.kind === "atrasada" ? ` A faxina sai da agenda de ${pro} e conta como falta.` : ""}`;
    if (!window.confirm(text)) return;
    const result = await adminCall<string>("admin_job_arrival", { p_request: item.request_id, p_action: "hoje" });
    if (result.error) return void toast.error(result.error);
    toast.success("Pronto. As diaristas livres hoje foram chamadas.");
    onChanged();
  };
  const today = item.today_at ? (
    <button type="button" onClick={() => void callToday()} className="flex min-h-12 items-center justify-center rounded-full border-2 border-primary bg-brand-pale px-4 text-[16px] font-extrabold text-brand-deep">
      Chamar outra para hoje, às {hour(item.today_at)}
    </button>
  ) : null;
  const contactProblem = async () => {
    if (!window.confirm(`A diarista não conseguiu falar com ${client}? O Lustrei manda o e-mail para ${client} confirmar o WhatsApp${item.kind === "desistiu" ? ", tira a falta da diarista e guarda o pedido" : ""}.`)) return;
    const result = await adminCall<string>("admin_contact_problem", { p_request: item.request_id });
    if (result.error) return void toast.error(result.error);
    toast.success(`Pronto. O sistema cuida do contato de ${client}.`);
    onChanged();
  };
  const noContact = (
    <button type="button" onClick={() => void contactProblem()} className="flex min-h-11 items-center justify-center gap-1 text-[15px] font-extrabold text-primary underline underline-offset-4">
      A diarista não conseguiu falar com {client}
    </button>
  );
  const already = (who: "diarista" | "cliente") => (
    <button type="button" onClick={() => void confirmFor(who)} className="flex min-h-11 items-center justify-center gap-1 text-[15px] font-extrabold text-primary underline underline-offset-4">
      <Check className="size-4 shrink-0" aria-hidden="true" /> {who === "diarista" ? pro : client} já confirmou comigo
    </button>
  );

  return (
    <li className={cn("card-lar flex flex-col gap-3 p-4", item.urgent && "border-2 border-error")}>
      <div>
        {item.urgent ? <span className="mb-1 inline-block rounded-xl bg-error-bg px-3 py-1 text-[13px] font-extrabold text-error-deep">Urgente</span> : null}
        <p className="text-[18px] font-extrabold leading-snug">{title(item)}</p>
        <p className="text-[15px] font-bold text-stone">
          {item.service} {whenText(item.date, item.start_time)}
          {item.neighborhood ? ` · ${item.neighborhood}` : ""}
          {item.kind === "sem_resposta" || item.kind === "sem_escolha" || item.kind === "atrasada" ? ` · ${waited(item.since)}` : ""}
        </p>
      </div>

      {item.kind === "sem_resposta" ? (
        <>
          {item.direct ? (
            item.declined || !item.pro_phone ? null : (
              <WhatsApp phone={item.pro_phone} text={proMessage(item)}>
                Cobrar {pro}
              </WhatsApp>
            )
          ) : (
            <NotifyPros
              startOpen={false}
              row={{ id: item.request_id, date: item.date, start_time: item.start_time, neighborhood: item.neighborhood, city: item.city, service: item.service, direct_pro: null, answers: 0 }}
            />
          )}
          <WhatsApp phone={item.client_phone} text={clientMessage(item)} quiet={!item.declined}>
            Falar com {client}
          </WhatsApp>
        </>
      ) : null}

      {item.kind === "sem_escolha" ? (
        <ClientNotice row={{ id: item.request_id, name: item.client_name, date: item.date, start_time: item.start_time, answers: item.answers }} />
      ) : null}

      {item.kind === "sem_endereco" ? (
        <>
          <WhatsApp phone={item.client_phone} text={clientMessage(item)}>
            Pedir o endereço para {client}
          </WhatsApp>
          <RequestAddress row={{ id: item.request_id, name: item.client_name, address: item.address, neighborhood: item.neighborhood, status: "aceito" }} editable onSaved={onChanged} />
        </>
      ) : null}

      {item.kind === "desistiu" ? (
        <>
          <WhatsApp phone={item.client_phone} text={clientMessage(item)}>
            Avisar {client}
          </WhatsApp>
          {item.job_id && item.date > todayKey() ? (
            <ReleaseButton row={releaseRow(item)} pro={item.pro_name ?? ""} onReleased={(value) => onReleased(item, value)} />
          ) : (
            <p className="text-[15px] font-bold text-stone">Quando {client} escolher outro dia pelo link, o pedido reabre sozinho e chama as diaristas.</p>
          )}
          {today}
          {item.job_id ? noContact : null}
        </>
      ) : null}

      {item.kind === "avisar_cliente" ? (
        <>
          <p className="text-[15px] font-bold text-stone">O pedido já reabriu e as diaristas foram chamadas. {client} não tem e-mail nem aviso no celular.</p>
          <WhatsApp phone={item.client_phone} text={clientMessage(item)}>
            Avisar {client}
          </WhatsApp>
          <button type="button" onClick={() => void told()} className="flex min-h-11 items-center justify-center gap-1 text-[15px] font-extrabold text-primary underline underline-offset-4">
            <Check className="size-4 shrink-0" aria-hidden="true" /> Já avisei {client}
          </button>
        </>
      ) : null}

      {item.kind === "atrasada" ? (
        <>
          {item.eta_at ? <p className="text-[15px] font-bold text-stone">{pro} avisou que chega às {hour(new Date(item.eta_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }))}.</p> : null}
          {item.pro_phone ? (
            <WhatsApp phone={item.pro_phone} text={proMessage(item)}>
              Falar com {pro} (diarista)
            </WhatsApp>
          ) : null}
          <WhatsApp phone={item.client_phone} text={clientMessage(item)} quiet>
            Falar com {client} (cliente)
          </WhatsApp>
          {today}
          <button type="button" onClick={() => void arrived()} className="flex min-h-11 items-center justify-center gap-1 text-[15px] font-extrabold text-primary underline underline-offset-4">
            <Check className="size-4 shrink-0" aria-hidden="true" /> {pro} já chegou
          </button>
        </>
      ) : null}

      {item.kind === "sem_confirmacao" ? (
        <>
          {!item.pro_ok && item.pro_phone ? (
            <div className="flex flex-col">
              <WhatsApp phone={item.pro_phone} text={proMessage(item)}>
                Cobrar {pro} (diarista)
              </WhatsApp>
              {already("diarista")}
            </div>
          ) : null}
          {!item.client_ok ? (
            <div className="flex flex-col">
              <WhatsApp phone={item.client_phone} text={clientMessage(item)} quiet={!item.pro_ok}>
                Cobrar {client} (cliente)
              </WhatsApp>
              {already("cliente")}
            </div>
          ) : null}
          {noContact}
        </>
      ) : null}
    </li>
  );
}

export function PendingAdmin({ onChanged, onCount }: { onChanged?: () => void; onCount?: (total: number) => void }) {
  const [items, setItems] = useState<Pending[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [released, setReleased] = useState<{ item: Pending; value: Released } | null>(null);
  /** Recados que a IA do WhatsApp passou. */
  const [alerts, setAlerts] = useState<TeamAlert[]>([]);

  const load = useCallback(async () => {
    const [result, team] = await Promise.all([adminCall<Pending[]>("admin_pending"), adminCall<TeamAlert[]>("admin_team_alerts")]);
    if (team.data) setAlerts(team.data);
    setError(result.error ?? team.error);
    if (result.data) setItems(result.data);
  }, []);

  // Fica aberto o dia todo: atualiza sozinho a cada 2 minutos e quando o painel volta para a frente.
  useEffect(() => {
    void load();
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = window.setInterval(refresh, 120_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  const total = (items?.length ?? 0) + alerts.length;
  const known = items !== null;
  useEffect(() => {
    if (known) onCount?.(total);
  }, [known, total, onCount]);

  return (
    <section className="flex flex-col gap-3" aria-labelledby="adm-pendente">
      <div className="flex items-center justify-between gap-2">
        <h2 id="adm-pendente" className="flex items-center gap-2 font-display text-[24px] font-extrabold">
          {total ? <AlertTriangle className="size-6 shrink-0 text-warning" aria-hidden="true" /> : null}
          Precisa de você{total ? ` (${total})` : ""}
        </h2>
        <button type="button" onClick={() => void load()} aria-label="Atualizar a lista" className="flex size-12 items-center justify-center rounded-full text-primary">
          <RefreshCw className="size-5" aria-hidden="true" />
        </button>
      </div>
      {error ? <p role="alert" className="text-[17px] font-bold text-error-deep">Não conseguimos carregar as pendências. {error}</p> : null}
      {released ? <ReleasedNotice row={releaseRow(released.item)} released={released.value} /> : null}
      {alerts.length ? (
        <ul className="flex flex-col gap-3">
          {alerts.map((item) => (
            <TeamAlertItem key={item.id} item={item} onDone={() => void load()} />
          ))}
        </ul>
      ) : null}
      {items === null ? (
        error ? null : <p className="text-stone">Carregando…</p>
      ) : items.length === 0 ? (
        error || alerts.length ? null : (
          <p className="card-lar flex items-center gap-2 p-4 text-[17px] font-bold text-success-deep">
            <Check className="size-5 shrink-0" aria-hidden="true" /> Nada parado agora.
          </p>
        )
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <Item
              key={`${item.kind}-${item.job_id ?? item.request_id}`}
              item={item}
              onChanged={() => {
                void load();
                onChanged?.();
              }}
              onReleased={(done, value) => {
                setReleased({ item: done, value });
                void load();
                onChanged?.();
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
