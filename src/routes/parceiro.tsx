import { createFileRoute, Link } from "@tanstack/react-router";
import { acceptTerms } from "@/lib/terms";
import { TermsGate } from "@/components/lar/TermsGate";
import {
  Building2,
  Copy,
  Loader2,
  LogOut,
  MessageCircle,
  Printer,
  QrCode,
  Share2,
} from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/lar/illustrations";
import { CityPicker, NeighborhoodSelect } from "@/components/lar/PlaceFields";
import { PinAuth } from "@/components/lar/PinAuth";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { formatBRL, maskPhone } from "@/lib/model";
import {
  PARTNER_KINDS,
  STAGE_LABEL,
  kindLabel,
  partnerLink,
  partnerMe,
  registerPartner,
  residentsLink,
  saveResidents,
  type PartnerMe,
} from "@/lib/partners";
import { liveEnabled, supabase } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/parceiro")({ component: Parceiro });

type State =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "new" }
  | { kind: "ready"; me: PartnerMe }
  | { kind: "error" };

function Parceiro() {
  useTitle("Painel do parceiro · Lustrei");
  const [state, setState] = useState<State>({ kind: "loading" });

  const load = useCallback(async () => {
    if (!supabase) return setState({ kind: "error" });
    const { data } = await supabase.auth.getSession();
    if (!data.session) return setState({ kind: "signed-out" });
    try {
      const me = await partnerMe();
      setState(me ? { kind: "ready", me } : { kind: "new" });
    } catch {
      setState({ kind: "error" });
    }
  }, []);

  useEffect(() => {
    void load();
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange(() => void load());
    return () => data.subscription.unsubscribe();
  }, [load]);

  if (!liveEnabled) {
    return (
      <Frame>
        <p className="text-[18px] font-bold">
          A área do parceiro funciona só no Lustrei de verdade.
        </p>
        <Link to="/empresas" className="font-extrabold text-primary underline">
          Conhecer a parceria
        </Link>
      </Frame>
    );
  }
  if (state.kind === "loading") {
    return (
      <Frame>
        <div className="flex justify-center py-16 text-primary">
          <Loader2 className="size-10 animate-spin" aria-hidden="true" />
          <span className="sr-only">Carregando</span>
        </div>
      </Frame>
    );
  }
  if (state.kind === "signed-out") return <PinAuth audience="parceiro" />;
  if (state.kind === "error") {
    return (
      <Frame>
        <p className="text-[18px] font-bold">
          Não conseguimos abrir o painel agora.
        </p>
        <Button onClick={() => void load()}>Tentar de novo</Button>
      </Frame>
    );
  }
  if (state.kind === "new") return <Cadastro onDone={() => void load()} />;
  return (
    <>
      <TermsGate kind="parceiro" />
      <Painel me={state.me} onChanged={() => void load()} />
    </>
  );
}

function Frame({
  children,
  wide = false,
}: {
  children: React.ReactNode;
  wide?: boolean;
}) {
  const signOut = async () => {
    await supabase?.auth.signOut();
  };
  return (
    <main className="min-h-screen bg-background print:bg-white">
      <header className="bg-linear-to-br from-night via-brand-deep to-primary px-5 py-4 text-primary-foreground print:hidden">
        <div
          className={cn(
            "mx-auto flex items-center justify-between gap-3",
            wide ? "max-w-3xl" : "max-w-[480px]",
          )}
        >
          <Link to="/empresas" className="flex items-center gap-2">
            <BrandMark className="size-9" />
            <span className="font-display text-[20px] font-extrabold">
              Painel do parceiro
            </span>
          </Link>
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex items-center gap-1 text-[15px] font-bold text-brand-soft"
          >
            <LogOut className="size-4" aria-hidden="true" /> Sair
          </button>
        </div>
      </header>
      <div
        className={cn(
          "mx-auto flex flex-col gap-4 px-5 pb-10 pt-6",
          wide ? "max-w-3xl" : "max-w-[480px]",
        )}
      >
        {children}
        <Link to="/excluir-conta" className="flex min-h-12 items-center justify-center text-[16px] font-bold text-stone underline underline-offset-4 print:hidden">
          Excluir minha conta
        </Link>
      </div>
    </main>
  );
}

function Cadastro({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState("condominio");
  const [company, setCompany] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [pixKey, setPixKey] = useState("");
  const [agree, setAgree] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!agree)
      return setError("Para continuar, aceite as regras da parceria.");
    setSending(true);
    const problem = await registerPartner({
      kind,
      company,
      cnpj,
      contact,
      phone,
      city,
      pixKey,
    });
    setSending(false);
    if (problem) return setError(problem);
    await acceptTerms("parceiro");
    toast.success("Cadastro enviado!");
    onDone();
  };

  return (
    <Frame>
      <h1 className="font-display text-[30px] font-extrabold leading-tight">
        Cadastrar minha empresa
      </h1>
      <p className="text-[17px] font-semibold text-stone">
        A equipe do Lustrei confere os dados e aprova em até 1 dia útil.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Tipo">
          <select
            className={inputClass}
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            {PARTNER_KINDS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Nome da empresa ou condomínio">
          <input
            className={inputClass}
            value={company}
            maxLength={120}
            onChange={(event) => setCompany(event.target.value)}
            placeholder="Ex.: Condomínio Edifício Aurora"
          />
        </Field>
        <Field label="CNPJ (se tiver)">
          <input
            className={inputClass}
            value={cnpj}
            inputMode="numeric"
            maxLength={18}
            onChange={(event) => setCnpj(event.target.value)}
            placeholder="00.000.000/0000-00"
          />
        </Field>
        <Field label="Nome do responsável">
          <input
            className={inputClass}
            value={contact}
            maxLength={80}
            onChange={(event) => setContact(event.target.value)}
            autoComplete="name"
          />
        </Field>
        <Field label="WhatsApp do responsável">
          <input
            className={inputClass}
            value={phone}
            inputMode="tel"
            onChange={(event) => setPhone(maskPhone(event.target.value))}
            placeholder="(11) 90000-0000"
            autoComplete="tel"
          />
        </Field>
        <Field label="Cidade">
          <CityPicker value={city} onChange={setCity} />
        </Field>
        <Field
          label="Chave Pix para receber"
          hint={
            kind === "condominio"
              ? "Use a chave do condomínio ou da administradora, não a conta pessoal do síndico."
              : undefined
          }
        >
          <input
            className={inputClass}
            value={pixKey}
            maxLength={120}
            onChange={(event) => setPixKey(event.target.value)}
            placeholder="CNPJ, e-mail, telefone ou chave aleatória"
          />
        </Field>
        <label className="flex items-start gap-3 rounded-2xl bg-card p-4 text-[16px] font-semibold">
          <input
            type="checkbox"
            className="mt-1 size-5"
            checked={agree}
            onChange={(event) => setAgree(event.target.checked)}
          />
          <span>
            Li e aceito as regras: cada diarista gera um valor único, pago uma
            vez só (não é mensal); ele é liberado 30 dias após o primeiro
            pagamento da diarista, se ela continuar usando o Lustrei; pagamento por Pix no dia
            5, a partir de R$ 50; vale o último link que a diarista usou; não é
            permitido se cadastrar como diarista pelo próprio link nem oferecer
            dinheiro para alguém se cadastrar. A empresa só divulga: não
            contrata nem responde pelas diaristas. Li os{" "}
            <Link to="/termos" hash="parceiros" className="font-extrabold text-primary underline">
              termos de uso
            </Link>
            .
          </span>
        </label>
        {error ? (
          <p className="text-[17px] font-bold text-error">{error}</p>
        ) : null}
        <Button type="submit" sending={sending}>
          Enviar cadastro
        </Button>
      </form>
    </Frame>
  );
}

function Painel({ me, onChanged }: { me: PartnerMe; onChanged: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const [poster, setPoster] = useState<"diaristas" | "moradores" | null>(null);
  const [residentsQr, setResidentsQr] = useState<string | null>(null);
  const homeLink = residentsLink(me.code);
  const link = partnerLink(me.code);
  const rate = Number(me.rate);
  const rate10 = Number(me.rate_after10);
  const price = Number(me.plan_price);

  useEffect(() => {
    if (me.status !== "aprovado") return;
    void QRCode.toDataURL(link, {
      width: 480,
      margin: 1,
      color: { dark: "#10302D", light: "#FFFFFF" },
    }).then(setQr);
  }, [link, me.status]);

  useEffect(() => {
    if (me.status !== "aprovado" || !me.residents_enabled)
      return setResidentsQr(null);
    void QRCode.toDataURL(homeLink, {
      width: 480,
      margin: 1,
      color: { dark: "#10302D", light: "#FFFFFF" },
    }).then(setResidentsQr);
  }, [homeLink, me.status, me.residents_enabled]);

  const copy = async () => {
    await navigator.clipboard.writeText(link);
    toast.success("Link copiado!");
  };
  const shareText = `Diarista: conheça o Lustrei, app com pedidos de faxina perto de você e Pix direto na sua conta. Pelo link de ${me.company_name} você ganha 30 dias grátis: ${link}`;

  if (poster === "diaristas" && qr)
    return (
      <Cartaz me={me} qr={qr} link={link} onClose={() => setPoster(null)} />
    );
  if (poster === "moradores" && residentsQr)
    return (
      <Cartaz
        me={me}
        qr={residentsQr}
        link={homeLink}
        residents
        onClose={() => setPoster(null)}
      />
    );

  return (
    <Frame>
      <div>
        <p className="text-[16px] font-bold text-stone">{kindLabel(me.kind)}</p>
        <h1 className="font-display text-[30px] font-extrabold leading-tight">
          {me.company_name}
        </h1>
      </div>

      {me.status === "pendente" ? (
        <p className="rounded-2xl bg-warning-bg p-4 text-[17px] font-bold text-warning">
          Cadastro em análise. Você recebe um e-mail assim que aprovarmos (até 1
          dia útil).
        </p>
      ) : null}
      {me.status === "recusado" ? (
        <p className="rounded-2xl bg-warning-bg p-4 text-[17px] font-bold text-warning">
          Não conseguimos aprovar a parceria. Fale com o suporte para saber
          mais.
        </p>
      ) : null}
      {me.status === "pausado" ? (
        <p className="rounded-2xl bg-warning-bg p-4 text-[17px] font-bold text-warning">
          Parceria pausada: o link não está valendo agora. Fale com o suporte.
        </p>
      ) : null}

      {me.status === "aprovado" ? (
        <section className="card-lar flex flex-col gap-3 p-5">
          <h2 className="text-[20px] font-extrabold">Seu link</h2>
          <p className="break-all rounded-xl bg-brand-pale p-3 text-[17px] font-bold text-primary">
            {link}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              icon={<Copy className="size-5" aria-hidden="true" />}
              onClick={() => void copy()}
            >
              Copiar
            </Button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-14 items-center justify-center gap-2 rounded-[18px] bg-success px-4 text-[18px] font-extrabold text-primary-foreground"
            >
              <MessageCircle className="size-5" aria-hidden="true" /> WhatsApp
            </a>
          </div>
          {qr ? (
            <img
              src={qr}
              alt="QR code do seu link"
              className="mx-auto w-48 rounded-xl"
            />
          ) : null}
          <Button
            icon={<Printer className="size-5" aria-hidden="true" />}
            onClick={() => setPoster("diaristas")}
            disabled={!qr}
          >
            Cartaz para imprimir
          </Button>
          {"share" in navigator ? (
            <Button
              variant="ghost"
              icon={<Share2 className="size-5" aria-hidden="true" />}
              onClick={() =>
                void navigator.share({ text: shareText }).catch(() => undefined)
              }
            >
              Compartilhar de outro jeito
            </Button>
          ) : null}
        </section>
      ) : null}

      {me.status === "aprovado" ? (
        <Residents
          me={me}
          qr={residentsQr}
          onPoster={() => setPoster("moradores")}
          onChanged={onChanged}
        />
      ) : null}

      <section className="grid grid-cols-2 gap-3">
        <Stat
          label="Liberado para receber"
          value={formatBRL(Number(me.totals.liberado))}
          strong
        />
        <Stat label="Já recebido" value={formatBRL(Number(me.totals.pago))} />
        <Stat label="Aguardando 30 dias" value={String(me.totals.aguardando)} />
        <Stat label="Diaristas que já pagaram" value={String(me.totals.pagantes)} />
      </section>

      <section className="card-lar flex flex-col gap-2 p-5">
        <h2 className="text-[20px] font-extrabold">Quanto você ganha</h2>
        <p className="text-[17px] font-semibold">
          {formatBRL((price * rate) / 100)} por diarista, uma única vez, quando
          ela pagar a primeira mensalidade ({rate}%). Não é mensal. A partir da 10ª:{" "}
          {formatBRL((price * rate10) / 100)} ({rate10}%).
        </p>
        <p className="text-[15px] font-semibold text-stone">
          Liberado 30 dias após o primeiro pagamento, se ela continuar usando o Lustrei. Pix
          no dia 5 de cada mês, a partir de R$ 50.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-[20px] font-extrabold">
          Diaristas pelo seu link ({me.pros.length})
        </h2>
        {me.pros.length === 0 ? (
          <p className="rounded-2xl bg-card p-4 text-[17px] font-semibold text-stone">
            Ainda ninguém. Divulgue o link ou cole o cartaz em um lugar visível.
          </p>
        ) : null}
        {me.pros.map((pro, index) => (
          <div
            key={`${pro.name}-${index}`}
            className="card-lar flex items-center justify-between gap-3 p-4"
          >
            <span>
              <span className="block text-[18px] font-extrabold">
                {pro.name}
              </span>
              <span className="block text-[15px] font-semibold text-stone">
                {STAGE_LABEL[pro.stage] ?? pro.stage}
                {pro.stage === "aguardando" && pro.release_at
                  ? ` (${new Date(pro.release_at).toLocaleDateString("pt-BR")})`
                  : ""}
              </span>
            </span>
            {pro.amount ? (
              <span className="text-[18px] font-extrabold text-primary">
                {formatBRL(Number(pro.amount))}
              </span>
            ) : null}
          </div>
        ))}
      </section>

      {me.payouts.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-[20px] font-extrabold">Pagamentos recebidos</h2>
          {me.payouts.map((payout) => (
            <div
              key={payout.paid_at}
              className="flex justify-between rounded-2xl bg-card p-4 text-[17px] font-bold"
            >
              <span>
                {new Date(payout.paid_at).toLocaleDateString("pt-BR")}
              </span>
              <span>{formatBRL(Number(payout.amount))}</span>
            </div>
          ))}
        </section>
      ) : null}

      <section className="rounded-2xl bg-card p-4 text-[16px] font-semibold text-stone">
        <p>Responsável: {me.contact_name}</p>
        <p>Chave Pix: {me.pix_key}</p>
        <p className="mt-2">Para mudar algum dado, fale com o suporte.</p>
      </section>
    </Frame>
  );
}

/** Fase 2: página para os moradores pedirem faxina, com as diaristas do bairro. */
function Residents({
  me,
  qr,
  onPoster,
  onChanged,
}: {
  me: PartnerMe;
  qr: string | null;
  onPoster: () => void;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(!me.residents_enabled);
  const [city, setCity] = useState(me.city);
  const [neighborhood, setNeighborhood] = useState(me.neighborhood);
  const [street, setStreet] = useState(me.street);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const link = residentsLink(me.code);
  const shareText = `Moradores: agora temos uma página para pedir faxina para as diaristas que atendem ${me.neighborhood}. Você escolhe o dia e paga direto para a diarista: ${link}`;

  const save = async (enabled: boolean) => {
    setError(null);
    setSending(true);
    const problem = await saveResidents({
      enabled,
      city,
      neighborhood,
      street,
    });
    setSending(false);
    if (problem) return setError(problem);
    toast.success(
      enabled
        ? "Página dos moradores no ar!"
        : "Página dos moradores desligada.",
    );
    setEditing(false);
    onChanged();
  };

  return (
    <section className="card-lar flex flex-col gap-3 p-5">
      <h2 className="flex items-center gap-2 text-[20px] font-extrabold">
        <Building2 className="size-6 text-primary" aria-hidden="true" /> Página
        dos moradores
      </h2>
      <p className="text-[16px] font-semibold text-stone">
        Uma página para{" "}
        {me.kind === "condominio" ? "os moradores" : "seus clientes"} pedirem
        faxina com as diaristas do bairro, com o selo de parceiro do Lustrei. As
        diaristas indicadas por você aparecem primeiro.
      </p>
      {editing ? (
        <>
          <CityPicker value={city} onChange={setCity} />
          <NeighborhoodSelect
            city={city}
            value={neighborhood}
            onChange={setNeighborhood}
            label={me.kind === "condominio" ? "Bairro do condomínio" : "Bairro"}
          />
          <Field
            label="Rua e número (opcional)"
            hint="Já vem preenchido no pedido do morador."
          >
            <input
              className={inputClass}
              value={street}
              maxLength={120}
              onChange={(event) => setStreet(event.target.value)}
              placeholder="Ex.: Rua das Flores, 120"
            />
          </Field>
          {error ? (
            <p className="text-[17px] font-bold text-error">{error}</p>
          ) : null}
          <Button sending={sending} onClick={() => void save(true)}>
            {me.residents_enabled ? "Salvar" : "Ligar a página dos moradores"}
          </Button>
          {me.residents_enabled ? (
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
          ) : null}
        </>
      ) : (
        <>
          <p className="break-all rounded-xl bg-brand-pale p-3 text-[17px] font-bold text-primary">
            {link}
          </p>
          <p className="text-[16px] font-bold">
            {me.neighborhood}, {me.city} · {me.residents.pros === 1 ? "1 diarista atende" : `${me.residents.pros} diaristas atendem`} o bairro
          </p>
          <p className="rounded-xl bg-background p-3 text-[16px] font-semibold">
            <b>
              Diaristas do prédio ({me.residents.group.length}/
              {me.residents.slots} vagas):
            </b>{" "}
            {me.residents.group.length > 0
              ? me.residents.group.join(", ")
              : "ainda ninguém"}
            . As diaristas do bairro entram sozinhas quando há vaga; o Lustrei
            cuida de faltas e reclamações.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Stat
              label="Pedidos de moradores"
              value={String(me.residents.requests)}
            />
            <Stat
              label="Faxinas marcadas"
              value={String(me.residents.booked)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              icon={<Copy className="size-5" aria-hidden="true" />}
              onClick={() =>
                void navigator.clipboard
                  .writeText(link)
                  .then(() => toast.success("Link copiado!"))
              }
            >
              Copiar
            </Button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-14 items-center justify-center gap-2 rounded-[18px] bg-success px-4 text-[18px] font-extrabold text-primary-foreground"
            >
              <MessageCircle className="size-5" aria-hidden="true" /> WhatsApp
            </a>
          </div>
          <Button
            icon={<Printer className="size-5" aria-hidden="true" />}
            onClick={onPoster}
            disabled={!qr}
          >
            Cartaz para os moradores
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" onClick={() => setEditing(true)}>
              Mudar endereço
            </Button>
            <Button
              variant="ghost"
              sending={sending}
              onClick={() => void save(false)}
            >
              Desligar
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl p-4",
        strong ? "bg-primary text-primary-foreground" : "bg-card",
      )}
    >
      <p
        className={cn(
          "text-[14px] font-bold",
          strong ? "text-brand-soft" : "text-stone",
        )}
      >
        {label}
      </p>
      <p className="font-display text-[26px] font-extrabold leading-tight">
        {value}
      </p>
    </div>
  );
}

/** Cartaz A4 para o mural do condomínio ou a vitrine da imobiliária. */
function Cartaz({
  me,
  qr,
  link,
  onClose,
  residents = false,
}: {
  me: PartnerMe;
  qr: string;
  link: string;
  onClose: () => void;
  residents?: boolean;
}) {
  return (
    <main className="min-h-screen bg-white text-night">
      <div className="mx-auto flex max-w-[480px] gap-2 p-4 print:hidden">
        <Button variant="secondary" onClick={onClose}>
          Voltar
        </Button>
        <Button
          icon={<Printer className="size-5" aria-hidden="true" />}
          onClick={() => window.print()}
        >
          Imprimir
        </Button>
      </div>
      <article className="mx-auto flex max-w-[720px] flex-col items-center gap-5 px-8 py-10 text-center">
        <div className="flex items-center gap-3">
          <BrandMark className="size-14" />
          <span className="font-display text-[40px] font-extrabold">
            Lustrei
          </span>
        </div>
        {residents ? (
          <>
            <p className="rounded-full border-2 border-night px-5 py-2 text-[20px] font-extrabold">
              {me.kind === "condominio" ? "Condomínio parceiro" : "Parceiro"}{" "}
              Lustrei
            </p>
            <h1 className="font-display text-[44px] font-extrabold leading-[1.05]">
              Precisa de faxina?
            </h1>
            <p className="text-[26px] font-bold leading-snug">
              Diaristas que atendem {me.neighborhood}. Você vê o preço de cada
              uma, escolhe e paga direto para ela.
            </p>
            <p className="rounded-2xl bg-[#FFD166] px-6 py-3 text-[28px] font-extrabold">
              Peça pelo celular
            </p>
          </>
        ) : (
          <>
            <h1 className="font-display text-[44px] font-extrabold leading-[1.05]">
              Você é diarista?
            </h1>
            <p className="text-[26px] font-bold leading-snug">
              Receba pedidos de faxina perto de você. A cliente paga no Pix,
              direto para você.
            </p>
            <p className="rounded-2xl bg-[#FFD166] px-6 py-3 text-[28px] font-extrabold">
              30 dias grátis
            </p>
          </>
        )}
        <img src={qr} alt="" className="w-[300px]" />
        <p className="flex items-center gap-2 text-[20px] font-bold">
          <QrCode className="size-6" aria-hidden="true" /> Aponte a câmera do
          celular
        </p>
        <p className="break-all text-[18px] font-semibold">
          {link.replace(/^https?:\/\//, "")}
        </p>
        <p className="mt-4 text-[18px] font-bold text-[#476]">
          {residents
            ? `Para os moradores ${me.kind === "condominio" ? "do" : "de"} ${me.company_name}`
            : `Indicação de ${me.company_name}`}
        </p>
      </article>
    </main>
  );
}
