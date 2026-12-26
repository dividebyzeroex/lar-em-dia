// Botão "Denunciar ou bloquear", a janela com os passos e a lista de pessoas bloqueadas.
import { Link } from "@tanstack/react-router";
import { Ban, Flag } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, inputClass, Sheet } from "@/components/lar/ui";
import { FLAG_REASONS, flagPerson, myBlocks, unblockPerson, type BlockedPerson, type FlagReason, type FlagTarget } from "@/lib/flag";
import { isDemoMarket } from "@/lib/market";
import { cn } from "@/lib/utils";

const BLOCK_EFFECT = {
  cliente: "Vocês deixam de se ver no Lustrei. Os preços que essa diarista mandou somem, e ela não recebe mais os seus pedidos.",
  pagina: "Essa diarista não recebe mais os seus pedidos, e vocês não conseguem mais se chamar pelo Lustrei.",
  diarista: "Vocês deixam de se ver no Lustrei. Você não recebe mais os pedidos dessa pessoa, e ela não vê mais os seus preços.",
  amiga: "A amizade acaba e uma não consegue mais chamar a outra.",
} as const;

export function FlagButton({
  target,
  name,
  canBlock = true,
  jobStays = false,
  onBlocked,
  className,
}: {
  target: FlagTarget;
  /** Primeiro nome da pessoa. */
  name: string;
  canBlock?: boolean;
  /** Já existe faxina marcada entre as duas: o bloqueio não desmarca. */
  jobStays?: boolean;
  onBlocked?: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"escolher" | "denunciar" | "bloquear">("escolher");
  const [reason, setReason] = useState<FlagReason | null>(null);
  const [note, setNote] = useState("");
  const [block, setBlock] = useState(canBlock);
  const [sending, setSending] = useState(false);
  const effect = target.from === "diarista" && target.kind === "amiga" ? BLOCK_EFFECT.amiga : BLOCK_EFFECT[target.from];

  const show = () => {
    setStep(canBlock ? "escolher" : "denunciar");
    setReason(null);
    setNote("");
    setBlock(canBlock);
    setOpen(true);
  };
  const close = useCallback(() => setOpen(false), []);

  const send = async (withReport: boolean) => {
    if (withReport && !reason) return void toast.error("Marque o que aconteceu.");
    const blocking = withReport ? block && canBlock : true;
    setSending(true);
    const problem = await flagPerson(target, { reason: withReport ? reason : null, note: withReport ? note : "", block: blocking });
    setSending(false);
    if (problem) return void toast.error(problem);
    setOpen(false);
    if (isDemoMarket()) return void toast("Isto é uma demonstração. Nada foi enviado.");
    toast.success(withReport ? (blocking ? "Denúncia enviada e pessoa bloqueada" : "Denúncia enviada") : `Pronto, você bloqueou ${name}`, {
      description: withReport ? "Nossa equipe vai ler e decidir o que fazer." : undefined,
    });
    if (blocking) onBlocked?.();
  };

  const stays = jobStays ? <p className="rounded-2xl bg-sol-tint p-3 text-[16px] font-bold">A faxina que já está marcada continua marcada. {target.from === "diarista" ? "Se não quiser ir, abra a faxina e toque em Não posso ir ou desmarcaram." : "Se não quiser mais, desmarque pelo WhatsApp ou fale com o Lustrei."}</p> : null;

  return (
    <>
      <button type="button" onClick={show} className={cn("mx-auto flex min-h-12 items-center gap-2 px-3 text-[15px] font-extrabold text-stone underline underline-offset-4", className)}>
        <Flag className="size-4 shrink-0" aria-hidden="true" /> {canBlock ? "Denunciar ou bloquear" : "Denunciar"}
        <span className="sr-only"> {name}</span>
      </button>
      <Sheet open={open} title={step === "denunciar" ? `Denunciar ${name}` : step === "bloquear" ? `Bloquear ${name}?` : `Problema com ${name}?`} onClose={close}>
        {step === "escolher" ? (
          <div className="flex flex-col gap-3">
            <Choice icon={Flag} title="Denunciar" text="Conte o que aconteceu. Nossa equipe lê e decide." onClick={() => setStep("denunciar")} />
            <Choice icon={Ban} title="Só bloquear" text="Vocês deixam de se ver no Lustrei." onClick={() => setStep("bloquear")} />
            <Danger />
          </div>
        ) : step === "bloquear" ? (
          <div className="flex flex-col gap-4">
            <p className="text-[17px]">{effect}</p>
            {stays}
            <p className="text-[16px] text-stone">Não avisamos {name}. Você pode desbloquear quando quiser.</p>
            <Button variant="secondary" sending={sending} icon={<Ban className="size-5" aria-hidden="true" />} onClick={() => void send(false)}>
              Bloquear {name}
            </Button>
            <Button variant="ghost" onClick={close}>
              Voltar
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-[18px] font-extrabold">O que aconteceu?</legend>
              {FLAG_REASONS.map((item) => (
                <label key={item.id} className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 text-[17px] font-bold", reason === item.id ? "border-primary bg-brand-pale" : "border-mist")}>
                  <input type="radio" name="motivo-denuncia" className="size-5 shrink-0" checked={reason === item.id} onChange={() => setReason(item.id)} />
                  {item.label}
                </label>
              ))}
            </fieldset>
            <label className="flex flex-col gap-2 text-[17px] font-extrabold">
              Conte com suas palavras
              <textarea className={cn(inputClass, "min-h-24 py-3 font-normal")} value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="Opcional, mas ajuda muito" />
            </label>
            {canBlock ? (
              <label className="flex items-start gap-3 rounded-2xl bg-foam p-4 text-[16px]">
                <input type="checkbox" className="mt-0.5 size-6 shrink-0" checked={block} onChange={(event) => setBlock(event.target.checked)} />
                <span>
                  <strong className="block text-[17px]">Bloquear também</strong>
                  {effect}
                </span>
              </label>
            ) : null}
            {block ? stays : null}
            <Button sending={sending} onClick={() => void send(true)}>
              Mandar denúncia
            </Button>
            <p className="text-[15px] text-stone">
              Não contamos para {name} quem denunciou. Veja o que não pode no{" "}
              <Link to="/codigo-de-conduta" target="_blank" className="font-extrabold text-primary underline">
                código de conduta
              </Link>
              .
            </p>
            <Danger />
          </div>
        )}
      </Sheet>
    </>
  );
}

function Choice({ icon: Icon, title, text, onClick }: { icon: typeof Flag; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-20 items-center gap-4 rounded-[22px] border-2 border-mist p-4 text-left transition active:scale-[0.98]">
      <Icon className="size-7 shrink-0 text-primary" aria-hidden="true" />
      <span>
        <span className="block text-[19px] font-extrabold">{title}</span>
        <span className="block text-[16px] text-stone">{text}</span>
      </span>
    </button>
  );
}

function Danger() {
  return (
    <p className="text-[16px] font-bold">
      Está em perigo agora? Ligue{" "}
      <a href="tel:190" className="text-error-deep underline">
        190
      </a>
      .
    </p>
  );
}

/** Só aparece quando há alguém bloqueado (ou sempre, com `empty`). */
export function BlockedList({ requestId, version = 0, empty = false, onChange }: { requestId?: string; version?: number; empty?: boolean; onChange?: () => void }) {
  const [people, setPeople] = useState<BlockedPerson[]>([]);
  const load = useCallback(async () => setPeople(await myBlocks(requestId)), [requestId]);
  useEffect(() => {
    void load();
  }, [load, version]);
  if (people.length === 0 && !empty) return null;

  const undo = async (person: BlockedPerson) => {
    if (!window.confirm(`Desbloquear ${person.name || "esta pessoa"}? Vocês voltam a se ver no Lustrei.`)) return;
    const problem = await unblockPerson(person.id, requestId);
    if (problem) return void toast.error(problem);
    toast.success("Pronto, você desbloqueou.");
    void load();
    onChange?.();
  };

  return (
    <section className="card-lar flex flex-col gap-2 p-5" aria-label="Pessoas bloqueadas">
      <h2 className="flex items-center gap-2 text-[19px] font-extrabold">
        <Ban className="size-5 text-primary" aria-hidden="true" /> Pessoas bloqueadas
      </h2>
      {people.length === 0 ? <p className="text-[16px] text-stone">Ninguém. Para bloquear, abra o pedido ou a faxina da pessoa e toque em Denunciar ou bloquear.</p> : null}
      {people.map((person) => (
        <div key={person.id} className="flex min-h-14 items-center gap-3 border-t-2 border-mist first-of-type:border-0">
          <span className="min-w-0 flex-1 truncate text-[17px] font-bold">
            {person.name || "Sem nome"} <span className="text-[15px] text-stone">({person.kind})</span>
          </span>
          <button type="button" className="min-h-12 px-2 text-[16px] font-extrabold text-primary underline underline-offset-4" onClick={() => void undo(person)}>
            Desbloquear
          </button>
        </div>
      ))}
    </section>
  );
}
