// Página que a cliente antiga abre pelo WhatsApp para dar referência de uma diarista.
import { createFileRoute, Link } from "@tanstack/react-router";
import { HeartHandshake, Loader2, Send, ThumbsUp } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Celebration, Shell } from "@/components/lar/ClientShell";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { cn } from "@/lib/utils";
import { maskPhone, mobileProblem } from "@/lib/model";
import { answerReference, getReferenceInfo, REFERENCE_TAGS, WORKED, type ReferenceInfo, type Worked } from "@/lib/references";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/referencia/$code")({ component: Referencia });

const option = (active: boolean) =>
  cn("min-h-14 rounded-2xl border-2 px-4 text-[17px] font-extrabold transition active:scale-[0.98]", active ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card");

function Referencia() {
  const { code } = Route.useParams();
  const [info, setInfo] = useState<ReferenceInfo | null | "erro" | undefined>(undefined);
  const [worked, setWorked] = useState<Worked | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [recommends, setRecommends] = useState<boolean | null>(null);
  const [quote, setQuote] = useState("");
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const pro = info && info !== "erro" ? info.pro : "";
  useTitle(pro ? `Referência de ${pro} · Lustrei` : "Referência · Lustrei");

  const load = useCallback(async () => {
    setInfo(undefined);
    setInfo(await getReferenceInfo(code));
  }, [code]);
  useEffect(() => {
    void load();
  }, [load]);

  const send = async () => {
    if (!worked) return setError(`Diga por quanto tempo ${pro} trabalhou com você.`);
    if (recommends === null) return setError(`Diga se você recomenda ${pro}.`);
    if (name.trim().length < 2) return setError("Escreva o seu nome.");
    const problem = mobileProblem(phone);
    if (problem) return setError(problem);
    setError("");
    setBusy(true);
    const result = await answerReference(code, { name, neighborhood: area, phone: maskPhone(phone), worked, tags, recommends, quote });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setDone(true);
    window.scrollTo({ top: 0 });
  };

  if (info === undefined) {
    return (
      <Shell demo={false}>
        <div className="flex flex-1 items-center justify-center text-primary" role="status">
          <Loader2 className="size-10 animate-spin" aria-hidden="true" />
          <span className="sr-only">Carregando</span>
        </div>
      </Shell>
    );
  }

  if (info === null || info === "erro" || info.mine || (!info.open && !done)) {
    const title = info === null ? "Este link não vale mais" : info === "erro" ? "Não conseguimos abrir agora" : info.mine ? "Este link é para a sua cliente" : "Este link já foi respondido";
    const text =
      info === null
        ? "Peça um link novo para a diarista."
        : info === "erro"
          ? "Confira a internet e tente de novo."
          : info.mine
            ? "Mande pelo WhatsApp para quem já trabalhou com você. Só essa pessoa pode responder."
            : "Obrigado por ajudar!";
    return (
      <Shell demo={false}>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <h1 className="font-display text-3xl font-extrabold">{title}</h1>
          <p className="text-[18px] text-stone">{text}</p>
          {info === "erro" ? (
            <Button client full={false} onClick={() => void load()}>
              Tentar de novo
            </Button>
          ) : (
            <Link to="/" className="mt-2 font-extrabold text-primary underline">
              Conhecer o Lustrei
            </Link>
          )}
        </div>
      </Shell>
    );
  }

  if (done) {
    return (
      <Shell demo={false}>
        <div className="flex flex-1 flex-col gap-4 bg-foam px-5 pb-10 pt-6">
          <Celebration
            art={
              <span className="flex size-24 items-center justify-center rounded-full bg-success-bg text-success-deep">
                <HeartHandshake className="size-12" aria-hidden="true" />
              </span>
            }
            title="Resposta enviada. Obrigado!"
            text={recommends ? `Sua palavra ajuda ${pro} a conseguir mais trabalho.` : "Só a equipe do Lustrei vai ler o que você contou."}
          >
            {recommends ? (
              <Link to="/pedir" search={{ diarista: info.slug }}>
                <Button client variant="success">
                  Pedir faxina com {pro}
                </Button>
              </Link>
            ) : null}
            <Link to="/pedir" className="flex min-h-12 items-center justify-center text-[17px] font-extrabold text-primary underline underline-offset-4">
              {recommends ? "Ver outras diaristas" : "Solicitar uma faxina"}
            </Link>
          </Celebration>
        </div>
      </Shell>
    );
  }

  return (
    <Shell demo={false}>
      <form
        className="flex flex-1 flex-col gap-6 bg-foam px-5 pb-10 pt-6"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <div>
          <h1 className="font-display text-[32px] font-extrabold leading-tight">Como é o trabalho de {pro}?</h1>
          <p className="mt-2 text-[18px] font-semibold text-stone">{info.fullName} pediu a sua referência para conseguir novas clientes no Lustrei. Leva 1 minuto.</p>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[20px] font-extrabold">1. Por quanto tempo {pro} trabalhou com você?</legend>
          <div className="grid grid-cols-2 gap-2">
            {WORKED.map((item) => (
              <button key={item.id} type="button" aria-pressed={worked === item.id} onClick={() => setWorked(item.id)} className={option(worked === item.id)}>
                {item.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[20px] font-extrabold">2. O que você destaca? Até 3, se quiser.</legend>
          <div className="flex flex-wrap gap-2">
            {REFERENCE_TAGS.map((tag) => {
              const active = tags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  disabled={!active && tags.length >= 3}
                  onClick={() => setTags(active ? tags.filter((item) => item !== tag) : [...tags, tag])}
                  className={cn("min-h-12 rounded-full border-2 px-4 text-[16px] font-extrabold disabled:opacity-50", active ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card")}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[20px] font-extrabold">3. Você recomenda {pro}?</legend>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" aria-pressed={recommends === true} onClick={() => setRecommends(true)} className={cn(option(recommends === true), "flex items-center justify-center gap-2")}>
              <ThumbsUp className="size-5" aria-hidden="true" /> Recomendo
            </button>
            <button type="button" aria-pressed={recommends === false} onClick={() => setRecommends(false)} className={option(recommends === false)}>
              Não recomendo
            </button>
          </div>
          {recommends === false ? <p className="text-[16px] font-semibold text-stone">Nada aparece no perfil. Só a equipe do Lustrei lê a sua resposta.</p> : null}
        </fieldset>

        <Field label="Quer contar mais? (opcional)">
          <textarea className={cn(inputClass, "min-h-24 py-3")} maxLength={240} value={quote} placeholder="Ex.: Sempre cuidou muito bem da minha casa." onChange={(event) => setQuote(event.target.value)} />
        </Field>

        <div className="flex flex-col gap-4">
          <h2 className="text-[20px] font-extrabold">Quem é você?</h2>
          <Field label="Seu nome">
            <input className={inputClass} value={name} maxLength={60} autoComplete="name" onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Seu bairro (opcional)">
            <input className={inputClass} value={area} maxLength={60} autoComplete="off" onChange={(event) => setArea(event.target.value)} />
          </Field>
          <Field label="Seu WhatsApp">
            <input className={inputClass} value={phone} inputMode="tel" autoComplete="tel-national" placeholder="(11) 91234-5678" onChange={(event) => { setPhone(maskPhone(event.target.value)); setError(""); }} />
          </Field>
          <p className="text-[16px] font-semibold text-stone">
            No perfil aparecem só o seu primeiro nome, o bairro e as respostas. O WhatsApp não aparece: serve para a nossa equipe conferir se a referência é verdadeira.{" "}
            <Link to="/privacidade" className="font-extrabold text-primary underline">
              Privacidade
            </Link>
          </p>
        </div>

        {error ? (
          <p role="alert" className="rounded-2xl bg-error-bg p-4 text-[17px] font-bold text-error-deep">
            {error}
          </p>
        ) : null}
        <Button client type="submit" variant="success" sending={busy} icon={<Send className="size-5" aria-hidden="true" />}>
          Enviar referência
        </Button>
      </form>
    </Shell>
  );
}
