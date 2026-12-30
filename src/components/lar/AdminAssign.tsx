// Painel: fechar o pedido com a diarista que confirmou por WhatsApp e passar o contato de uma para a outra.
import { ChevronDown, Handshake, MessageCircle, RotateCcw, UserCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AddressField } from "@/components/lar/AddressCard";
import { addressProblem, cleanAddress } from "@/lib/address";
import { adminError } from "@/lib/admin";
import { dayInfo, firstName, formatBRL, hour, whatsappLink } from "@/lib/model";
import { callApi } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const input = "min-h-12 w-full rounded-2xl border-2 border-mist bg-card px-3 text-[17px] focus:border-primary focus:outline-none";

export interface AssignRow {
  id: string;
  name: string;
  service: string;
  date: string;
  start_time: string;
  address: string;
  neighborhood: string;
}

interface Candidate {
  id: string;
  name: string;
  /** Livre no dia e faz esse serviço. */
  ready: boolean;
  /** Por que ela não aparece como livre. */
  reasons: string[];
  /** O preço que ela já respondeu pelo app. */
  price: number | null;
}

interface Deal {
  /** Paga pela aplicação. Sem isso, a cliente paga direto à diarista. */
  in_app?: boolean;
  date: string;
  start_time: string;
  value: number;
  status: string;
  address: string;
  client: { name: string; phone: string; link: string };
  pro: { name: string; phone: string; link: string };
}

/** "na segunda, 28 de dezembro, às 8h" · "no sábado, …, às 8h30" */
export function whenText(date: string, start: string): string {
  const day = dayInfo(date).long.toLowerCase();
  return `${/^(s[áa]b|dom)/.test(day) ? "no" : "na"} ${day}, às ${hour(start).replace(":00", "h").replace(":", "h")}`;
}

function clientMessage(row: AssignRow, deal: Deal): string {
  return [
    `Oi, ${firstName(deal.client.name)}! Aqui é do Lustrei. Sua faxina está combinada!`,
    `*${row.service}* ${whenText(deal.date, deal.start_time)}`,
    `Diarista: *${deal.pro.name}*\nWhatsApp dela: ${deal.pro.phone}\n${deal.in_app ? "Faxina já paga pelo app." : `Valor: *${formatBRL(deal.value)}*, pago direto para ela, no Pix, depois da faxina.`}`,
    `Veja os dados e confirme que vai estar em casa: ${deal.client.link}`,
  ].join("\n\n");
}

function proMessage(row: AssignRow, deal: Deal): string {
  return [
    `Oi, ${firstName(deal.pro.name)}! Aqui é do Lustrei. A faxina é sua!`,
    `*${row.service}* ${whenText(deal.date, deal.start_time)}`,
    `Cliente: *${deal.client.name}*\nWhatsApp: ${deal.client.phone}${deal.address ? `\nEndereço: ${deal.address}` : ""}${deal.in_app ? "\nA cliente já pagou pelo app. O valor que você recebe está na sua agenda." : `\nValor: *${formatBRL(deal.value)}*, pago pela cliente direto para você.`}`,
    `Já está na sua agenda. Toque aqui e confirme que você vai: ${deal.pro.link}`,
    "Mande um oi para a cliente para combinar os detalhes.",
  ].join("\n\n");
}

const waButton = "flex min-h-12 items-center justify-center gap-2 rounded-[16px] px-4 text-center text-[17px] font-bold bg-sol text-night";
const waPro = "flex min-h-12 items-center justify-center gap-2 rounded-[16px] px-4 text-center text-[17px] font-bold bg-brand text-white";

function Toggle({ open, onClick, icon: Icon, children }: { open: boolean; onClick: () => void; icon: typeof Handshake; children: React.ReactNode }) {
  return (
    <button type="button" aria-expanded={open} onClick={onClick} className="flex min-h-11 items-center gap-2 text-left text-[16px] font-extrabold text-brand-deep">
      <Icon className="size-5 shrink-0" aria-hidden="true" />
      <span className="flex-1">{children}</span>
      <ChevronDown className={cn("size-5 shrink-0 transition", open && "rotate-180")} aria-hidden="true" />
    </button>
  );
}

/** Pedido fechado: manda para cada uma o contato da outra. */
export function DealContacts({ row, startOpen }: { row: AssignRow; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [deal, setDeal] = useState<Deal | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || deal) return;
    setError("");
    void callApi<{ deal: Deal | null }>(`/api/atribuir?id=${row.id}`).then((result) => {
      if (!result.ok) setError(adminError(result.error));
      else if (!result.data.deal) setError("Não achamos esta faxina. Atualize a página.");
      else setDeal(result.data.deal);
    });
  }, [open, deal, row.id]);

  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-success-bg p-3">
      <Toggle open={open} onClick={() => setOpen(!open)} icon={MessageCircle}>
        Passar o contato de uma para a outra
      </Toggle>
      {!open ? null : error ? (
        <p role="alert" className="text-[15px] font-bold text-error-deep">
          {error}
        </p>
      ) : !deal ? (
        <p className="text-[15px] text-stone">Carregando…</p>
      ) : (
        <>
          <p className="text-[15px] font-semibold">Cada mensagem já vai com o contato da outra, o dia, o valor e o link para confirmar.</p>
          <a href={whatsappLink(deal.pro.phone, proMessage(row, deal))} target="_blank" rel="noopener noreferrer" className={waPro}>
            <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> Mandar para {firstName(deal.pro.name)} (diarista)
          </a>
          <a href={whatsappLink(deal.client.phone, clientMessage(row, deal))} target="_blank" rel="noopener noreferrer" className={waButton}>
            <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> Mandar para {firstName(deal.client.name)} (cliente)
          </a>
        </>
      )}
    </div>
  );
}

export interface Released {
  id: string;
  pro: string;
  answers: number;
  client: { name: string; phone: string; link: string };
}

/** A diarista desistiu: o pedido volta a receber respostas. */
export function ReleaseButton({ row, pro, onReleased }: { row: AssignRow; pro: string; onReleased: (value: Released) => void }) {
  const [saving, setSaving] = useState(false);
  const release = async () => {
    const ok = window.confirm(
      `Liberar de novo o pedido de ${row.name}?

${pro || "A diarista"} sai desta faxina e as outras diaristas voltam a poder responder. Só siga se ela não vai mesmo.`,
    );
    if (!ok) return;
    setSaving(true);
    const result = await callApi<Omit<Released, "id" | "pro">>("/api/atribuir", { method: "POST", body: JSON.stringify({ action: "liberar", request_id: row.id }) });
    setSaving(false);
    if (!result.ok) return void toast.error(adminError(result.error));
    toast.success("Pedido liberado. Ele já recebe respostas.");
    onReleased({ ...result.data, id: row.id, pro });
  };
  return (
    <button
      type="button"
      disabled={saving}
      onClick={() => void release()}
      className="flex min-h-11 items-center gap-1 rounded-[16px] border-2 border-primary bg-card px-3 text-[15px] font-extrabold text-brand-deep disabled:opacity-60"
    >
      <RotateCcw className="size-4" aria-hidden="true" /> {saving ? "Liberando…" : "Liberar de novo"}
    </button>
  );
}

/** Logo depois de liberar: avisa a cliente e diz o que fazer agora. */
export function ReleasedNotice({ row, released }: { row: AssignRow; released: Released }) {
  const { client, answers } = released;
  const message = [
    `Oi, ${firstName(client.name)}! Aqui é do Lustrei. ${firstName(released.pro) || "A diarista"} não vai conseguir fazer a sua faxina ${whenText(row.date, row.start_time)}.`,
    answers > 0
      ? `Seu pedido está aberto de novo e já tem ${answers === 1 ? "outra resposta" : `outras ${answers} respostas`}. Veja e escolha aqui: ${client.link}`
      : `Seu pedido está aberto de novo e já estamos chamando outras diaristas. Acompanhe as respostas aqui: ${client.link}`,
  ].join("\n\n");
  return (
    <div role="status" className="flex flex-col gap-2 rounded-2xl bg-success-bg p-3">
      <p className="text-[16px] font-extrabold text-success-deep">Pedido liberado</p>
      <p className="text-[15px] font-semibold">
        {answers > 0 ? `${answers === 1 ? "1 resposta que já existia voltou" : `${answers} respostas que já existiam voltaram`} a valer. Confirme com ela${answers === 1 ? "" : "s"} se ainda pode${answers === 1 ? "" : "m"} ir. ` : ""}
        Avise a cliente e chame as diaristas no botão abaixo.
      </p>
      <a href={whatsappLink(client.phone, message)} target="_blank" rel="noopener noreferrer" className={waButton}>
        <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> Avisar {firstName(client.name)}
      </a>
    </div>
  );
}

/** Pedido aberto: escolhe a diarista e o valor combinado e fecha. */
export function AssignPro({ row, onAssigned }: { row: AssignRow; onAssigned: () => void }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ min_price: number; pros: Candidate[] } | null>(null);
  const [proId, setProId] = useState("");
  const [price, setPrice] = useState("");
  const [address, setAddress] = useState(row.address);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [toPay, setToPay] = useState<{ client: { name: string; phone: string; link: string }; pro: string } | null>(null);

  useEffect(() => {
    if (!open || data) return;
    setError("");
    void callApi<{ min_price: number; pros: Candidate[] }>(`/api/atribuir?id=${row.id}`).then((result) => {
      if (!result.ok) return setError(adminError(result.error));
      if (!result.data.pros) return setError("Este pedido já foi fechado. Atualize a página.");
      setData(result.data);
    });
  }, [open, data, row.id]);

  // Salvo pelo botão "Pôr endereço" do pedido: aparece aqui também.
  useEffect(() => setAddress(row.address), [row.address]);
  const needsAddress = Boolean(addressProblem(row.address));

  const pros = data?.pros ?? [];
  const chosen = pros.find((pro) => pro.id === proId);
  const groups = [
    { label: "Já responderam pelo app", items: pros.filter((pro) => pro.price !== null) },
    { label: "Livres neste dia", items: pros.filter((pro) => pro.price === null && pro.ready) },
    { label: "Outras diaristas", items: pros.filter((pro) => pro.price === null && !pro.ready) },
  ].filter((group) => group.items.length > 0);

  const choose = (id: string) => {
    setProId(id);
    setError("");
    const known = pros.find((pro) => pro.id === id)?.price;
    setPrice(known ? String(known).replace(".", ",") : "");
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!data || saving) return;
    const value = Number(price.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
    if (!chosen) return setError("Escolha a diarista.");
    if (!(value >= data.min_price && value < 10_000)) return setError(`Confira o valor. O mínimo desta faxina é ${formatBRL(data.min_price)}.`);
    if (addressProblem(address)) return setError(`Endereço: ${addressProblem(address)}`);
    const ok = window.confirm(
      `Fechar a faxina de ${row.name} com ${chosen.name} por ${formatBRL(value)}?\n\nSó siga se ela já disse que vai. A faxina fica marcada quando a cliente pagar.`,
    );
    if (!ok) return;
    setSaving(true);
    setError("");
    const result = await callApi<{ deal?: Deal | null; to_pay?: { client: { name: string; phone: string; link: string }; pro: string } }>("/api/atribuir", {
      method: "POST",
      body: JSON.stringify({ request_id: row.id, profile_id: chosen.id, price: value, address: cleanAddress(address) }),
    });
    setSaving(false);
    if (!result.ok) return setError(adminError(result.error));
    if (result.data.to_pay) return setToPay(result.data.to_pay);
    toast.success(`Faxina fechada com ${firstName(chosen.name)}. Agora passe os contatos.`);
    onAssigned();
  };

  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-brand-pale p-3">
      <Toggle open={open} onClick={() => setOpen(!open)} icon={Handshake}>
        Escolher a diarista por aqui
      </Toggle>
      {!open ? null : !data ? (
        error ? (
          <p role="alert" className="text-[15px] font-bold text-error-deep">
            {error}
          </p>
        ) : (
          <p className="text-[15px] text-stone">Carregando…</p>
        )
      ) : toPay ? (
        <div className="flex flex-col gap-2">
          <p className="text-[16px] font-bold">Preço de {firstName(toPay.pro)} registrado. Falta a cliente pagar para a faxina ficar marcada.</p>
          <a className={waButton} target="_blank" rel="noopener noreferrer" href={whatsappLink(toPay.client.phone, `Oi, ${firstName(toPay.client.name)}! Aqui é do Lustrei. ${firstName(toPay.pro)} pode fazer a sua faxina. Veja o valor final e pague no Pix ou no cartão para marcar: ${toPay.client.link}`)}>
            <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> Mandar o link para {firstName(toPay.client.name)}
          </a>
        </div>
      ) : pros.length === 0 ? (
        <p className="text-[15px] font-bold">Ainda não há diarista cadastrada.</p>
      ) : (
        <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
          <p className="text-[15px] font-semibold">Use quando ela confirmou por WhatsApp e a cliente concordou com o valor.</p>
          <label className="flex flex-col gap-1">
            <span className="text-[16px] font-extrabold">Diarista</span>
            <select className={input} value={proId} onChange={(event) => choose(event.target.value)}>
              <option value="">Escolha…</option>
              {groups.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.items.map((pro) => (
                    <option key={pro.id} value={pro.id}>
                      {pro.name}
                      {pro.price !== null ? ` · ${formatBRL(pro.price)}` : ""}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {chosen && !chosen.ready ? (
            <p className="text-[15px] font-bold text-warning">Atenção: ela {chosen.reasons.join(", ") || "não aparece como livre"}. Só feche se ela já disse que vai.</p>
          ) : null}
          <label className="flex flex-col gap-1">
            <span className="text-[16px] font-extrabold">Valor combinado (R$)</span>
            <input className={input} inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} placeholder={`A partir de ${data.min_price}`} />
          </label>
          {needsAddress ? <AddressField value={address} onChange={setAddress} neighborhood={row.neighborhood} /> : null}
          {error ? (
            <p role="alert" className="text-[15px] font-bold text-error-deep">
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={saving} className="flex min-h-12 items-center justify-center gap-2 rounded-[16px] bg-primary px-4 text-[17px] font-extrabold text-primary-foreground disabled:opacity-60">
            <UserCheck className="size-5 shrink-0" aria-hidden="true" /> {saving ? "Fechando…" : chosen ? `Fechar com ${firstName(chosen.name)}` : "Fechar a faxina"}
          </button>
        </form>
      )}
    </div>
  );
}
