import { MessageCircle, Mic, WandSparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, inputClass } from "@/components/lar/ui";
import { FREE_TEXT_MAX, freeRequestReady, readFreeRequest, type FilledRequest } from "@/lib/freeRequest";
import { cn } from "@/lib/utils";

/** "Peça do seu jeito": a cliente escreve ou fala, e o pedido já vem preenchido para ela conferir. */
export function FreeRequest({ known, onFilled, onFailed }: { known: string[]; onFilled: (filled: FilledRequest) => void; onFailed: (text: string) => void }) {
  const [ready, setReady] = useState(false);
  const [text, setText] = useState("");
  const [reading, setReading] = useState(false);

  useEffect(() => {
    let alive = true;
    void freeRequestReady().then((on) => alive && setReady(on));
    return () => {
      alive = false;
    };
  }, []);

  if (!ready) return null;

  const read = async () => {
    setReading(true);
    const result = await readFreeRequest(text, { known });
    setReading(false);
    if (result.ok) return onFilled(result.filled);
    toast.error(result.error);
    onFailed(text);
  };

  return (
    <section className="card-lar mx-5 mt-5 flex flex-col gap-3 p-4" aria-labelledby="seu-jeito">
      <h2 id="seu-jeito" className="flex items-center gap-2 font-display text-[24px] font-extrabold leading-tight">
        <WandSparkles className="size-6 shrink-0 text-primary" aria-hidden="true" /> Peça do seu jeito
      </h2>
      <label htmlFor="pedido-livre" className="text-[16px] font-bold text-stone">
        Conte o que precisa. Nós preenchemos o pedido e você confere.
      </label>
      <textarea
        id="pedido-livre"
        className={cn(inputClass, "min-h-28 py-3 text-[17px]")}
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={FREE_TEXT_MAX}
        rows={4}
        disabled={reading}
        placeholder="Ex.: faxina sábado de manhã em Moema, 2 quartos, 1 banheiro, tenho cachorro"
      />
      <p className="flex items-start gap-2 text-[15px] font-bold text-stone">
        <Mic className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" /> Prefere falar? Toque no microfone do teclado.
      </p>
      <Button client className="min-h-14 text-[18px]" sending={reading} disabled={text.trim().length < 8} onClick={() => void read()}>
        {reading ? "Lendo seu pedido…" : "Preencher para mim"}
      </Button>
      <p className="text-[13px] font-semibold text-stone">Lido por inteligência artificial. Telefone, e-mail e endereço ficam de fora.</p>
    </section>
  );
}

/** Aviso no alto do formulário depois de preencher. */
export function FilledNotice({ missing, team }: { missing: number; team: boolean }) {
  return (
    <p role="status" className="mx-5 mt-4 flex items-start gap-2 rounded-2xl bg-brand-pale p-4 text-[16px] font-extrabold text-brand-deep">
      {team ? <MessageCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> : <WandSparkles className="mt-0.5 size-5 shrink-0" aria-hidden="true" />}
      <span>
        {team ? "Pedido em nome da cliente. " : "Preenchemos o que você contou. "}
        {missing === 0 ? "Confira antes de continuar." : missing === 1 ? "Confira e responda a pergunta que falta." : `Confira e responda as ${missing} perguntas que faltam.`}
      </span>
    </p>
  );
}
