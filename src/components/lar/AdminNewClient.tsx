// Painel: cadastrar a cliente e já pedir a faxina por ela. No fim, o link de acompanhar vai pelo WhatsApp.
import { AddressParts } from "@/components/lar/AddressCard";
import { addressFormProblem, addressFromCep } from "@/lib/address";
import { useNavigate } from "@tanstack/react-router";
import { Check, Copy, MessageCircle, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { CepField, NeighborhoodSelect } from "@/components/lar/PlaceFields";
import { adminError } from "@/lib/admin";
import { isServedCity, SERVED_CITY } from "@/lib/coverage";
import { cleanEmail, emailProblem, emailSuggestion } from "@/lib/email";
import { saveTeamDraft, type ClientAccess } from "@/lib/freeRequest";
import { clientLoginText, isPhoneLogin, loginLabel } from "@/lib/loginId";
import { firstName, maskPhone, mobileProblem, whatsappLink } from "@/lib/model";
import { findHood, neighborhoodsOf } from "@/lib/places";
import { callApi } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const input = "min-h-12 w-full rounded-2xl border-2 border-mist bg-card px-3 text-[17px] focus:border-primary focus:outline-none";
const button = "flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-[17px] font-extrabold disabled:opacity-60";

export interface PanelClient {
  /** Vazio: a cliente ainda não tem conta. */
  id: string;
  name: string;
  phone: string;
  email: string;
  neighborhood: string;
  address: string;
}

type Saved = PanelClient & { existing: boolean; pin?: string };

/** Abre o pedido em nome da cliente, com os dados dela já preenchidos. */
export function useRequestFor() {
  const navigate = useNavigate();
  return (client: PanelClient, access: ClientAccess | null = null) => {
    saveTeamDraft(
      {
        service: null,
        house: {},
        answers: {},
        city: SERVED_CITY,
        name: client.name,
        phone: client.phone,
        ...(client.email && !isPhoneLogin(client.email) ? { email: client.email } : {}),
        ...(client.neighborhood ? { neighborhood: client.neighborhood } : {}),
        ...(client.address ? { address: client.address } : {}),
        ...(client.id ? { clientId: client.id } : {}),
      },
      access,
    );
    void navigate({ to: "/pedir", search: { equipe: true } });
  };
}

export function NewClientPanel({ onCreated }: { onCreated?: () => void }) {
  const requestFor = useRequestFor();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const close = () => {
    setSaved(null);
    setOpen(false);
  };

  if (saved?.existing) {
    return (
      <div className="card-lar flex flex-col gap-3 border-2 border-primary p-4" role="status">
        <p className="font-display text-[22px] font-extrabold">Já tem cadastro</p>
        <p className="text-[17px] font-bold">
          {saved.name}
          <span className="block text-[15px] text-stone">
            {[saved.phone, saved.neighborhood].filter(Boolean).join(" · ")}
          </span>
        </p>
        <p className="text-[15px] font-semibold text-stone">Confira se é a mesma pessoa. O pedido entra na conta dela, e o PIN dela não muda.</p>
        <button type="button" onClick={() => requestFor(saved)} className={cn(button, "min-h-14 bg-success text-primary-foreground")}>
          Pedir faxina para {firstName(saved.name)}
        </button>
        <button type="button" onClick={() => setSaved(null)} className={cn(button, "border-2 border-mist bg-card")}>
          Voltar e corrigir
        </button>
      </div>
    );
  }
  if (saved) return <SavedCard client={saved} onClose={close} onRequest={() => requestFor(saved, { id: saved.id, email: saved.email, pin: saved.pin ?? "" })} />;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={cn(button, "bg-primary text-primary-foreground")}>
        <UserPlus className="size-5 shrink-0" aria-hidden="true" /> Cadastrar cliente e pedir faxina
      </button>
    );
  }
  return (
    <ClientForm
      onCancel={close}
      onSaved={(client, next) => {
        if (!client.existing) onCreated?.();
        if (next && !client.existing) return requestFor(client, { id: client.id, email: client.email, pin: client.pin ?? "" });
        setSaved(client);
      }}
    />
  );
}

function ClientForm({ onCancel, onSaved }: { onCancel: () => void; onSaved: (client: Saved, next: boolean) => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [address, setAddress] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<"" | "pedido" | "so">("");
  const suggestion = email.trim() ? emailSuggestion(email) : "";

  const problem = (): string => {
    if (name.trim().length < 2) return "Escreva o nome.";
    if (mobileProblem(phone)) return mobileProblem(phone);
    if (email.trim() && emailProblem(email)) return "Confira o e-mail, ou deixe em branco.";
    if (!neighborhood.trim()) return "Escolha o bairro.";
    if (addressFormProblem(address)) return `Endereço: ${addressFormProblem(address)}`;
    if (!consent) return "Marque que a cliente pediu o cadastro.";
    return "";
  };

  const save = async (next: boolean, useExisting = false): Promise<void> => {
    const issue = problem();
    setError(issue);
    if (issue) return;
    setSaving(next ? "pedido" : "so");
    const result = await callApi<Saved>("/api/cadastro", {
      method: "POST",
      body: JSON.stringify({ tipo: "cliente", name: name.trim(), phone, email: email.trim() ? cleanEmail(email) : "", neighborhood: neighborhood.trim(), address: address.trim(), consent, use_existing: useExisting }),
    });
    setSaving("");
    if (!result.ok && result.error === "conta_sem_cadastro") {
      if (window.confirm("Já existe uma conta com esse login, mas o cadastro não foi terminado. Completar essa conta? O PIN antigo deixa de funcionar.")) await save(next, true);
      return;
    }
    if (!result.ok) return setError(result.error.startsWith("Sem conexão") ? result.error : adminError(result.error));
    onSaved(result.data, next);
  };

  return (
    <form
      noValidate
      className="card-lar flex flex-col gap-4 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save(true);
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-[22px] font-extrabold">Cadastrar cliente</h3>
          <p className="text-[15px] font-semibold text-stone">Depois você faz o pedido e manda o link para a cliente acompanhar.</p>
        </div>
        <button type="button" onClick={onCancel} aria-label="Fechar cadastro" className="flex size-12 shrink-0 items-center justify-center rounded-full text-stone">
          <X className="size-6" aria-hidden="true" />
        </button>
      </div>
      <Label title="Nome">
        <input className={input} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} autoComplete="off" placeholder="Ex.: Ana Souza" />
      </Label>
      <Label title="WhatsApp" hint="Leia o número de volta para a cliente conferir.">
        <input className={input} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="off" placeholder="(11) 91234-5678" />
      </Label>
      <Label title="E-mail (se tiver)" hint="Os avisos de preço chegam no e-mail. Sem e-mail, você avisa pelo WhatsApp, e a cliente entra com o celular.">
        <input className={input} value={email} onChange={(event) => setEmail(event.target.value)} inputMode="email" autoCapitalize="none" autoComplete="off" placeholder="Pode deixar em branco" />
      </Label>
      {suggestion ? (
        <button type="button" onClick={() => setEmail(suggestion)} className="-mt-2 min-h-11 text-left text-[16px] font-extrabold text-warning underline underline-offset-4">
          Não seria {suggestion}? Toque para trocar.
        </button>
      ) : null}
      <CepField
        inputClassName="min-h-12 text-[17px]"
        onFound={(info) => {
          if (!isServedCity(info.city)) return setError("Esse CEP não é da cidade de São Paulo. O Lustrei atende só São Paulo.");
          setError("");
          void neighborhoodsOf(info.city).then((list) => setNeighborhood(findHood(list, info.neighborhood)?.name ?? info.neighborhood));
          setAddress((value) => addressFromCep(value, info.street));
        }}
      />
      <NeighborhoodSelect city={SERVED_CITY} value={neighborhood} onChange={setNeighborhood} inputClassName="min-h-12 text-[17px]" />
      <div>
        <AddressParts value={address} onChange={setAddress} auto={false} />
        <p className="mt-2 text-[15px] font-bold text-stone">Só quem for fazer a faxina vê o endereço.</p>
      </div>
      <label className="flex items-start gap-3 rounded-2xl bg-brand-pale p-3 text-[16px] font-bold">
        <input type="checkbox" className="mt-1 size-6 shrink-0 accent-[var(--primary)]" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        A cliente me pediu para fazer este cadastro e conferiu os dados.
      </label>
      {error ? (
        <p role="alert" className="text-[16px] font-bold text-error-deep">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={saving !== ""} className={cn(button, "min-h-14 bg-success text-[18px] text-primary-foreground")}>
        {saving === "pedido" ? "Cadastrando…" : "Cadastrar e fazer o pedido"}
      </button>
      <button type="button" disabled={saving !== ""} onClick={() => void save(false)} className={cn(button, "text-primary underline underline-offset-4")}>
        {saving === "so" ? "Cadastrando…" : "Só cadastrar, sem pedido agora"}
      </button>
    </form>
  );
}

function Label({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[16px] font-extrabold">{title}</span>
      {children}
      {hint ? <span className="text-[14px] font-semibold text-stone">{hint}</span> : null}
    </label>
  );
}

function SavedCard({ client, onClose, onRequest }: { client: Saved; onClose: () => void; onRequest: () => void }) {
  const first = firstName(client.name);
  const message = `Oi, ${first}! Aqui é do Lustrei. Sua conta está pronta. Nela você pede faxina, vê os preços e escolhe a diarista.\n\n${clientLoginText(client.email, client.pin ?? "")}`;
  return (
    <div className="card-lar flex flex-col gap-3 border-2 border-success p-4" role="status">
      <p className="flex items-center gap-2 font-display text-[22px] font-extrabold">
        <Check className="size-6 shrink-0 text-success" aria-hidden="true" /> {first} tem cadastro
      </p>
      <div className="rounded-2xl bg-brand-pale p-4 text-center">
        <p className="break-words text-[16px] font-bold">Entra com {loginLabel(client.email)}</p>
        <p className="mt-1 font-display text-[36px] font-extrabold tracking-[0.3em] text-brand-deep">{client.pin}</p>
        <p className="text-[15px] font-semibold text-stone">PIN provisório. Ele não aparece de novo depois que você fechar.</p>
      </div>
      <a href={whatsappLink(client.phone, message)} target="_blank" rel="noopener noreferrer" className={cn(button, "bg-success text-primary-foreground")}>
        <MessageCircle className="size-5" aria-hidden="true" /> Mandar o acesso no WhatsApp
      </a>
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard.writeText(message).then(
            () => toast.success("Mensagem copiada."),
            () => toast.error("Não deu para copiar."),
          )
        }
        className={cn(button, "border-2 border-mist bg-card text-primary")}
      >
        <Copy className="size-5" aria-hidden="true" /> Copiar a mensagem
      </button>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onRequest} className={cn(button, "border-2 border-mist bg-card")}>
          Fazer o pedido
        </button>
        <button type="button" onClick={onClose} className={cn(button, "border-2 border-mist bg-card")}>
          Fechar
        </button>
      </div>
    </div>
  );
}
