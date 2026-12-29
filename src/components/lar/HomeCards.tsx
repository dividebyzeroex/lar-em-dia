// "Combinado da casa": a cliente escreve uma vez, a diarista do dia segue e marca o que ficou pronto.
import { BellRing, Check, ClipboardCheck, KeyRound, Pencil, Plus, ShieldAlert, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { JobPhotos } from "@/components/lar/JobPhotos";
import { Button, inputClass, Sheet } from "@/components/lar/ui";
import { CARE_IDEAS, getClientHome, getProHome, markHome, roomsFor, saveHome, sendReady, type ClientHome, type HomeAgreement, type HomeItem, type ProHome } from "@/lib/home";
import type { HouseDetails, Job } from "@/lib/model";
import { cn } from "@/lib/utils";

const MAX_ITEMS = 40;
const MAX_CARE = 10;
const clock = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const newId = () => Math.random().toString(36).slice(2, 10);

function byRoom(items: HomeItem[]): [string, HomeItem[]][] {
  const rooms = new Map<string, HomeItem[]>();
  for (const item of items) rooms.set(item.room, [...(rooms.get(item.room) ?? []), item]);
  return [...rooms];
}

function Items({ items, done, onToggle }: { items: HomeItem[]; done?: string[]; onToggle?: (id: string) => void }) {
  return byRoom(items).map(([room, list]) => (
    <div key={room} className="flex flex-col gap-1">
      <h3 className="text-[17px] font-extrabold">{room}</h3>
      <ul className="flex flex-col gap-1">
        {list.map((item) => {
          const ok = done?.includes(item.id) ?? false;
          const box = (
            <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg border-2", ok ? "border-success bg-success text-primary-foreground" : "border-stone/50 bg-card")}>
              {ok ? <Check className="size-5" aria-hidden="true" /> : null}
            </span>
          );
          return (
            <li key={item.id}>
              {onToggle ? (
                <button type="button" role="checkbox" aria-checked={ok} onClick={() => onToggle(item.id)} className={cn("flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-[17px] font-bold", ok ? "bg-success-bg text-success-deep" : "bg-foam")}>
                  {box} {item.text}
                </button>
              ) : done ? (
                <span className="flex items-center gap-3 px-1 py-1 text-[17px]">
                  {box}
                  <span>
                    {item.text}
                    <span className="sr-only">{ok ? ": pronto" : ": não marcado"}</span>
                  </span>
                </span>
              ) : (
                <span className="flex gap-2 px-1 text-[17px]">
                  <span aria-hidden="true">•</span> {item.text}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  ));
}

// ---------- Cliente ----------

export function ClientHomeCard({ requestId, house, pro, open }: { requestId: string; house: HouseDetails | null; pro: string; open: boolean }) {
  const [home, setHome] = useState<ClientHome | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => setHome(await getClientHome(requestId)), [requestId]);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (!home) return null;
  const started = home.dayItems !== null;
  const items = home.dayItems ?? home.items;
  const filled = home.items.length > 0 || home.care.length > 0 || home.access !== "";
  if (!open && !started && home.photos === 0) return null;

  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="combinado-titulo">
      <h2 id="combinado-titulo" className="flex items-center gap-2 font-display text-[24px] font-extrabold leading-tight">
        <ClipboardCheck className="size-7 shrink-0 text-primary" aria-hidden="true" /> {started ? "O que ficou pronto" : home.turn ? "Lista da limpeza" : "Combinado da casa"}
      </h2>
      {home.readyAt ? (
        <p className="flex items-center gap-2 rounded-2xl bg-success-bg p-4 text-[18px] font-extrabold text-success-deep">
          <Check className="size-6 shrink-0" aria-hidden="true" /> Imóvel pronto às {clock(home.readyAt)}
        </p>
      ) : null}
      {started ? (
        <>
          <p className="text-[17px] font-extrabold text-success-deep" role="status">
            {home.done.length} de {items.length} {items.length === 1 ? "pronto" : "prontos"}
          </p>
          <Items items={items} done={home.done} />
          {home.note ? (
            <p className="rounded-2xl bg-foam p-3 text-[16px]">
              <b>Recado de {pro}:</b> {home.note}
            </p>
          ) : null}
        </>
      ) : filled ? (
        <>
          <Items items={items} />
          {home.care.length > 0 ? (
            <p className="text-[16px]">
              <b>Cuidados:</b> {home.care.join("; ")}.
            </p>
          ) : null}
          <p className="text-[15px] font-bold text-stone">Fica guardado para as próximas faxinas. {pro} já vê esta lista.{home.turn ? " Você recebe um aviso quando o imóvel estiver pronto." : ""}</p>
        </>
      ) : (
        <p className="text-[17px]">Escreva uma vez o que fazer em cada cômodo e os cuidados da casa. {pro} marca o que ficou pronto, e a lista fica guardada para as próximas faxinas.</p>
      )}
      <JobPhotos owner={{ request: requestId }} count={home.photos} />
      {home.photos > 0 ? <p className="text-[15px] font-bold text-stone">As fotos são apagadas sozinhas depois de 30 dias.</p> : null}
      {open || started ? (
        <Button client variant="secondary" icon={filled ? <Pencil className="size-5" aria-hidden="true" /> : <Plus className="size-5" aria-hidden="true" />} onClick={() => setEditing(true)}>
          {started ? "Mudar para a próxima vez" : filled ? "Mudar o combinado" : "Escrever o combinado"}
        </Button>
      ) : null}
      <Sheet open={editing} title="Combinado da casa" onClose={() => setEditing(false)}>
        <HomeForm
          requestId={requestId}
          initial={home}
          house={house}
          onSaved={() => {
            setEditing(false);
            void load();
          }}
        />
      </Sheet>
    </section>
  );
}

function HomeForm({ requestId, initial, house, onSaved }: { requestId: string; initial: HomeAgreement; house: HouseDetails | null; onSaved: () => void }) {
  const [items, setItems] = useState<HomeItem[]>(initial.items);
  const [care, setCare] = useState<string[]>(initial.care);
  const [access, setAccess] = useState(initial.access);
  const [photosOk, setPhotosOk] = useState(initial.photosOk);
  const [text, setText] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const known = roomsFor(house);
  const rooms = [...known, ...[...new Set(items.map((item) => item.room))].filter((room) => !known.some((item) => item.room === room)).map((room) => ({ room, ideas: [] as string[] }))];

  const addItem = (room: string, value: string) => {
    const clean = value.trim();
    if (!clean || items.some((item) => item.room === room && item.text.toLowerCase() === clean.toLowerCase())) return;
    if (items.length >= MAX_ITEMS) return void toast.error(`A lista vai até ${MAX_ITEMS} tarefas.`);
    setItems((list) => [...list, { id: newId(), room, text: clean }]);
  };
  const addCare = (value: string) => {
    const clean = value.trim();
    if (!clean || care.includes(clean)) return;
    if (care.length >= MAX_CARE) return void toast.error(`São até ${MAX_CARE} cuidados.`);
    setCare((list) => [...list, clean]);
  };

  const save = async () => {
    // O que ficou escrito sem tocar em "Pôr na lista" também entra.
    const pending = rooms.flatMap(({ room }) => (text[room]?.trim() ? [{ id: newId(), room, text: text[room]!.trim() }] : []));
    const lastCare = text["cuidados"]?.trim();
    setSaving(true);
    const result = await saveHome(requestId, { items: [...items, ...pending].slice(0, MAX_ITEMS), care: lastCare ? [...care, lastCare].slice(0, MAX_CARE) : care, access, photosOk });
    setSaving(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success("Combinado guardado.");
    onSaved();
  };

  const chosen = "flex min-h-11 items-center gap-2 rounded-2xl border-2 border-primary bg-brand-pale px-3 py-1 text-left text-[16px] font-extrabold text-brand-deep";
  const idea = "flex min-h-11 items-center gap-1 rounded-2xl border-2 border-mist bg-card px-3 py-1 text-left text-[16px] font-bold";
  const adder = (key: string, label: string, placeholder: string, onAdd: (value: string) => void) => (
    <form
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onAdd(text[key] ?? "");
        setText((all) => ({ ...all, [key]: "" }));
      }}
    >
      <input className={cn(inputClass, "min-h-12 min-w-0 flex-1 text-[16px]")} maxLength={120} value={text[key] ?? ""} onChange={(event) => setText((all) => ({ ...all, [key]: event.target.value }))} placeholder={placeholder} aria-label={label} />
      <button type="submit" aria-label={`Pôr na lista: ${label}`} className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
        <Plus className="size-6" aria-hidden="true" />
      </button>
    </form>
  );

  return (
    <div className="flex flex-col gap-6">
      <p className="rounded-2xl bg-foam p-3 text-[16px]">Toque no que você quer. O combinado vale para a faxina que você pediu. Tarefa a mais, como limpar a geladeira por dentro, combine o preço antes com a diarista.</p>
      {rooms.map(({ room, ideas }) => (
        <section key={room} className="flex flex-col gap-2" aria-label={room}>
          <h3 className="font-display text-[21px] font-extrabold">{room}</h3>
          <div className="flex flex-wrap gap-2">
            {items.filter((item) => item.room === room).map((item) => (
              <button key={item.id} type="button" aria-label={`Tirar: ${item.text}`} onClick={() => setItems((list) => list.filter((other) => other.id !== item.id))} className={chosen}>
                {item.text} <X className="size-4 shrink-0" aria-hidden="true" />
              </button>
            ))}
            {ideas.filter((value) => !items.some((item) => item.room === room && item.text === value)).map((value) => (
              <button key={value} type="button" onClick={() => addItem(room, value)} className={idea}>
                <Plus className="size-4 shrink-0 text-primary" aria-hidden="true" /> {value}
              </button>
            ))}
          </div>
          {adder(room, `Outra tarefa em ${room}`, "Escrever outra tarefa", (value) => addItem(room, value))}
        </section>
      ))}
      <section className="flex flex-col gap-2" aria-label="Cuidados">
        <h3 className="font-display text-[21px] font-extrabold">Cuidados</h3>
        <div className="flex flex-wrap gap-2">
          {care.map((value) => (
            <button key={value} type="button" aria-label={`Tirar: ${value}`} onClick={() => setCare((list) => list.filter((other) => other !== value))} className={chosen}>
              {value} <X className="size-4 shrink-0" aria-hidden="true" />
            </button>
          ))}
          {CARE_IDEAS.filter((value) => !care.includes(value)).map((value) => (
            <button key={value} type="button" onClick={() => addCare(value)} className={idea}>
              <Plus className="size-4 shrink-0 text-primary" aria-hidden="true" /> {value}
            </button>
          ))}
        </div>
        {adder("cuidados", "Outro cuidado", "Escrever outro cuidado", addCare)}
      </section>
      <label className="flex flex-col gap-2">
        <span className="font-display text-[21px] font-extrabold">Como entrar</span>
        <textarea className={cn(inputClass, "min-h-24 py-3 text-[16px]")} maxLength={300} value={access} onChange={(event) => setAccess(event.target.value)} placeholder="Ex.: a chave fica na portaria, no nome da diarista" />
        <span className="text-[15px] font-bold text-stone">A diarista só vê isto na véspera e no dia. Não escreva senha de alarme nem de fechadura: passe por telefone.</span>
      </label>
      <label className="flex items-start gap-3 rounded-2xl bg-brand-pale p-4 text-[17px] font-bold">
        <input type="checkbox" className="mt-1 size-6 shrink-0" checked={photosOk} onChange={(event) => setPhotosOk(event.target.checked)} />
        <span>
          A diarista pode mandar fotos do antes e depois
          <span className="block text-[15px] text-stone">Só você e ela veem. Somem sozinhas depois de 30 dias.</span>
        </span>
      </label>
      <Button client variant="success" sending={saving} onClick={() => void save()}>
        Guardar o combinado
      </Button>
    </div>
  );
}

// ---------- Diarista ----------

export function ProHomeCard({ job }: { job: Job }) {
  const [home, setHome] = useState<ProHome | null>(null);
  const [note, setNote] = useState("");
  const [warning, setWarning] = useState(false);
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let alive = true;
    if (job.requestId)
      void getProHome(job.id).then((data) => {
        if (!alive) return;
        setHome(data);
        setNote(data?.note ?? "");
      });
    return () => {
      alive = false;
    };
  }, [job.id, job.requestId, job.status]);

  if (!home || (home.items.length === 0 && home.care.length === 0 && !home.access && !home.accessLater && !home.photosOk && !home.turn)) return null;

  // Um envio por vez, na ordem dos toques.
  const save = (done: string[], text: string) => {
    saving.current = saving.current.then(async () => {
      const result = await markHome(job.id, done, text);
      if (!result.ok) {
        toast.error(result.error);
        setHome(await getProHome(job.id));
      } else if (home.turn && !home.readyAt && home.items.length > 0 && done.length === home.items.length) {
        // Marcou tudo: o aviso sai sozinho.
        const fresh = await getProHome(job.id);
        if (fresh?.readyAt) {
          setHome(fresh);
          toast.success("Avisamos que o imóvel está pronto.");
        }
      }
    });
    return saving.current;
  };
  const toggle = (id: string) => {
    const done = home.done.includes(id) ? home.done.filter((item) => item !== id) : [...home.done, id];
    setHome({ ...home, done });
    void save(done, home.note);
  };
  const ready = async () => {
    const left = home.items.length - home.done.length;
    if (left > 0 && !window.confirm(`${left === 1 ? "Falta 1 tarefa" : `Faltam ${left} tarefas`} para marcar. Avisar que está pronto mesmo assim?`)) return;
    setWarning(true);
    if (note.trim() !== home.note) await save(home.done, note.trim());
    else await saving.current;
    const result = await sendReady(job.id);
    setWarning(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success("Avisamos que o imóvel está pronto.");
    setHome(await getProHome(job.id));
  };
  const sendNote = async () => {
    setHome({ ...home, note: note.trim() });
    await save(home.done, note.trim());
    toast.success("Recado salvo.");
  };

  return (
    <section className="card-lar flex flex-col gap-4 p-5" aria-labelledby="combinado-pro">
      <div>
        <h2 id="combinado-pro" className="flex items-center gap-2 font-display text-[24px] font-extrabold leading-tight">
          <ClipboardCheck className="size-7 shrink-0 text-primary" aria-hidden="true" /> {home.turn ? "Lista da limpeza" : "Combinado da casa"}
        </h2>
        {home.items.length > 0 ? (
          <p className="mt-1 text-[16px] font-bold text-stone" role="status">
            {home.canMark ? `${home.done.length} de ${home.items.length} prontos. Toque no que você terminou.` : "É o que a cliente pediu. No dia, você marca o que terminou."}
          </p>
        ) : null}
      </div>
      {home.care.length > 0 ? (
        <div className="rounded-2xl bg-sol-tint p-4">
          <h3 className="flex items-center gap-2 text-[17px] font-extrabold">
            <ShieldAlert className="size-5 shrink-0" aria-hidden="true" /> Cuidados
          </h3>
          <ul className="mt-1 flex flex-col gap-1 text-[17px]">
            {home.care.map((item) => (
              <li key={item}>• {item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {home.access || home.accessLater ? (
        <div className="rounded-2xl bg-brand-pale p-4 text-brand-deep">
          <h3 className="flex items-center gap-2 text-[17px] font-extrabold">
            <KeyRound className="size-5 shrink-0" aria-hidden="true" /> Como entrar
          </h3>
          <p className="mt-1 text-[17px]">{home.access || "Aparece aqui na véspera da faxina."}</p>
        </div>
      ) : null}
      <Items items={home.items} {...(home.canMark ? { done: home.done, onToggle: toggle } : home.done.length > 0 ? { done: home.done } : {})} />
      {home.canMark && home.items.length > 0 ? (
        <div className="flex flex-col gap-2">
          <label className="text-[17px] font-extrabold" htmlFor="recado-casa">
            {home.turn ? "Algo quebrado, faltando ou esquecido? Escreva aqui" : "Recado para a cliente (opcional)"}
          </label>
          <textarea id="recado-casa" className={cn(inputClass, "min-h-20 py-3 text-[16px]")} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} placeholder={home.turn ? "Ex.: um copo quebrado, acabou o sabonete" : "Ex.: acabou o detergente"} />
          {note.trim() !== home.note ? (
            <Button variant="secondary" onClick={() => void sendNote()}>
              Salvar recado
            </Button>
          ) : null}
        </div>
      ) : null}
      {home.turn && home.readyAt ? (
        <p className="flex items-start gap-2 rounded-2xl bg-success-bg p-4 text-[17px] font-extrabold text-success-deep">
          <Check className="size-6 shrink-0" aria-hidden="true" /> Avisamos às {clock(home.readyAt)} que o imóvel está pronto.
        </p>
      ) : home.turn && home.canMark ? (
        <Button variant="success" className="min-h-16 text-[20px]" sending={warning} icon={<BellRing className="size-6" aria-hidden="true" />} onClick={() => void ready()}>
          Avisar: imóvel pronto
        </Button>
      ) : null}
      {home.photosOk && home.canMark ? (
        <div className="flex flex-col gap-2 border-t-2 border-mist pt-4">
          <h3 className="text-[19px] font-extrabold">Fotos do antes e depois (se quiser)</h3>
          <p className="text-[16px]">Mostram o seu trabalho e evitam confusão. Fotografe só o que você limpou, sem pessoas nem documentos.</p>
        </div>
      ) : null}
      {home.photosOk ? <JobPhotos owner={{ job: job.id }} count={home.photos} canAdd={home.canMark} /> : null}
    </section>
  );
}
