// Referências de clientes antigas: pedir (diarista), lembrar de pedir (Hoje) e mostrar (perfil público).
import { Link } from "@tanstack/react-router";
import { Check, ChevronRight, MessageCircle, Quote } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Field, inputClass } from "@/components/lar/ui";
import type { PublicReference } from "@/lib/market";
import { firstName, openExternal, referencesText, whatsappLink } from "@/lib/model";
import { getMyReferences, newReference, referenceLink, WORKED, type MyReference } from "@/lib/references";
import { useStore } from "@/lib/store";

const message = (label: string, pro: string, code: string): string =>
  `Oi, ${label}! Aqui é ${pro}. Agora estou no Lustrei, um site de faxina, e queria uma referência sua sobre o meu trabalho. São 3 perguntas, leva 1 minuto: ${referenceLink(code)}`;

export function AskReferences({ proName }: { proName: string }) {
  const [items, setItems] = useState<MyReference[]>([]);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const reload = useCallback(async () => setItems(await getMyReferences()), []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const send = (name: string, code: string) => openExternal(whatsappLink(null, message(name, firstName(proName), code)));
  const create = async () => {
    const name = label.trim();
    if (name.length < 2) return void toast.error("Escreva o nome da cliente.");
    setBusy(true);
    const result = await newReference(name);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    setLabel("");
    send(name, result.code);
    void reload();
  };

  const published = items.filter((item) => item.published);
  const sent = items.filter((item) => !item.published);
  return (
    <section id="referencias" className="card-lar flex scroll-mt-28 flex-col gap-3 p-5" aria-labelledby="referencias-title">
      <h2 id="referencias-title" className="flex items-center gap-2 font-display text-[26px] font-bold">
        <Quote className="size-6 shrink-0 text-primary" aria-hidden="true" /> Referências de clientes antigas
      </h2>
      <p className="text-[17px]">Peça para quem você já atendeu fora do Lustrei. A pessoa responde 3 perguntas, e a recomendação aparece no seu perfil.</p>
      {published.length > 0 ? (
        <ul className="flex flex-col gap-2 rounded-2xl bg-success-bg p-4 text-[17px] font-bold text-success-deep">
          {published.map((item) => (
            <li key={item.id} className="flex items-start gap-2">
              <Check className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> {item.name} recomendou você
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <Field label="Nome da cliente antiga">
          <input className={inputClass} value={label} maxLength={40} placeholder="Ex.: Dona Lúcia" autoComplete="off" onChange={(event) => setLabel(event.target.value)} />
        </Field>
        <Button type="submit" sending={busy} icon={<MessageCircle className="size-5" aria-hidden="true" />}>
          Pedir pelo WhatsApp
        </Button>
      </form>
      {sent.length > 0 ? (
        <div>
          <h3 className="text-[17px] font-extrabold">Pedidos enviados</h3>
          <ul>
            {sent.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 border-t-2 border-mist first:border-0">
                <span className="min-w-0 truncate text-[17px]">{item.label}</span>
                <button type="button" onClick={() => send(item.label, item.code)} aria-label={`Mandar de novo para ${item.label}`} className="min-h-12 shrink-0 text-[16px] font-extrabold text-primary underline underline-offset-4">
                  Mandar de novo
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-[15px] font-semibold text-stone">Peça só para quem você atendeu de verdade. A equipe confere, e referência falsa pode suspender a conta.</p>
    </section>
  );
}

/** Hoje: lembra de pedir a primeira referência enquanto ela tem poucas estrelas. */
export function ReferencesNudge() {
  const { mode } = useStore();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (mode !== "live") return;
    let alive = true;
    void getMyReferences().then((items) => {
      if (alive) setShow(items.length < 3);
    });
    return () => {
      alive = false;
    };
  }, [mode]);
  if (!show) return null;
  return (
    <Link to="/diarista/eu" hash="referencias" className="flex items-center gap-3 rounded-3xl border-2 border-primary bg-card p-4 shadow-float">
      <Quote className="size-8 shrink-0 text-primary" aria-hidden="true" />
      <span className="flex-1">
        <span className="block text-[18px] font-extrabold">Peça referência a clientes antigas</span>
        <span className="block text-[15px] font-bold text-stone">Com recomendação, a cliente nova confia mais</span>
      </span>
      <ChevronRight className="size-6 text-stone" aria-hidden="true" />
    </Link>
  );
}

export function ReferenceList({ first, items, total }: { first: string; items: PublicReference[]; total: number }) {
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="referencias-lista">
      <div>
        <h2 id="referencias-lista" className="font-display text-[22px] font-bold">
          {referencesText(total)}
        </h2>
        <p className="text-[15px] font-semibold text-stone">Trabalharam com {first} antes do Lustrei e responderam por um link que ela enviou. Não contam nas estrelas.</p>
      </div>
      {items.map((item) => (
        <blockquote key={item.id} className="card-lar flex flex-col gap-1 p-4 text-[16px]">
          {item.quote ? <p>“{item.quote}”</p> : null}
          {item.tags.length > 0 ? <p className="font-bold text-primary">{item.tags.join(" · ")}</p> : null}
          <footer className="text-[14px] font-bold text-stone">
            {item.name}
            {item.neighborhood ? `, ${item.neighborhood}` : ""} · {first} trabalhou lá {WORKED.find((option) => option.id === item.worked)?.past ?? "antes"}
          </footer>
        </blockquote>
      ))}
    </section>
  );
}
