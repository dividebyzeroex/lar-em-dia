// "O Lustrei escolhe por mim": a cliente diz até quanto paga e o sistema escolhe a diarista.
import { Check, Sparkles } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AddressField } from "@/components/lar/AddressCard";
import { ProSummary, StatusLine } from "@/components/lar/ClientShell";
import { Button, inputClass, Sheet } from "@/components/lar/ui";
import { addressProblem, cleanAddress } from "@/lib/address";
import { setRequestAddress, setRequestAuto, type AutoChoice, type BidView, type RequestView } from "@/lib/market";
import { firstName, formatBRLShort } from "@/lib/model";
import { cn } from "@/lib/utils";

const TOP = 5000;
const tens = (value: number) => Math.ceil(value / 10) * 10;

/** O que falta no valor, em palavras simples. Vazio quando está certo. */
export function maxPriceProblem(value: number, minPrice: number): string {
  if (!value) return "Toque em um valor ou escreva outro.";
  if (value < minPrice) return `O mínimo dessa faxina é ${formatBRLShort(minPrice)}.`;
  return value > TOP ? "Confira o valor. Ele parece alto demais." : "";
}

/** "hoje às 15:40", "amanhã às 9:00". */
export function momentText(iso: string | null | undefined): string {
  const at = new Date(iso ?? "");
  if (Number.isNaN(at.getTime())) return "";
  const day = at.toDateString();
  const now = Date.now();
  const when = day === new Date(now).toDateString() ? "hoje" : day === new Date(now + 864e5).toDateString() ? "amanhã" : at.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric" });
  return `${when} às ${at.toLocaleTimeString("pt-BR", { hour: "numeric", minute: "2-digit" })}`;
}

/** Até quanto ela paga: três valores prontos e um campo para outro. `from`: o menor valor que faz sentido oferecer. */
export function MaxPrice({ value, onChange, from, error }: { value: number; onChange: (value: number) => void; from: number; error?: string | undefined }) {
  const options = [...new Set([tens(from * 1.1), tens(from * 1.25), tens(from * 1.5)])];
  const [typing, setTyping] = useState(value > 0 && !options.includes(value));
  const chip = (on: boolean) => cn("min-h-14 rounded-2xl border-2 px-2 text-[18px] font-extrabold transition active:scale-[0.95]", on ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card");
  return (
    <div id="campo-maximo" className="flex flex-col gap-2">
      <p className="text-[17px] font-extrabold">Até quanto você quer pagar?</p>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Até quanto você quer pagar?">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={!typing && value === option}
            className={chip(!typing && value === option)}
            onClick={() => {
              setTyping(false);
              onChange(option);
            }}
          >
            {formatBRLShort(option)}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={typing}
          className={chip(typing)}
          onClick={() => {
            setTyping(true);
            onChange(0);
          }}
        >
          Outro valor
        </button>
      </div>
      {typing ? (
        <label className="flex items-center gap-2 text-[18px] font-extrabold">
          R$
          <input
            className={cn(inputClass, "min-h-12 text-[18px]")}
            value={value || ""}
            onChange={(event) => onChange(Number(event.target.value.replace(/[.,]\d{0,2}$/, "").replace(/\D/g, "").slice(0, 5)))}
            inputMode="numeric"
            aria-label="Outro valor, em reais"
            placeholder={String(options[1])}
          />
        </label>
      ) : null}
      {error ? <p className="text-[16px] font-bold text-error-deep" role="alert">{error}</p> : null}
    </div>
  );
}

function Option({ on, title, text, onClick }: { on: boolean; title: string; text: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn("flex min-h-16 items-start gap-3 rounded-2xl border-2 p-3 text-left transition active:scale-[0.98]", on ? "border-primary bg-brand-pale" : "border-mist bg-card")}
    >
      <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border-2", on ? "border-primary bg-primary text-primary-foreground" : "border-stone")}>
        {on ? <Check className="size-4" aria-hidden="true" /> : null}
      </span>
      <span>
        <span className="block text-[18px] font-extrabold">{title}</span>
        <span className="block text-[16px] font-semibold text-stone">{text}</span>
      </span>
    </button>
  );
}

/** No fim do pedido: ela escolhe, ou o Lustrei escolhe por ela. */
export function WhoChooses({ auto, onAuto, max, onMax, minPrice, error }: { auto: boolean; onAuto: (auto: boolean) => void; max: number; onMax: (value: number) => void; minPrice: number; error?: string | undefined }) {
  return (
    <section className="card-lar flex flex-col gap-3 p-4" aria-labelledby="quem-escolhe">
      <h2 id="quem-escolhe" className="text-[18px] font-extrabold">Quem escolhe a diarista?</h2>
      <div role="radiogroup" aria-labelledby="quem-escolhe" className="flex flex-col gap-2">
        <Option on={!auto} title="Eu quero escolher" text="Você vê o preço e o perfil de cada uma." onClick={() => onAuto(false)} />
        <Option on={auto} title="O Lustrei escolhe por mim" text="Grátis. Você diz até quanto paga e a gente escolhe." onClick={() => onAuto(true)} />
      </div>
      {auto ? (
        <div className="bubble-in flex flex-col gap-3">
          <MaxPrice value={max} onChange={onMax} from={minPrice} error={error} />
          <p className="text-[16px] font-semibold text-stone">Olhamos a nota, as faxinas já feitas e o preço. Mandamos o nome dela para você, e você ainda pode trocar antes de marcar.</p>
        </div>
      ) : null}
    </section>
  );
}

/** Liga a escolha automática ou muda o valor, com o pedido já feito. */
function AutoSheet({ request, open, onClose, onDone }: { request: RequestView; open: boolean; onClose: () => void; onDone: () => void }) {
  const cheapest = request.bids.length ? Math.min(...request.bids.map((bid) => bid.price)) : 0;
  const [max, setMax] = useState(0);
  const [address, setAddress] = useState(request.address);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const needAddress = Boolean(addressProblem(request.address));
  const problem = maxPriceProblem(max, request.minPrice);

  const save = async () => {
    setTried(true);
    if (problem || (needAddress && addressProblem(address))) return;
    setBusy(true);
    const saved = needAddress && cleanAddress(address) !== request.address ? await setRequestAddress(request.id, address, Boolean(request.receiver)) : ({ ok: true } as const);
    const result = saved.ok ? await setRequestAuto(request.id, max) : saved;
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    onClose();
    onDone();
  };

  return (
    <Sheet open={open} title="O Lustrei escolhe por mim" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-[17px]">
          {cheapest ? `O menor preço até agora é ${formatBRLShort(cheapest)}. ` : ""}Escolhemos entre as diaristas que cabem no seu valor. É grátis, e você ainda pode trocar antes de marcar.
        </p>
        <MaxPrice value={max} onChange={setMax} from={Math.max(request.minPrice, cheapest)} error={tried && problem ? problem : undefined} />
        {needAddress ? <AddressField value={address} onChange={setAddress} neighborhood={request.neighborhood} error={tried ? addressProblem(address) || undefined : undefined} /> : null}
        <Button client variant="success" sending={busy} onClick={() => void save()}>
          Escolher por mim
        </Button>
      </div>
    </Sheet>
  );
}

const linkButton = "min-h-11 self-start text-left text-[16px] font-extrabold text-primary underline underline-offset-4";

/** Convite para deixar a escolha com o Lustrei, para quem ainda não escolheu. */
export function AutoOffer({ request, onDone }: { request: RequestView; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="flex flex-col gap-2 rounded-3xl bg-brand-pale p-4 text-brand-deep" aria-labelledby="escolhe-por-mim">
      <h2 id="escolhe-por-mim" className="flex items-center gap-2 text-[19px] font-extrabold">
        <Sparkles className="size-6 shrink-0 text-primary" aria-hidden="true" /> {request.bids.length > 0 ? "Está em dúvida?" : "Não quer escolher?"}
      </h2>
      <p className="text-[16px] font-semibold">Diga até quanto quer pagar e o Lustrei escolhe a diarista por você. É grátis.</p>
      <Button client variant="secondary" onClick={() => setOpen(true)}>
        Escolher por mim
      </Button>
      <AutoSheet request={request} open={open} onClose={() => setOpen(false)} onDone={onDone} />
    </section>
  );
}

/** Enquanto o Lustrei cuida: o valor combinado, com a saída para mudar ou escolher ela mesma. */
export function AutoTerms({ request, auto, onDone }: { request: RequestView; auto: AutoChoice; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const missed = auto.state === "sem_valor";
  const cheapest = request.bids.length ? Math.min(...request.bids.map((bid) => bid.price)) : 0;
  return (
    <section className={cn("flex flex-col gap-1 rounded-3xl p-4", missed ? "bg-sol-tint" : "bg-brand-pale text-brand-deep")} aria-label="O Lustrei escolhe por você">
      {missed ? <h2 className="text-[20px] font-extrabold">Nenhum preço coube em <span className="whitespace-nowrap">{formatBRLShort(auto.max)}</span></h2> : <h2 className="text-[18px] font-extrabold">Você paga até <span className="whitespace-nowrap">{formatBRLShort(auto.max)}</span></h2>}
      <p className="text-[16px] font-semibold">
        {missed
          ? `${cheapest ? `O menor é ${formatBRLShort(cheapest)}. ` : ""}Aumente o valor ou escolha uma diarista abaixo. Se chegar um preço que cabe, escolhemos e avisamos você.`
          : "Mandamos o nome, o preço e o perfil da diarista antes de marcar."}
      </p>
      {missed ? (
        <Button client className="mt-2" onClick={() => setOpen(true)}>
          Aumentar o valor
        </Button>
      ) : (
        <div className="flex flex-wrap gap-x-5">
          <button type="button" className={linkButton} onClick={() => setOpen(true)}>
            Mudar o valor
          </button>
          <TurnOff request={request} onDone={onDone}>
            Eu quero escolher
          </TurnOff>
        </div>
      )}
      <AutoSheet request={request} open={open} onClose={() => setOpen(false)} onDone={onDone} />
    </section>
  );
}

function TurnOff({ request, onDone, children }: { request: RequestView; onDone: () => void; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const stop = async () => {
    setBusy(true);
    const result = await setRequestAuto(request.id, null);
    setBusy(false);
    if (!result.ok) toast.error(result.error);
    onDone();
  };
  return (
    <button type="button" disabled={busy} className={linkButton} onClick={() => void stop()}>
      {children}
    </button>
  );
}

/** A diarista que o Lustrei escolheu, com o tempo que ela tem para trocar. */
export function AutoPicked({ request, auto, bid, busy, onConfirm, onDone, profile }: { request: RequestView; auto: AutoChoice; bid: BidView; busy: boolean; onConfirm: () => void; onDone: () => void; profile: ReactNode }) {
  const name = firstName(bid.pro.fullName);
  const until = momentText(auto.confirmAt);
  return (
    <section className="flex flex-col gap-3" aria-labelledby="escolhida-titulo">
      <h1 id="escolhida-titulo" className="font-display text-[30px] font-extrabold leading-tight">Escolhemos {name} para você</h1>
      <StatusLine tone="ok">Se estiver bom, não precisa fazer nada. A faxina fica marcada {until}.</StatusLine>
      <article className="card-lar flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <ProSummary pro={bid.pro} />
          <span className="shrink-0 whitespace-nowrap font-display text-[28px] font-extrabold text-primary">{formatBRLShort(bid.price)}</span>
        </div>
        {bid.message ? <p className="rounded-2xl bg-foam p-3 text-[16px]">“{bid.message}”</p> : null}
        {profile}
        <Button client variant="success" sending={busy} icon={<Check className="size-5" aria-hidden="true" />} onClick={onConfirm}>
          Quero {name}, pode marcar
        </Button>
        <TurnOff request={request} onDone={onDone}>
          Quero escolher outra
        </TurnOff>
      </article>
      <p className="text-[15px] font-bold text-stone">Você paga direto para ela, no Pix, depois da faxina. Seu telefone e endereço só vão para ela quando a faxina ficar marcada.</p>
    </section>
  );
}
