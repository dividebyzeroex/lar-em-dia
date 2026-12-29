// Painel: a IA que atende o WhatsApp. Chave de acesso, o que ela fez e os recados que ela passou para a equipe.
import { Bot, Check, Copy, MessageCircle, Phone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { TEAM_SUBJECTS } from "../../../api/_guias";
import { adminCall, dateTimeBR } from "@/lib/admin";
import { firstName, whatsappLink } from "@/lib/model";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

const ADDRESS = "https://lustrei.com.br/mcp";
const HEADER = "X-Lustrei-Whatsapp";

// ---------- Recados para a equipe ----------

export interface TeamAlert {
  id: string;
  kind: string;
  urgent: boolean;
  test: boolean;
  name: string;
  phone: string;
  phone_checked: boolean;
  summary: string;
  request: { name: string; date: string; start_time: string } | null;
  created_at: string;
}

export function TeamAlertItem({ item, onDone }: { item: TeamAlert; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const done = async () => {
    setBusy(true);
    const result = await adminCall<boolean>("admin_team_alert_done", { p_id: item.id });
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    toast.success("Recado resolvido");
    onDone();
  };
  return (
    <li className={cn("card-lar flex flex-col gap-3 border-l-8 p-4", item.urgent ? "border-l-error" : "border-l-primary")}>
      <div>
        <p className="flex flex-wrap items-center gap-2 text-[14px] font-extrabold">
          <span className="flex items-center gap-1 rounded-xl bg-brand-pale px-2 py-0.5">
            <Bot className="size-4" aria-hidden="true" /> Recado da IA
          </span>
          {item.urgent ? <span className="rounded-xl bg-error px-2 py-0.5 text-primary-foreground">Urgente</span> : null}
          {item.test ? <span className="rounded-xl bg-mist px-2 py-0.5">Teste</span> : null}
          <span className="font-bold text-stone">{dateTimeBR(item.created_at)}</span>
        </p>
        <p className="mt-2 text-[19px] font-extrabold leading-tight">
          {TEAM_SUBJECTS[item.kind] ?? "Outro assunto"}
          {item.name ? `: ${item.name}` : ""}
        </p>
        <p className="mt-1 whitespace-pre-line text-[17px]">{item.summary}</p>
        {item.request ? (
          <p className="mt-1 text-[15px] text-stone">
            Pedido de {item.request.name}, dia {item.request.date.split("-").reverse().join("/")}, às {item.request.start_time.slice(0, 5)}
          </p>
        ) : null}
        <p className="mt-1 flex items-center gap-1 text-[15px] text-stone">
          <Phone className="size-4 shrink-0" aria-hidden="true" />
          {item.phone ? `${item.phone}${item.phone_checked ? "" : " (digitado na conversa: confira antes)"}` : "A IA não informou o WhatsApp"}
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {item.phone ? (
          <a
            href={whatsappLink(item.phone, `Oi${item.name ? `, ${firstName(item.name)}` : ""}! Aqui é da equipe do Lustrei. Recebi o seu recado e vou ajudar.`)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-success px-4 text-center text-[16px] font-extrabold text-primary-foreground"
          >
            <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> Responder
          </a>
        ) : null}
        <button type="button" disabled={busy} onClick={() => void done()} className="flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-mist bg-card px-4 text-[16px] font-extrabold text-success-deep disabled:opacity-50">
          <Check className="size-5 shrink-0" aria-hidden="true" /> Já resolvi
        </button>
      </div>
    </li>
  );
}

// ---------- Chave e registro ----------

interface AiKey {
  id: string;
  name: string;
  hint: string;
  test: boolean;
  created_at: string;
  last_used_at: string | null;
  calls_week: number;
}
interface AiCall {
  id: number;
  tool: string;
  ok: boolean | null;
  note: string;
  created_at: string;
  key: string;
  client: string | null;
}

const TOOL: Record<string, string> = {
  testar_conexao: "Testou a conexão",
  ver_servicos_e_precos: "Viu serviços e preços",
  buscar_diaristas: "Buscou diaristas",
  ver_meus_pedidos: "Viu os pedidos da pessoa",
  pedir_faxina: "Pedido de faxina",
  escolher_diarista: "Escolha da diarista",
  cancelar_pedido: "Cancelamento de pedido",
  corrigir_pedido: "Correção de e-mail ou endereço",
  cadastrar_cliente: "Cadastro de cliente",
  cadastrar_diarista: "Cadastro de diarista",
  avisar_equipe: "Recado para você",
};

/** A chave nasce aqui no navegador. Só o resumo dela vai para o banco. */
async function newKey(): Promise<{ key: string; hash: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const key = `lus_${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return { key, hash: [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("") };
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-[15px] font-extrabold text-stone">{label}</p>
      <div className="flex items-center gap-2 rounded-2xl border-2 border-mist bg-background p-2 pl-3">
        <code className="min-w-0 flex-1 break-all text-[15px] font-bold">{value}</code>
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard.writeText(value).then(
              () => toast.success("Copiado"),
              () => toast.error("Não deu para copiar. Selecione e copie."),
            )
          }
          className="flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-primary px-4 text-[15px] font-extrabold text-primary-foreground"
        >
          <Copy className="size-4" aria-hidden="true" /> Copiar
        </button>
      </div>
    </div>
  );
}

export function AiAdmin() {
  const [data, setData] = useState<{ keys: AiKey[]; calls: AiCall[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await adminCall<{ keys: AiKey[]; calls: AiCall[] }>("admin_mcp");
    setError(result.error);
    if (result.data) setData(result.data);
  }, []);
  useEffect(() => void load(), [load]);
  useAdminLive(load);

  const create = async () => {
    setBusy(true);
    const { key, hash } = await newKey();
    const result = await adminCall<string>("admin_mcp_create", { p_name: "IA do WhatsApp", p_hash: hash, p_hint: key.slice(-4) });
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    setFresh(key);
    void load();
  };

  const change = async (key: AiKey, action: "ligar" | "testar" | "desligar") => {
    const question =
      action === "ligar"
        ? "A IA vai fazer pedidos e cadastros de verdade. Você já testou a conversa?"
        : action === "desligar"
          ? "A chave para de funcionar na hora e não volta. Para usar de novo, crie outra. Desligar?"
          : null;
    if (question && !window.confirm(question)) return;
    const result = await adminCall<boolean>("admin_mcp_set", { p_id: key.id, p_action: action });
    if (result.error) return void toast.error(result.error);
    toast.success(action === "ligar" ? "A IA está valendo de verdade" : action === "testar" ? "A IA voltou para o modo de teste" : "Chave desligada");
    void load();
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="adm-ia">
      <h2 id="adm-ia" className="font-display text-[24px] font-extrabold">
        IA do WhatsApp
      </h2>
      <p className="text-[16px] text-stone">Deixa a IA que atende o WhatsApp ver preços, fazer pedidos e cadastros e mandar recados para você. Ela não mexe em dinheiro, PIN esquecido nem regras.</p>
      {error ? <p role="alert" className="text-[17px] font-bold text-error-deep">{error}</p> : null}

      {fresh ? (
        <div className="card-lar flex flex-col gap-3 border-2 border-primary p-4">
          <p className="text-[18px] font-extrabold">Copie a chave agora. Ela não aparece de novo.</p>
          <CopyRow label="Chave" value={fresh} />
          <p className="text-[16px]">Cole só no programa da IA, no campo de chave ou “Bearer token”. Não mande por mensagem para ninguém.</p>
          <button type="button" onClick={() => setFresh(null)} className="min-h-12 rounded-full border-2 border-mist bg-card text-[16px] font-extrabold">
            Já guardei
          </button>
        </div>
      ) : null}

      {data?.keys.map((key) => (
        <div key={key.id} className="card-lar flex flex-col gap-3 p-4">
          <div>
            <p className="flex flex-wrap items-center gap-2 text-[18px] font-extrabold">
              <Bot className="size-5 text-primary" aria-hidden="true" /> {key.name}
              <span className={cn("rounded-xl px-2 py-0.5 text-[14px]", key.test ? "bg-mist" : "bg-success-bg text-success-deep")}>{key.test ? "em teste" : "ligada"}</span>
            </p>
            <p className="mt-1 text-[15px] text-stone">
              Chave que termina em {key.hint}. {key.last_used_at ? `Último uso: ${dateTimeBR(key.last_used_at)}. ${key.calls_week} ações em 7 dias.` : "Ainda não foi usada."}
            </p>
            {key.test ? <p className="mt-1 text-[16px]">Em teste, ela mostra preços e pedidos de verdade, mas não cadastra, não pede e não cancela nada.</p> : null}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => void change(key, key.test ? "ligar" : "testar")}
              className={cn("min-h-12 rounded-full px-4 text-[16px] font-extrabold", key.test ? "bg-primary text-primary-foreground" : "border-2 border-mist bg-card")}
            >
              {key.test ? "Ligar de verdade" : "Voltar para teste"}
            </button>
            <button type="button" onClick={() => void change(key, "desligar")} className="min-h-12 rounded-full px-4 text-[16px] font-extrabold text-error">
              Desligar a chave
            </button>
          </div>
        </div>
      ))}

      {data && !fresh ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void create()}
          className={cn("min-h-12 rounded-full px-5 text-[17px] font-extrabold disabled:opacity-50", data.keys.length ? "border-2 border-mist bg-card text-primary" : "bg-primary text-primary-foreground")}
        >
          {data.keys.length ? "Criar outra chave" : "Criar a chave da IA"}
        </button>
      ) : null}

      <details className="card-lar p-4">
        <summary className="min-h-11 cursor-pointer text-[17px] font-extrabold">Como ligar no programa da IA</summary>
        <div className="mt-3 flex flex-col gap-3 text-[16px]">
          <CopyRow label="Endereço do servidor MCP" value={ADDRESS} />
          <CopyRow label="Cabeçalho com o WhatsApp de quem fala" value={HEADER} />
          <p>O valor desse cabeçalho precisa ser a variável do programa com o número de quem está conversando. Nunca um número fixo: todos veriam os pedidos da mesma pessoa.</p>
          <p>Para conferir, peça à IA para “testar a conexão” em duas conversas, com dois celulares. O final do número precisa mudar.</p>
        </div>
      </details>

      {data?.calls.length ? (
        <details className="card-lar p-4">
          <summary className="min-h-11 cursor-pointer text-[17px] font-extrabold">Últimas ações da IA</summary>
          <ul className="mt-3 flex flex-col divide-y-2 divide-mist">
            {data.calls.map((call) => (
              <li key={call.id} className="flex items-start justify-between gap-3 py-2">
                <span className="min-w-0 text-[16px] font-bold">
                  {TOOL[call.tool] ?? call.tool}
                  {call.client ? `: ${call.client}` : ""}
                  <span className="block text-[14px] font-semibold text-stone">{dateTimeBR(call.created_at)}</span>
                </span>
                <span className={cn("shrink-0 text-[14px] font-extrabold", call.ok === false ? "text-error-deep" : "text-stone")}>
                  {call.ok === false ? "não deu" : call.ok === null ? "sem resposta" : call.note === "teste" ? "teste" : "ok"}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
