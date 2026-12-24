// Painel: a cliente pediu pelo WhatsApp. Cola a conversa, o pedido abre preenchido e a equipe confere antes de enviar.
import { useNavigate } from "@tanstack/react-router";
import { ClipboardPaste } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, inputClass } from "@/components/lar/ui";
import { CHAT_MAX, freeRequestReady, readFreeRequest, saveTeamDraft, type FilledRequest } from "@/lib/freeRequest";
import { cn } from "@/lib/utils";

export function ChatRequestAdmin() {
  const navigate = useNavigate();
  const [ready, setReady] = useState<boolean | null>(null);
  const [text, setText] = useState("");
  const [reading, setReading] = useState(false);

  useEffect(() => {
    void freeRequestReady().then(setReady);
  }, []);

  const open = (filled: FilledRequest | null) => {
    saveTeamDraft(filled);
    void navigate({ to: "/pedir", search: { equipe: true, ...(filled?.service ? { tipo: filled.service, passo: "dados" as const } : {}) } });
  };

  const read = async () => {
    setReading(true);
    const result = await readFreeRequest(text, { team: true });
    setReading(false);
    if (!result.ok) return void toast.error(result.error.replace("Escolha abaixo, é rapidinho.", "Preencha à mão."));
    open(result.filled);
  };

  return (
    <section className="card-lar flex flex-col gap-3 p-4" aria-labelledby="conversa-titulo">
      <h2 id="conversa-titulo" className="flex items-center gap-2 font-display text-[24px] font-extrabold">
        <ClipboardPaste className="size-6 shrink-0 text-primary" aria-hidden="true" /> Pedido por WhatsApp
      </h2>
      {ready ? (
        <>
          <label htmlFor="conversa" className="text-[16px] font-bold text-stone">
            Cole a conversa com a cliente. O pedido abre preenchido e você confere antes de enviar.
          </label>
          <textarea id="conversa" className={cn(inputClass, "min-h-32 py-3 text-[16px]")} value={text} onChange={(event) => setText(event.target.value)} maxLength={CHAT_MAX} rows={5} disabled={reading} />
          <Button sending={reading} disabled={text.trim().length < 8} onClick={() => void read()}>
            {reading ? "Lendo a conversa…" : "Ler a conversa"}
          </Button>
        </>
      ) : (
        <p className="text-[16px] font-bold text-stone">
          Faça o pedido no lugar da cliente. No fim, você manda o link para ela acompanhar.
          {ready === false ? " Para colar a conversa e preencher sozinho, falta ligar a chave da inteligência artificial na Vercel." : ""}
        </p>
      )}
      <Button variant="secondary" onClick={() => open(null)}>
        Preencher à mão
      </Button>
    </section>
  );
}
