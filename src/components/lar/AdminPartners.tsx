// Painel: empresas parceiras (condomínios, imobiliárias...), aprovação, % e pagamentos.
import { Building2, Copy, HandCoins, MessageCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { adminCall, dateBR } from "@/lib/admin";
import { formatBRL, whatsappLink } from "@/lib/model";
import {
  STAGE_LABEL,
  kindLabel,
  partnerLink,
  residentsLink,
  type PartnerStage,
} from "@/lib/partners";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

const input =
  "min-h-11 w-full rounded-2xl border-2 border-mist bg-card px-3 text-[16px] focus:border-primary focus:outline-none";
const smallButton =
  "flex min-h-11 items-center justify-center gap-1 rounded-full border-2 px-4 text-[15px] font-extrabold";

type Status = "pendente" | "aprovado" | "recusado" | "pausado";

interface PartnerRow {
  id: string;
  code: string;
  kind: string;
  company_name: string;
  cnpj: string;
  contact_name: string;
  phone: string;
  email: string;
  city: string;
  pix_key: string;
  status: Status;
  rate: number;
  rate_after10: number;
  notes: string;
  created_at: string;
  approved_at: string | null;
  residents_enabled: boolean;
  neighborhood: string;
  resident_requests: number;
  slots: number;
  group: {
    profile_id: string;
    name: string;
    slug: string;
    phone: string;
    joined_at: string;
  }[];
  removed: { profile_id: string; name: string; note: string; at: string }[];
  pros: number;
  paying: number;
  waiting: number;
  to_pay: number;
  paid: number;
  list: {
    name: string;
    slug: string;
    since: string | null;
    stage: PartnerStage;
    amount: number | null;
    reason: string | null;
  }[];
}

const STATUS_LABEL: Record<Status, string> = {
  pendente: "Para aprovar",
  aprovado: "Aprovada",
  recusado: "Recusada",
  pausado: "Pausada",
};
const STATUS_TONE: Record<Status, string> = {
  pendente: "bg-warning-bg text-warning",
  aprovado: "bg-success/15 text-success",
  recusado: "bg-mist text-stone",
  pausado: "bg-mist text-stone",
};

function PartnerCard({
  row,
  onChanged,
}: {
  row: PartnerRow;
  onChanged: () => void;
}) {
  const [rate, setRate] = useState(String(row.rate));
  const [rate10, setRate10] = useState(String(row.rate_after10));
  const [notes, setNotes] = useState(row.notes);
  const [busy, setBusy] = useState(false);

  const save = async (status: Status) => {
    setBusy(true);
    const result = await adminCall("admin_partner_set", {
      p_id: row.id,
      p_status: status,
      p_rate: Number(rate.replace(",", ".")),
      p_rate_after10: Number(rate10.replace(",", ".")),
      p_notes: notes,
    });
    setBusy(false);
    if (result.error) return toast.error(result.error);
    toast.success(
      status === "aprovado" && row.status !== "aprovado"
        ? "Aprovada! A empresa recebe o link por e-mail."
        : "Salvo.",
    );
    onChanged();
  };

  const pay = async () => {
    if (
      !window.confirm(
        `Você já fez o Pix de ${formatBRL(Number(row.to_pay))} para a chave ${row.pix_key}? Isso marca como pago e avisa a empresa por e-mail.`,
      )
    )
      return;
    setBusy(true);
    const result = await adminCall<number>("admin_partner_pay", {
      p_id: row.id,
      p_note: "",
    });
    setBusy(false);
    if (result.error) return toast.error(result.error);
    toast.success("Pagamento registrado.");
    onChanged();
  };

  const copyPix = async () => {
    await navigator.clipboard.writeText(row.pix_key);
    toast.success("Chave Pix copiada.");
  };

  return (
    <details
      className="card-lar p-4"
      open={row.status === "pendente" || Number(row.to_pay) > 0}
    >
      <summary className="flex cursor-pointer flex-wrap items-center gap-2">
        <span className="flex-1 text-[18px] font-extrabold">
          {row.company_name}
        </span>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-[13px] font-extrabold",
            STATUS_TONE[row.status],
          )}
        >
          {STATUS_LABEL[row.status]}
        </span>
        {Number(row.to_pay) > 0 ? (
          <span className="rounded-full bg-manga px-3 py-1 text-[13px] font-extrabold text-night">
            Pagar {formatBRL(Number(row.to_pay))}
          </span>
        ) : null}
      </summary>
      <div className="mt-3 flex flex-col gap-3 text-[15px]">
        <p className="font-semibold text-stone">
          {kindLabel(row.kind)}
          {row.city ? ` · ${row.city}` : ""} · desde {dateBR(row.created_at)}
          {row.cnpj ? ` · CNPJ ${row.cnpj}` : ""}
        </p>
        <p className="font-bold">
          {row.contact_name} · {row.phone} · {row.email}
        </p>
        <div className="flex flex-wrap gap-2">
          {row.phone ? (
            <a
              href={whatsappLink(
                row.phone,
                `Oi, ${row.contact_name.split(" ")[0]}! Aqui é do Lustrei, sobre a parceria de ${row.company_name}.`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(smallButton, "border-success text-success")}
            >
              <MessageCircle className="size-4" aria-hidden="true" /> WhatsApp
            </a>
          ) : null}
          <button
            type="button"
            onClick={() => void copyPix()}
            className={cn(smallButton, "border-mist")}
          >
            <Copy className="size-4" aria-hidden="true" /> Pix: {row.pix_key}
          </button>
        </div>
        <p className="break-all font-bold text-primary">
          {partnerLink(row.code)}
        </p>
        <p className="font-semibold">
          Página dos moradores:{" "}
          {row.residents_enabled ? (
            <a
              href={residentsLink(row.code)}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-primary underline"
            >
              ligada ({row.neighborhood}) · {row.resident_requests} pedido(s)
            </a>
          ) : (
            <span className="text-stone">desligada</span>
          )}
        </p>

        {row.residents_enabled ? (
          <BuildingGroup row={row} onChanged={onChanged} />
        ) : null}

        <div className="grid grid-cols-3 gap-2 text-center">
          <span className="rounded-xl bg-brand-pale p-2">
            <b className="block text-[20px]">{row.pros}</b>cadastros
          </span>
          <span className="rounded-xl bg-brand-pale p-2">
            <b className="block text-[20px]">{row.paying}</b>pagaram
          </span>
          <span className="rounded-xl bg-brand-pale p-2">
            <b className="block text-[18px]">{formatBRL(Number(row.paid))}</b>já
            pago
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 font-bold">
            % da 1ª mensalidade
            <input
              className={input}
              inputMode="decimal"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 font-bold">
            % a partir da 10ª
            <input
              className={input}
              inputMode="decimal"
              value={rate10}
              onChange={(event) => setRate10(event.target.value)}
            />
          </label>
        </div>
        <label className="flex flex-col gap-1 font-bold">
          Anotações (só a equipe vê)
          <textarea
            className={cn(input, "min-h-16 py-2")}
            value={notes}
            maxLength={500}
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          {row.status !== "aprovado" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void save("aprovado")}
              className={cn(
                smallButton,
                "border-success bg-brand text-white",
              )}
            >
              Aprovar
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void save("aprovado")}
              className={cn(smallButton, "border-primary text-primary")}
            >
              Salvar
            </button>
          )}
          {row.status === "pendente" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void save("recusado")}
              className={cn(smallButton, "border-error text-error")}
            >
              Recusar
            </button>
          ) : null}
          {row.status === "aprovado" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void save("pausado")}
              className={cn(smallButton, "border-mist text-stone")}
            >
              Pausar
            </button>
          ) : null}
          {Number(row.to_pay) > 0 ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void pay()}
              className={cn(smallButton, "border-manga bg-manga text-night")}
            >
              <HandCoins className="size-4" aria-hidden="true" /> Marcar{" "}
              {formatBRL(Number(row.to_pay))} como pago
            </button>
          ) : null}
        </div>

        {row.list.length > 0 ? (
          <ul className="flex flex-col divide-y divide-mist rounded-xl bg-background p-2">
            {row.list.map((pro, index) => (
              <li
                key={`${pro.slug}-${index}`}
                className="flex items-center justify-between gap-2 py-2"
              >
                <span className="font-bold">{pro.name || "(sem nome)"}</span>
                <span className="text-right text-stone">
                  {STAGE_LABEL[pro.stage] ?? pro.stage}
                  {pro.reason ? ` (${pro.reason.replace("_", " ")})` : ""}
                  {pro.amount ? ` · ${formatBRL(Number(pro.amount))}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </details>
  );
}

/** Grupo de diaristas do prédio: só a equipe remove (faltas, reclamações) e muda as vagas. */
function BuildingGroup({
  row,
  onChanged,
}: {
  row: PartnerRow;
  onChanged: () => void;
}) {
  const [slots, setSlots] = useState(String(row.slots));

  const saveSlots = async () => {
    const result = await adminCall("admin_building_slots", {
      p_partner: row.id,
      p_slots: Number(slots),
    });
    if (result.error) return toast.error(result.error);
    toast.success("Vagas salvas.");
    onChanged();
  };
  const remove = async (pro: PartnerRow["group"][number]) => {
    const note = window.prompt(
      `Tirar ${pro.name} do grupo de ${row.company_name}? Ela não poderá voltar sozinha para este prédio. Motivo (faltas, reclamação...):`,
    );
    if (note === null) return;
    const result = await adminCall("admin_building_remove", {
      p_partner: row.id,
      p_profile: pro.profile_id,
      p_note: note,
    });
    if (result.error) return toast.error(result.error);
    toast.success("Removida do grupo.");
    onChanged();
  };
  const allow = async (pro: PartnerRow["removed"][number]) => {
    const result = await adminCall("admin_building_allow", {
      p_partner: row.id,
      p_profile: pro.profile_id,
    });
    if (result.error) return toast.error(result.error);
    toast.success(
      `${pro.name.split(" ")[0]} pode entrar de novo, se houver vaga.`,
    );
    onChanged();
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-background p-3">
      <p className="font-extrabold">
        Diaristas do prédio ({row.group.length}/{row.slots})
      </p>
      {row.group.length === 0 ? (
        <p className="text-stone">Ninguém no grupo ainda.</p>
      ) : null}
      {row.group.map((pro) => (
        <div
          key={pro.profile_id}
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <a
            href={`/${pro.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-primary underline"
          >
            {pro.name}
          </a>
          <span className="text-stone">desde {dateBR(pro.joined_at)}</span>
          <button
            type="button"
            onClick={() => void remove(pro)}
            className={cn(smallButton, "min-h-9 border-error text-error")}
          >
            Tirar do grupo
          </button>
        </div>
      ))}
      <div className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 font-bold">
          Vagas
          <input
            className={input}
            inputMode="numeric"
            value={slots}
            onChange={(event) =>
              setSlots(event.target.value.replace(/\D/g, ""))
            }
          />
        </label>
        <button
          type="button"
          onClick={() => void saveSlots()}
          className={cn(smallButton, "border-primary text-primary")}
        >
          Salvar vagas
        </button>
      </div>
      {row.removed.length > 0 ? (
        <details>
          <summary className="cursor-pointer font-bold text-stone">
            Removidas deste prédio ({row.removed.length})
          </summary>
          {row.removed.map((pro) => (
            <div
              key={`${pro.profile_id}-${pro.at}`}
              className="mt-2 flex flex-wrap items-center justify-between gap-2"
            >
              <span>
                {pro.name} · {dateBR(pro.at)}
                {pro.note ? ` · ${pro.note}` : ""}
              </span>
              <button
                type="button"
                onClick={() => void allow(pro)}
                className={cn(smallButton, "min-h-9 border-mist")}
              >
                Deixar voltar
              </button>
            </div>
          ))}
        </details>
      ) : null}
    </div>
  );
}

export function PartnersAdmin() {
  const [rows, setRows] = useState<PartnerRow[] | null>(null);

  const reload = useCallback((silent = false) => {
    void adminCall<PartnerRow[]>("admin_partners").then((result) => {
      if (result.error) return void (silent || toast.error(result.error));
      setRows(result.data ?? []);
    });
  }, []);

  useEffect(() => reload(), [reload]);
  useAdminLive(() => reload(true));

  const toPay = (rows ?? []).reduce((sum, row) => sum + Number(row.to_pay), 0);
  const pending = (rows ?? []).filter(
    (row) => row.status === "pendente",
  ).length;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="adm-parceiros">
      <h2
        id="adm-parceiros"
        className="flex items-center gap-2 font-display text-[26px] font-bold leading-tight tracking-[-0.02em]"
      >
        <Building2 className="size-6 text-primary" aria-hidden="true" />{" "}
        Empresas parceiras
      </h2>
      <p className="text-[15px] font-semibold text-stone">
        Condomínios, imobiliárias e outras empresas indicam diaristas pelo link
        /p/código. Página de divulgação: lustrei.com.br/empresas. Cada parceira
        pode ligar a página dos moradores (/c/código), com as diaristas do
        bairro. Cada diarista gera um pagamento só, não mensal. O valor é
        liberado sozinho 30 dias depois do 1º pagamento da
        diarista (se ela não pediu a devolução da garantia e tem atividade).
        Faça o Pix no dia 5 e marque como pago.
      </p>
      {rows === null ? <p className="text-stone">Carregando…</p> : null}
      {rows && rows.length === 0 ? (
        <p className="rounded-2xl bg-card p-4 font-semibold text-stone">
          Nenhuma empresa cadastrada ainda.
        </p>
      ) : null}
      {rows && rows.length > 0 ? (
        <p className="text-[15px] font-bold">
          {rows.length} empresa(s) · {pending} para aprovar · {formatBRL(toPay)}{" "}
          para pagar
        </p>
      ) : null}
      {(rows ?? []).map((row) => (
        <PartnerCard
          key={`${row.id}-${row.status}-${row.rate}-${row.to_pay}`}
          row={row}
          onChanged={reload}
        />
      ))}
    </section>
  );
}
