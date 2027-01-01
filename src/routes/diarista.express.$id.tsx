// Faxina express do lado da diarista: vê a busca, ajusta o preço, diz a que horas chega e aceita.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { House, type HouseShape } from "@/components/lar/House";
import { Round } from "@/components/lar/HouseStart";
import { PayoutLine, TwoPrices, useProGets } from "@/components/lar/PayoutLine";
import { MAX_PRICE } from "@/components/lar/PriceStepper";
import { Pill } from "@/components/lar/Scene";
import { Button } from "@/components/lar/ui";
import { acceptContato, contatoCall, type ContatoCall } from "@/lib/expressContato";
import { acceptExpress, whenText, expressCall, homeText, refuseExpress, type ExpressCall } from "@/lib/express";
import { formatBRLShort, hour, todayKey, whatsappLink } from "@/lib/model";
import { formatMoney } from "@/lib/rules";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/express/$id")({ component: ExpressCallPage });

/** A busca só com nome e WhatsApp tem tela própria; as outras seguem como sempre. */
function ExpressCallPage() {
  useTitle("Faxina express · Lustrei");
  const { id } = Route.useParams();
  const [kind, setKind] = useState<"whats" | "antigo" | null>(null);
  useEffect(() => {
    let alive = true;
    void contatoCall(id).then((call) => alive && setKind(call ? "whats" : "antigo"));
    return () => {
      alive = false;
    };
  }, [id]);
  if (kind === null) return <p className="px-5 pt-28 text-[18px] font-bold text-stone" role="status">Abrindo a busca…</p>;
  return kind === "whats" ? <ContatoCallPage id={id} /> : <LegacyCallPage id={id} />;
}

/** Sem preço: ela diz se pode ir e a que horas. Escolhida, recebe o WhatsApp da cliente. */
function ContatoCallPage({ id }: { id: string }) {
  const navigate = useNavigate();
  const [call, setCall] = useState<ContatoCall | null | undefined>(undefined);
  const [arrive, setArrive] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const filled = useRef(false);

  const load = useCallback(async () => {
    const next = await contatoCall(id);
    if (next === undefined) return;
    setCall(next);
    if (next && !filled.current) {
      filled.current = true;
      setArrive(next.mine && next.mine.status !== "recusada" ? next.mine.arrive : (next.slots[0] ?? ""));
    }
  }, [id]);

  useEffect(() => {
    void load();
    const visible = () => document.visibilityState === "visible" && void load();
    const timer = window.setInterval(visible, 5000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load]);

  if (call === undefined) return <p className="px-5 pt-28 text-[18px] font-bold text-stone" role="status">Abrindo a busca…</p>;
  const mine = call?.mine ?? null;
  if (mine?.status === "aceita" && call?.client) {
    const { client } = call;
    const first = client.name.split(" ")[0] || "a cliente";
    const hello = `Oi, ${first}! Aqui é a diarista que você escolheu no Lustrei para a faxina de ${whenText(call.date)}. Em que bairro você mora e como é a sua casa?`;
    return (
      <div className="overflow-x-clip px-5 pb-8 pt-24" role="status">
        <h1 className="font-display text-[clamp(32px,9vw,44px)] font-bold leading-[1.02] tracking-[-0.03em]">Você foi escolhida!</h1>
        <p className="mt-2.5 text-[19px] font-medium leading-snug">
          {client.name} quer faxina {whenText(call.date)}, a partir das {hour(mine.arrive)}. Chame no WhatsApp para combinar o bairro, a casa e o preço. Ela paga direto a você.
        </p>
        <House house={{ bedrooms: 2, bathrooms: 1 }} shine className="mt-5 h-[min(62vw,320px)]" />
        <a href={whatsappLink(client.phone, hello)} target="_blank" rel="noreferrer" className="mt-8 flex min-h-16 items-center justify-center rounded-[18px] bg-primary px-5 text-[21px] font-bold text-primary-foreground">
          Chamar {first} no WhatsApp
        </a>
        <Link to="/diarista" className="mx-auto mt-3 flex min-h-12 items-center justify-center text-[18px] font-semibold underline decoration-2 underline-offset-[5px]">
          Voltar
        </Link>
      </div>
    );
  }
  if (mine?.status === "perdeu") return <Message title="Não foi desta vez" text="A cliente escolheu outra diarista ou cancelou. Seu dia continua livre." action="Voltar" />;
  if (!call || !call.open) return <Message title="Esta busca já acabou" text="Outra faxina pode aparecer. Deixe os avisos do celular ligados." action="Voltar" />;

  const waiting = mine?.status === "ativa";
  const accept = async () => {
    setBusy(true);
    setError("");
    const result = await acceptContato(id, arrive);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      void load();
      return;
    }
    setCall(result.call);
    toast.success("Você disse que pode ir", { description: "Se a cliente escolher você, mandamos o WhatsApp dela." });
  };
  const refuse = async () => {
    await refuseExpress(id);
    toast(waiting ? "Você desistiu desta faxina" : "Tudo bem, fica para a próxima");
    void navigate({ to: "/diarista" });
  };
  return (
    <div className="overflow-x-clip px-5 pb-8 pt-24">
      <h1 className="font-display text-[clamp(30px,8.6vw,40px)] font-bold leading-[1.02] tracking-[-0.03em]">
        {waiting ? "Enviado. A cliente está vendo" : `Faxina ${whenText(call.date)} em São Paulo`}
      </h1>
      <p className="mt-2.5 text-[19px] font-medium leading-snug">
        {waiting
          ? `Você chega às ${hour(mine!.arrive)}. Se ela escolher você, mandamos o WhatsApp dela. Seu dia continua livre até lá.`
          : `${call.service}. Se a cliente escolher você, vocês combinam o bairro, a casa e o preço no WhatsApp.`}
      </p>
      <House house={{ bedrooms: 2, bathrooms: 1 }} className="mb-[5px] mt-4 h-[min(56vw,280px)]" />
      <div className="flex flex-col gap-4 pt-6">
        {waiting ? null : !call.plan ? (
          <Link to="/diarista/plano" className="rounded-[22px] bg-sol p-5 text-[18px] font-bold">
            Seu plano está pausado. Por isso não dá para aceitar agora. Toque para ver.
          </Link>
        ) : (
          <>
            <section aria-label="Hora de chegada">
              <p className="mb-2 text-[18px] font-medium">Chego às</p>
              <div className="flex flex-wrap gap-1.5">
                {call.slots.map((time) => (
                  <Pill key={time} on={time === arrive} onClick={() => setArrive(time)}>
                    {hour(time)}
                  </Pill>
                ))}
              </div>
              {call.slots.length === 0 ? <p className="text-[17px] font-bold">Já não dá tempo de chegar nesse dia.</p> : null}
            </section>
            {error ? <p role="alert" className="text-[17px] font-bold text-error-deep">{error}</p> : null}
            <Button className="min-h-16 text-[22px]" sending={busy} disabled={!call.slots.includes(arrive)} onClick={() => void accept()}>
              Posso ir
            </Button>
          </>
        )}
        <button type="button" onClick={() => void refuse()} className="mx-auto min-h-12 text-[18px] font-semibold underline decoration-2 underline-offset-[5px]">
          {waiting ? "Não posso mais ir" : "Não posso ir"}
        </button>
      </div>
    </div>
  );
}

function LegacyCallPage({ id }: { id: string }) {
  const navigate = useNavigate();
  const { refresh } = useStore();
  const [call, setCall] = useState<ExpressCall | null | undefined>(undefined);
  const [price, setPrice] = useState(0);
  const [arrive, setArrive] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const filled = useRef(false);
  const won = call?.mine?.status === "aceita";
  const proGets = useProGets();

  const load = useCallback(async () => {
    const next = await expressCall(id);
    if (next === undefined) return;
    setCall(next);
    if (next && !filled.current) {
      filled.current = true;
      if (next.fixed) {
        setPrice(next.fixed.price);
        setArrive(next.fixed.arrive);
        return;
      }
      setPrice(next.mine && next.mine.status !== "recusada" ? next.mine.price : Math.max(next.usual ?? 0, next.minPrice));
      setArrive(next.mine && next.mine.status !== "recusada" ? next.mine.arrive : (next.slots[0] ?? ""));
    }
  }, [id]);

  useEffect(() => {
    void load();
    const visible = () => document.visibilityState === "visible" && void load();
    const timer = window.setInterval(visible, 5000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load]);

  // Escolhida: a faxina já entrou na agenda.
  useEffect(() => {
    if (won) void refresh();
  }, [won, refresh]);

  if (call === undefined) return <p className="px-5 pt-28 text-[18px] font-bold text-stone" role="status">Abrindo a busca…</p>;

  const mine = call?.mine ?? null;
  if (won) {
    return (
      <Message title="Você foi escolhida!" text={`Faxina ${whenText(call!.date)}, às ${hour(mine!.arrive)}, em ${call!.neighborhood}. Você recebe ${formatMoney(call!.fixed ? call!.fixed.gets : proGets({ lance: mine!.price, date: call!.date }))}. O endereço e o WhatsApp da cliente já estão na sua agenda.`} action="Ver minha faxina" house={call!} />
    );
  }
  if (mine?.status === "perdeu") return <Message title="Não foi desta vez" text="A cliente fechou com outra diarista ou cancelou. Seu dia continua livre." action="Voltar" />;
  if (!call || !call.open) return <Message title="Esta busca já acabou" text="Outra faxina pode aparecer. Deixe os avisos do celular ligados." action="Voltar" />;

  if (call.fixed) {
    const take = async () => {
      setBusy(true);
      setError("");
      const result = await acceptExpress(id, call.fixed!.price, call.fixed!.arrive);
      setBusy(false);
      if (result.ok) return setCall(result.call);
      setError(result.error);
      void load();
    };
    return (
      <div className="overflow-x-clip px-5 pb-8 pt-24">
        <h1 className="font-display text-[clamp(30px,8.6vw,40px)] font-bold leading-[1.02] tracking-[-0.03em]">Faxina já paga em {call.neighborhood}</h1>
        <p className="mt-2.5 text-[19px] font-medium leading-snug">
          {call.service}, {homeText(call.bedrooms, call.bathrooms)}, {whenText(call.date)}, às {hour(call.fixed.arrive)}. A primeira que aceitar fica.
        </p>
        <House house={call} className="mb-[5px] mt-4 h-[min(56vw,280px)]" />
        <div className="flex flex-col gap-4 pt-6">
          <TwoPrices client={call.fixed.price} pro={call.fixed.gets} />
          <p className="text-[17px] leading-snug">O valor e a hora são fixos. Fazemos o seu Pix em até 3 dias úteis depois da faxina. Você não cobra nada da cliente.</p>
          {!call.plan ? (
            <Link to="/diarista/plano" className="rounded-[22px] bg-sol p-5 text-[18px] font-bold">
              Seu plano está pausado. Por isso não dá para aceitar agora. Toque para ver.
            </Link>
          ) : (
            <Button className="min-h-16 text-[22px]" sending={busy} onClick={() => void take()}>
              Aceitar e receber {formatMoney(call.fixed.gets)}
            </Button>
          )}
          {error ? <p role="alert" className="text-[17px] font-bold text-error-deep">{error}</p> : null}
          <button type="button" onClick={() => void refuseExpress(id).then(() => navigate({ to: "/diarista" }))} className="mx-auto min-h-12 text-[18px] font-semibold underline decoration-2 underline-offset-[5px]">
            Não posso ir
          </button>
        </div>
      </div>
    );
  }

  const isToday = call.date === todayKey();
  const waiting = mine?.status === "ativa";
  const review = mine?.status === "rever";
  const times = review && mine && !call.slots.includes(mine.arrive) ? [mine.arrive, ...call.slots] : call.slots;

  const accept = async () => {
    setBusy(true);
    setError("");
    const result = await acceptExpress(id, price, arrive);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      void load();
      return;
    }
    setCall(result.call);
    toast.success(review ? "Valor confirmado" : "Você aceitou", { description: "A cliente já está vendo o seu nome e o seu preço." });
  };
  const refuse = async () => {
    await refuseExpress(id);
    toast(waiting ? "Você desistiu desta faxina" : "Tudo bem, fica para a próxima");
    void navigate({ to: "/diarista" });
  };

  const down = () => setPrice((value) => Math.max(call.minPrice, value - 10));
  const up = () => setPrice((value) => Math.min(MAX_PRICE, value + 10));
  return (
    <div className="overflow-x-clip px-5 pb-8 pt-24">
      <h1 className="font-display text-[clamp(30px,8.6vw,40px)] font-bold leading-[1.02] tracking-[-0.03em]">
        {review ? "A casa é maior. Confirme o valor" : waiting ? "Enviado. A cliente está vendo" : `Faxina em ${call.neighborhood}, ${whenText(call.date)}`}
      </h1>
      <p className="mt-2.5 text-[19px] font-medium leading-snug">
        {review
          ? `Ela quer fechar com você. A casa tem ${homeText(call.bedrooms, call.bathrooms)}.`
          : waiting
            ? `${formatBRLShort(mine!.price)}, chegando às ${hour(mine!.arrive)}. Seu dia continua livre até ela confirmar. Seu aceite vale ${isToday ? "20 minutos" : "6 horas"}.`
            : `${call.service}, ${homeText(call.bedrooms, call.bathrooms)}. A cliente está procurando agora.`}
      </p>
      <House house={call} className="mb-[5px] mt-4 h-[min(56vw,280px)]" />
      <div className="flex flex-col gap-4 pt-6">
        {waiting ? null : !call.plan ? (
          <Link to="/diarista/plano" className="rounded-[22px] bg-sol p-5 text-[18px] font-bold">
            Seu plano está pausado. Por isso não dá para aceitar agora. Toque para ver.
          </Link>
        ) : (
          <>
            <section aria-label="Seu preço">
              <p className="text-[18px] font-medium">Seu preço</p>
              <div className="flex items-center justify-between gap-3">
                <strong className="whitespace-nowrap font-display text-[58px] font-bold leading-none tracking-[-0.04em]" aria-live="polite">
                  {formatBRLShort(price)}
                </strong>
                <span className="flex gap-2">
                  <Round label="Menos 10 reais" disabled={price <= call.minPrice} onClick={down}>
                    <Minus className="size-6" strokeWidth={3} aria-hidden="true" />
                  </Round>
                  <Round label="Mais 10 reais" disabled={price >= MAX_PRICE} onClick={up}>
                    <Plus className="size-6" strokeWidth={3} aria-hidden="true" />
                  </Round>
                </span>
              </div>
              <p className="mt-2 text-[16px] leading-snug">O mínimo desta faxina é {formatBRLShort(call.minPrice)}.</p>
              <div className="mt-3">
                <PayoutLine price={price} date={call.date} />
              </div>
            </section>
            <section aria-label="Hora de chegada">
              <p className="mb-2 text-[18px] font-medium">Chego às</p>
              <div className="flex flex-wrap gap-1.5">
                {times.map((time) => (
                  <Pill key={time} on={time === arrive} onClick={() => setArrive(time)}>
                    {hour(time)}
                  </Pill>
                ))}
              </div>
              {times.length === 0 ? <p className="text-[17px] font-bold">Já não dá tempo de chegar nesse dia.</p> : null}
            </section>
            {error ? <p role="alert" className="text-[17px] font-bold text-error-deep">{error}</p> : null}
            <Button className="min-h-16 text-[22px]" sending={busy} disabled={!times.includes(arrive)} onClick={() => void accept()}>
              {review ? `Confirmar ${formatBRLShort(price)}` : `Aceitar por ${formatBRLShort(price)}`}
            </Button>
          </>
        )}
        <button type="button" onClick={() => void refuse()} className="mx-auto min-h-12 text-[18px] font-semibold underline decoration-2 underline-offset-[5px]">
          {waiting ? "Não posso mais ir" : "Não posso ir"}
        </button>
      </div>
    </div>
  );
}

/** Com a casa: ela foi escolhida, e a casa brilha. */
function Message({ title, text, action, house }: { title: string; text: string; action: string; house?: HouseShape }) {
  return (
    <div className="overflow-x-clip px-5 pb-8 pt-24" role="status">
      <h1 className="font-display text-[clamp(32px,9vw,44px)] font-bold leading-[1.02] tracking-[-0.03em]">{title}</h1>
      <p className="mt-2.5 text-[19px] font-medium leading-snug">{text}</p>
      {house ? <House house={house} shine className="mt-5 h-[min(62vw,320px)]" /> : null}
      <Link to="/diarista" className="mt-8 flex min-h-16 items-center justify-center rounded-[18px] bg-primary px-5 text-[21px] font-bold text-primary-foreground">
        {action}
      </Link>
    </div>
  );
}
