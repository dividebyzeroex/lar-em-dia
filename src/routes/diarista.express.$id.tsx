// Faxina express do lado da diarista: vê a busca, ajusta o preço, diz a que horas chega e aceita.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Clock3, Home, MapPin } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PriceStepper } from "@/components/lar/PriceStepper";
import { Button } from "@/components/lar/ui";
import { acceptExpress, whenText, expressCall, homeText, refuseExpress, type ExpressCall } from "@/lib/express";
import { formatBRLShort, hour, todayKey } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/express/$id")({ component: ExpressCallPage });

function ExpressCallPage() {
  useTitle("Faxina express · Lustrei");
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const { refresh } = useStore();
  const [call, setCall] = useState<ExpressCall | null | undefined>(undefined);
  const [price, setPrice] = useState(0);
  const [arrive, setArrive] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const filled = useRef(false);
  const won = call?.mine?.status === "aceita";

  const load = useCallback(async () => {
    const next = await expressCall(id);
    if (next === undefined) return;
    setCall(next);
    if (next && !filled.current) {
      filled.current = true;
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
      <Message title="Você foi escolhida!" text={`Faxina ${whenText(call!.date)}, às ${hour(mine!.arrive)}, em ${call!.neighborhood}, por ${formatBRLShort(mine!.price)}. O endereço e o WhatsApp da cliente já estão na sua agenda.`} action="Ver minha faxina" />
    );
  }
  if (mine?.status === "perdeu") return <Message title="Não foi desta vez" text="A cliente fechou com outra diarista ou cancelou. Seu dia continua livre." action="Voltar" />;
  if (!call || !call.open) return <Message title="Esta busca já acabou" text="Outra faxina pode aparecer. Deixe os avisos do celular ligados." action="Voltar" />;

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

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <div>
        <h1 className="font-display text-[32px] font-extrabold leading-tight">{review ? "A casa é maior: confirme o valor" : waiting ? "Esperando a cliente" : `Faxina para ${whenText(call.date)}. Você pode ir?`}</h1>
        <p className="mt-1 text-[18px] text-stone">
          {review ? "Ela quer fechar com você. Confirme o preço ou mude." : waiting ? `Ela já vê seu nome, seu preço e a hora. Ainda não está marcado: avisamos se ela fechar. Seu aceite vale ${isToday ? "20 minutos" : "6 horas"}.` : "A cliente está procurando agora. Ela ainda não confirmou com ninguém."}
        </p>
      </div>
      <div className="card-lar flex flex-col gap-2 p-5 text-[18px] font-bold">
        <p className="font-display text-[24px] font-extrabold">{call.service}</p>
        <p className="flex items-center gap-2">
          <MapPin className="size-5 text-primary" aria-hidden="true" /> {call.neighborhood}
        </p>
        <p className="flex items-center gap-2">
          <Home className="size-5 text-primary" aria-hidden="true" /> {review || call.bedrooms !== 2 || call.bathrooms !== 1 ? homeText(call.bedrooms, call.bathrooms) : `Até ${homeText(call.bedrooms, call.bathrooms)}`}
        </p>
        {waiting ? (
          <p className="flex items-center gap-2">
            <Clock3 className="size-5 text-primary" aria-hidden="true" /> Você chega às {hour(mine!.arrive)}, por {formatBRLShort(mine!.price)}
          </p>
        ) : null}
        {waiting || review ? null : <p className="text-[16px] text-stone">Se a casa for maior, você confirma outro valor antes de fechar.</p>}
      </div>
      {waiting ? null : !call.plan ? (
        <Link to="/diarista/plano" className="rounded-3xl bg-sol-tint p-5 text-[17px] font-bold text-warning">
          Seu plano está pausado. Por isso não dá para aceitar agora. Toque para ver.
        </Link>
      ) : (
        <>
          <section className="card-lar flex flex-col gap-3 p-5" aria-label="Seu preço">
            <h2 className="text-[19px] font-extrabold">Seu preço</h2>
            <PriceStepper value={price} min={call.minPrice} label="seu preço" onChange={setPrice} />
          </section>
          <section className="flex flex-col gap-2" aria-label="Hora de chegada">
            <h2 className="text-[19px] font-extrabold">Chego às</h2>
            <div className={cn("grid gap-2", times.length > 3 ? "grid-cols-4" : "grid-cols-3")}>
              {times.map((time) => (
                <button key={time} type="button" aria-pressed={time === arrive} onClick={() => setArrive(time)} className={cn("min-h-14 rounded-2xl border-2 text-[20px] font-extrabold", time === arrive ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card")}>
                  {hour(time)}
                </button>
              ))}
            </div>
            {times.length === 0 ? <p className="text-[17px] font-bold text-stone">Já não dá tempo de chegar nesse dia.</p> : null}
          </section>
          {error ? <p role="alert" className="text-[17px] font-bold text-error-deep">{error}</p> : null}
          <Button variant="success" className="min-h-16 text-[21px]" sending={busy} disabled={!times.includes(arrive)} onClick={() => void accept()}>
            {review ? `Confirmar ${formatBRLShort(price)}` : `Aceitar por ${formatBRLShort(price)}`}
          </Button>
        </>
      )}
      <button type="button" onClick={() => void refuse()} className="min-h-12 text-[18px] font-extrabold text-primary underline underline-offset-4">
        {waiting ? "Não posso mais ir" : "Hoje não posso"}
      </button>
    </div>
  );
}

function Message({ title, text, action }: { title: string; text: string; action: string }) {
  return (
    <div className="flex min-h-[600px] flex-col items-center justify-center gap-4 px-5 pt-24 text-center" role="status">
      <h1 className="font-display text-3xl font-extrabold">{title}</h1>
      <p className="text-[18px] text-stone">{text}</p>
      <Link to="/diarista" className="flex min-h-12 items-center text-[18px] font-extrabold text-primary underline">
        {action}
      </Link>
    </div>
  );
}
