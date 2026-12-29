// Faxina premium: o que é, o que a equipe confere, e o pedido para entrar.
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Gem } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { IdentityCard } from "@/components/lar/Identity";
import { ChipToggle } from "@/components/lar/ProfileFields";
import { SubPage } from "@/components/lar/SubPage";
import { Button, inputClass } from "@/components/lar/ui";
import { formatBRLShort, serviceType } from "@/lib/model";
import { myPremium, PREMIUM_EXPERIENCE, PREMIUM_REFERENCES, PREMIUM_YEARS, requestPremium, type MyPremium } from "@/lib/premium";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/premium")({ component: Premium });

function Step({ done, title, children }: { done: boolean; title: string; children?: React.ReactNode }) {
  return (
    <li className="card-lar flex items-start gap-3 p-4">
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full border-2", done ? "border-success bg-success text-primary-foreground" : "border-mist")}>
        {done ? <Check className="size-5" aria-hidden="true" /> : null}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-[18px] font-extrabold">{title}</p>
        {children}
      </div>
    </li>
  );
}

function Premium() {
  useTitle("Faxina premium · Lustrei");
  const { mode } = useStore();
  const [info, setInfo] = useState<MyPremium | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [experience, setExperience] = useState<string[]>([]);
  const [years, setYears] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  const load = async () => {
    const found = await myPremium();
    setInfo(found);
    if (found) {
      setExperience(found.experience);
      setYears(found.years);
    }
    setLoaded(true);
  };
  useEffect(() => {
    if (mode === "live") void load();
    else setLoaded(true);
  }, [mode]);

  const price = serviceType("premium")?.minPrice ?? 420;
  const intro = `Faxina para casas de alto padrão, a partir de ${formatBRLShort(price)}. Só entra quem a equipe do Lustrei confere.`;

  if (mode !== "live") {
    return (
      <SubPage title="Faxina premium" intro={intro}>
        <p className="card-lar p-5 text-[17px] font-bold">Na sua conta de verdade, você pede para entrar por aqui.</p>
      </SubPage>
    );
  }
  if (!loaded) return <SubPage title="Faxina premium">{null}</SubPage>;

  if (info?.approvedAt) {
    return (
      <SubPage title="Faxina premium">
        <section className="card-lar flex items-start gap-3 p-5">
          <Gem className="size-8 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <p className="text-[20px] font-extrabold">Você está no Premium.</p>
            <p className="mt-1 text-[17px] text-stone">O selo Premium aparece no seu perfil. Ligue a Faxina premium em Serviços e preços para receber esses pedidos.</p>
          </div>
        </section>
        <Link to="/diarista/servicos" className="flex min-h-14 items-center justify-center rounded-[18px] bg-primary text-[18px] font-extrabold text-primary-foreground">
          Ir para Serviços e preços
        </Link>
      </SubPage>
    );
  }

  const waiting = Boolean(info?.requestedAt && !info.refusedAt);
  const send = async () => {
    setSending(true);
    const problem = await requestPremium(experience, years, note);
    setSending(false);
    if (problem) return void toast.error(problem);
    toast.success("Pedido enviado. A equipe chama você no WhatsApp.");
    void load();
  };

  return (
    <SubPage title="Faxina premium" intro={intro}>
      {info?.refusedAt ? (
        <p className="rounded-2xl bg-error-bg p-4 text-[17px] font-bold text-error-deep">
          Ainda não deu para entrar. {info.refusedReason ? `A equipe disse: ${info.refusedReason}` : ""} Você pode pedir de novo quando quiser.
        </p>
      ) : null}
      {waiting ? (
        <p className="rounded-2xl bg-success-bg p-4 text-[17px] font-bold text-success-deep">Pedido enviado. A equipe confere tudo e chama você no WhatsApp para ver o atestado.</p>
      ) : null}

      <h2 className="font-display text-[24px] font-extrabold">O que a equipe confere</h2>
      <ol className="flex flex-col gap-2">
        <Step done={Boolean(info?.identityAt)} title="Identidade conferida">
          {info?.identityAt ? null : <IdentityCard />}
        </Step>
        <Step done={Boolean(info?.certificateAt)} title="Atestado de antecedentes criminais">
          <p className="text-[16px] text-stone">
            Tire grátis no site da Polícia Civil (SSP) do seu estado e mostre na chamada de vídeo com a equipe. Não precisa mandar foto: nada fica guardado.
          </p>
        </Step>
        <Step done={(info?.references ?? 0) >= PREMIUM_REFERENCES} title={`${PREMIUM_REFERENCES} referências de casas de alto padrão`}>
          <p className="text-[16px] text-stone">
            Peça para clientes de casas assim escreverem sobre você. Você tem {info?.references ?? 0} {info?.references === 1 ? "publicada" : "publicadas"}.
          </p>
          <Link to="/diarista/referencias" className="min-h-11 text-[16px] font-extrabold text-primary underline underline-offset-4">
            Pedir referência
          </Link>
        </Step>
        <Step done={Boolean(info?.feePaidAt)} title="Taxa de entrada">
          <p className="text-[16px] text-stone">Paga a checagem dos documentos. A equipe combina com você como pagar. A mensalidade do Premium só começa quando tiver clientes premium pedindo.</p>
        </Step>
      </ol>

      <h2 className="font-display text-[24px] font-extrabold">Sua experiência</h2>
      <div className="flex flex-col gap-2" role="group" aria-label="Com o que você tem experiência">
        <p className="text-[17px] font-bold">Com o que você já trabalhou? Pode marcar mais de um.</p>
        {PREMIUM_EXPERIENCE.map((item) => {
          const on = experience.includes(item);
          return (
            <ChipToggle key={item} selected={on} onClick={() => setExperience((list) => (on ? list.filter((value) => value !== item) : [...list, item]))}>
              {item}
            </ChipToggle>
          );
        })}
      </div>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="Há quanto tempo">
        <p className="text-[17px] font-bold">Há quanto tempo trabalha em casas de alto padrão?</p>
        <div className="grid grid-cols-1 gap-2">
          {PREMIUM_YEARS.map((item) => (
            <ChipToggle key={item} selected={years === item} onClick={() => setYears(item)}>
              {item}
            </ChipToggle>
          ))}
        </div>
      </div>
      <label className="flex flex-col gap-2 text-[17px] font-bold">
        Quer contar mais? (se quiser)
        <textarea className={cn(inputClass, "min-h-24 py-3")} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ex.: trabalhei 4 anos numa casa nos Jardins." />
      </label>
      <Button onClick={() => void send()} sending={sending} disabled={experience.length === 0 || !years}>
        {waiting ? "Atualizar meu pedido" : "Pedir para entrar no Premium"}
      </Button>
    </SubPage>
  );
}
