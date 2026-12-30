// Painel: "Precisa de você", só o que está parado, com o WhatsApp já escrito para resolver.
import { publicOrigin } from "@/lib/host";
import { Check, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { TeamAlertItem, type TeamAlert } from "@/components/lar/AdminAi";
import { ReleaseButton, ReleasedNotice, whenText, type Released } from "@/components/lar/AdminAssign";
import { ClientNotice } from "@/components/lar/AdminClientNotice";
import { RequestAddress } from "@/components/lar/AdminContact";
import { Talk, TalkLegend } from "@/components/lar/AdminTalk";
import { NotifyPros } from "@/components/lar/AdminOps";
import { adminCall } from "@/lib/admin";
import { firstName, hour, todayKey } from "@/lib/model";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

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

const quietButton = "flex min-h-12 flex-auto items-center justify-center gap-2 rounded-[16px] border-2 border-foreground/70 bg-card px-4 text-center text-[17px] font-bold leading-tight";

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
    <button type="button" onClick={() => void callToday()} className={quietButton}>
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
    <button type="button" onClick={() => void contactProblem()} className={quietButton}>
      A diarista não conseguiu falar com {client}
    </button>
  );
  const already = (who: "diarista" | "cliente") => (
    <button type="button" onClick={() => void confirmFor(who)} className={quietButton}>
      <Check className="size-4 shrink-0" aria-hidden="true" /> {who === "diarista" ? pro : client} já confirmou comigo
    </button>
  );

  const toClient = (label: string) => (
    <Talk who="cliente" phone={item.client_phone} text={clientMessage(item)}>
      {label}
    </Talk>
  );
  const toPro = (label: string) =>
    item.pro_phone ? (
      <Talk who="diarista" phone={item.pro_phone} text={proMessage(item)}>
        {label}
      </Talk>
    ) : null;

  // Um ou dois botões à vista: o que resolve. O resto fica em "Outras opções".
  let main: ReactNode = null;
  let more: ReactNode = null;
  let note: ReactNode = null;
  if (item.kind === "sem_resposta") {
    if (item.direct) {
      const askPro = !item.declined && item.pro_phone;
      main = askPro ? toPro(`Cobrar ${pro}`) : toClient(`Falar com ${client}`);
      more = askPro ? toClient(`Falar com ${client}`) : null;
    } else {
      main = (
        <div className="w-full">
          <NotifyPros startOpen={false} row={{ id: item.request_id, date: item.date, start_time: item.start_time, neighborhood: item.neighborhood, city: item.city, service: item.service, direct_pro: null, answers: 0 }} />
        </div>
      );
      more = toClient(`Falar com ${client}`);
    }
  } else if (item.kind === "sem_escolha") {
    main = (
      <div className="w-full">
        <ClientNotice row={{ id: item.request_id, name: item.client_name, date: item.date, start_time: item.start_time, answers: item.answers }} />
      </div>
    );
  } else if (item.kind === "sem_endereco") {
    main = toClient(`Pedir para ${client}`);
    more = <RequestAddress row={{ id: item.request_id, name: item.client_name, address: item.address, neighborhood: item.neighborhood, status: "aceito" }} editable onSaved={onChanged} />;
  } else if (item.kind === "desistiu") {
    main = (
      <>
        {toClient(`Avisar ${client}`)}
        {today}
      </>
    );
    more = (
      <>
        {item.job_id && item.date > todayKey() ? (
          <ReleaseButton row={releaseRow(item)} pro={item.pro_name ?? ""} onReleased={(value) => onReleased(item, value)} />
        ) : (
          <p className="text-[16px] text-stone">Quando {client} escolher outro dia pelo link, o pedido reabre sozinho e chama as diaristas.</p>
        )}
        {item.job_id ? noContact : null}
      </>
    );
  } else if (item.kind === "avisar_cliente") {
    note = `O pedido já reabriu e as diaristas foram chamadas. ${client} não tem e-mail nem aviso no celular.`;
    main = (
      <>
        {toClient(`Avisar ${client}`)}
        <button type="button" onClick={() => void told()} className={quietButton}>
          <Check className="size-5 shrink-0" aria-hidden="true" /> Já avisei
        </button>
      </>
    );
  } else if (item.kind === "atrasada") {
    if (item.eta_at) note = `${pro} avisou que chega às ${hour(new Date(item.eta_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }))}.`;
    main = (
      <>
        {toPro(pro)}
        {toClient(client)}
      </>
    );
    more = (
      <>
        {today}
        <button type="button" onClick={() => void arrived()} className={quietButton}>
          <Check className="size-5 shrink-0" aria-hidden="true" /> {pro} já chegou
        </button>
      </>
    );
  } else {
    main = (
      <>
        {item.pro_ok ? null : toPro(`Cobrar ${pro}`)}
        {item.client_ok ? null : toClient(`Cobrar ${client}`)}
      </>
    );
    more = (
      <>
        {!item.pro_ok && item.pro_phone ? already("diarista") : null}
        {item.client_ok ? null : already("cliente")}
        {noContact}
      </>
    );
  }

  return (
    <li className={cn("flex flex-col gap-3 border-t-2 border-mist px-4 py-4 first:border-0", item.urgent && "bg-error-bg")}>
      <div>
        {item.urgent ? <p className="text-[15px] font-bold text-error-deep">Urgente</p> : null}
        <p className="text-[21px] font-bold leading-tight tracking-[-0.01em]">{title(item)}</p>
        <p className="mt-1 text-[16px] leading-snug text-stone">
          {item.service} {whenText(item.date, item.start_time)}
          {item.neighborhood ? `, ${item.neighborhood}` : ""}
          {item.kind === "sem_resposta" || item.kind === "sem_escolha" || item.kind === "atrasada" ? `. Parado ${waited(item.since)}` : ""}
        </p>
        {note ? <p className="mt-1 text-[16px] leading-snug">{note}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">{main}</div>
      {more ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-[16px] font-semibold underline decoration-2 underline-offset-[5px]">Outras opções</summary>
          <div className="flex flex-col gap-2 pt-1">{more}</div>
        </details>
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

  // Fica aberto o dia todo: atualiza sozinho junto com o resto do painel.
  useEffect(() => {
    void load();
  }, [load]);
  useAdminLive(load);

  const total = (items?.length ?? 0) + alerts.length;
  const known = items !== null;
  useEffect(() => {
    if (known) onCount?.(total);
  }, [known, total, onCount]);

  // O que é urgente vem antes dos recados da IA.
  const urgent = items?.some((item) => item.urgent) ?? false;
  const messages = alerts.length ? (
    <ul className="flex flex-col gap-3">
      {alerts.map((item) => (
        <TeamAlertItem key={item.id} item={item} onDone={() => void load()} />
      ))}
    </ul>
  ) : null;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="adm-pendente">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 id="adm-pendente" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">Precisa de você</h2>
          {items?.length ? <TalkLegend /> : null}
        </div>
        <button type="button" onClick={() => void load()} aria-label="Atualizar a lista" className="flex size-12 items-center justify-center rounded-full text-primary">
          <RefreshCw className="size-5" aria-hidden="true" />
        </button>
      </div>
      {error ? <p role="alert" className="text-[17px] font-bold text-error-deep">Não conseguimos carregar as pendências. {error}</p> : null}
      {released ? <ReleasedNotice row={releaseRow(released.item)} released={released.value} /> : null}
      {urgent ? null : messages}
      {items === null ? (
        error ? null : <p className="text-stone">Carregando…</p>
      ) : items.length === 0 ? (
        error || alerts.length ? null : (
          <p className="card-lar flex items-center gap-2 p-4 text-[17px] font-bold text-success-deep">
            <Check className="size-5 shrink-0" aria-hidden="true" /> Nada parado agora.
          </p>
        )
      ) : (
        <ul className="card-lar overflow-hidden">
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
      {urgent ? messages : null}
    </section>
  );
}
