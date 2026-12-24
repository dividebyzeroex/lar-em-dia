// Página da pessoa de confiança: as faxinas de hoje da diarista, com chegada, saída e pedido de ajuda.
import { createFileRoute, Link } from "@tanstack/react-router";
import { BellRing, Check, Clock3, Loader2, MapPin, MessageCircle, Phone, Siren } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Shell } from "@/components/lar/ClientShell";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { hour, onlyDigits, whatsappLink } from "@/lib/model";
import { getWatchPage, setWatchEmail, type WatchedJob, type WatchPage } from "@/lib/safety";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/acompanhar/$code")({ component: Acompanhar });

const clock = (iso: string) => hour(new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }));

function statusOf(job: WatchedJob, pro: string): { text: string; tone: string } {
  if (job.helpAt) return { text: `${pro} pediu ajuda às ${clock(job.helpAt)}`, tone: "bg-error-bg text-error-deep" };
  if (job.leftAt) return { text: `${pro} saiu bem às ${clock(job.leftAt)}`, tone: "bg-success-bg text-success-deep" };
  if (job.paid) return { text: "A faxina terminou e já foi paga", tone: "bg-success-bg text-success-deep" };
  if (job.arrivedAt) return { text: `${pro} chegou às ${clock(job.arrivedAt)}`, tone: "bg-brand-pale text-brand-deep" };
  if (job.late) return { text: "Ainda não marcou a chegada. Pode ser só esquecimento.", tone: "bg-warning-bg text-warning" };
  return { text: "Ainda não chegou", tone: "bg-warm-bg text-foreground" };
}

function Acompanhar() {
  const { code } = Route.useParams();
  const [page, setPage] = useState<WatchPage | null | "erro" | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [updated, setUpdated] = useState("");
  const pro = page && page !== "erro" ? page.pro : "";
  useTitle(pro ? `Acompanhar ${pro} · Lustrei` : "Acompanhar · Lustrei");

  const load = useCallback(async () => {
    const next = await getWatchPage(code);
    // Sem internet por um instante: mantém o que já está na tela.
    setPage((now) => (next === "erro" && now && now !== "erro" ? now : next));
    if (next !== "erro") setUpdated(clock(new Date().toISOString()));
  }, [code]);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 45000);
    const onShow = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [load]);

  const save = async (value: string) => {
    setBusy(true);
    const result = await setWatchEmail(code, value);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success(value ? "Avisos ligados. Confira o seu e-mail." : "Avisos desligados.");
    setEmail("");
    void load();
  };

  if (page === undefined) {
    return (
      <Shell demo={false}>
        <div className="flex flex-1 items-center justify-center text-primary" role="status">
          <Loader2 className="size-10 animate-spin" aria-hidden="true" />
          <span className="sr-only">Carregando</span>
        </div>
      </Shell>
    );
  }
  if (page === null || page === "erro") {
    return (
      <Shell demo={false}>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <h1 className="font-display text-3xl font-extrabold">{page === null ? "Este link não vale mais" : "Não conseguimos abrir agora"}</h1>
          <p className="text-[18px] text-stone">{page === null ? "Peça um link novo para quem mandou." : "Confira a internet e tente de novo."}</p>
          {page === "erro" ? (
            <Button client full={false} onClick={() => void load()}>
              Tentar de novo
            </Button>
          ) : null}
        </div>
      </Shell>
    );
  }

  const help = page.jobs.some((job) => job.helpAt);
  return (
    <Shell demo={false}>
      <div className="flex flex-1 flex-col gap-5 bg-foam px-5 pb-10 pt-6">
        <div>
          <h1 className="font-display text-[32px] font-extrabold leading-tight">Faxinas de {pro} hoje</h1>
          <p className="mt-2 text-[17px] font-semibold text-stone">Oi, {page.name}! A página se atualiza sozinha. Última vez: {updated}.</p>
        </div>

        {help ? (
          <section className="flex flex-col gap-3 rounded-3xl border-2 border-error bg-card p-5" aria-label="Pedido de ajuda">
            <p className="flex items-center gap-2 font-display text-[24px] font-extrabold text-error-deep">
              <Siren className="size-7 shrink-0" aria-hidden="true" /> {pro} pediu ajuda
            </p>
            <a href={`tel:+55${onlyDigits(page.phone)}`} className="flex min-h-14 items-center justify-center gap-2 rounded-[18px] bg-error px-4 text-[18px] font-extrabold text-primary-foreground">
              <Phone className="size-5" aria-hidden="true" /> Ligar para {pro}
            </a>
            <p className="text-[17px] font-bold">Se ninguém atender ou houver perigo, ligue 190 e passe o endereço abaixo.</p>
          </section>
        ) : null}

        {page.jobs.length === 0 ? (
          <p className="card-lar p-5 text-[18px]">Nenhuma faxina marcada para hoje.</p>
        ) : (
          page.jobs.map((job, index) => {
            const status = statusOf(job, pro);
            return (
              <article key={index} className="card-lar flex flex-col gap-3 p-5">
                <h2 className="flex items-center gap-2 text-[20px] font-extrabold">
                  <MapPin className="size-5 shrink-0 text-primary" aria-hidden="true" /> {job.neighborhood || "São Paulo"}
                </h2>
                {job.address ? <p className="text-[18px] font-bold">{job.address}</p> : null}
                <p className="flex items-center gap-2 text-[17px]">
                  <Clock3 className="size-5 shrink-0 text-primary" aria-hidden="true" /> Das {hour(job.start)} até perto das {hour(job.end)}
                </p>
                <p className={cn("rounded-2xl p-3 text-[17px] font-extrabold", status.tone)}>{status.text}</p>
              </article>
            );
          })
        )}

        <a
          href={whatsappLink(page.phone, `Oi, ${pro}! Está tudo bem?`)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-14 items-center justify-center gap-2 rounded-[18px] border-2 border-mist bg-card px-4 text-[17px] font-extrabold text-success"
        >
          <MessageCircle className="size-5" aria-hidden="true" /> Falar com {pro}
        </a>

        <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="avisos-email">
          <h2 id="avisos-email" className="flex items-center gap-2 font-display text-[24px] font-bold">
            <BellRing className="size-6 shrink-0 text-primary" aria-hidden="true" /> Avisos por e-mail
          </h2>
          {page.emailOn ? (
            <>
              <p className="flex items-start gap-2 text-[17px] font-bold text-success-deep">
                <Check className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> Ligados. Você recebe quando {pro} chegar, sair bem ou pedir ajuda.
              </p>
              <button type="button" disabled={busy} onClick={() => void save("")} className="min-h-12 self-start text-[17px] font-extrabold text-primary underline underline-offset-4">
                Desligar os avisos
              </button>
            </>
          ) : (
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return void toast.error("Confira o e-mail.");
                void save(email.trim());
              }}
            >
              <p className="text-[17px]">Receba quando {pro} chegar, sair bem ou pedir ajuda, sem precisar abrir esta página.</p>
              <Field label="Seu e-mail">
                <input className={inputClass} type="email" value={email} maxLength={120} autoComplete="email" onChange={(event) => setEmail(event.target.value)} />
              </Field>
              <Button client type="submit" sending={busy}>
                Ligar os avisos
              </Button>
            </form>
          )}
        </section>

        <p className="text-[15px] font-semibold text-stone">
          {pro} escolheu você e pode mudar isso quando quiser. Não passe este link para ninguém. O Lustrei não é serviço de emergência: em perigo, ligue 190.{" "}
          <Link to="/privacidade" className="font-extrabold text-primary underline">
            Privacidade
          </Link>
        </p>
      </div>
    </Shell>
  );
}
