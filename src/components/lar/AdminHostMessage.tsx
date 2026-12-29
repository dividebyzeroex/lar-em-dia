// Painel: mensagem pronta para mandar a quem aluga imóvel por dias. Os valores vêm dos Ajustes.
import { Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { freeText } from "@/lib/business";
import { formatBRLShort } from "@/lib/model";
import { useAppSettings } from "@/lib/settings";

export function AdminHostMessage() {
  const { bizFree, feeBusiness } = useAppSettings();
  const price =
    feeBusiness > 0
      ? `${bizFree > 0 ? `${freeText(bizFree, "limpeza")} do Lustrei. Depois são` : "A taxa do Lustrei é de"} ${formatBRLShort(feeBusiness)} por limpeza, e você só paga quando escolher a diarista. O valor da diarista é à parte, direto para ela.`
      : "Por enquanto, o Lustrei não cobra taxa. Você paga só o valor da diarista, direto para ela.";
  const message = `Oi! Você aluga imóvel por temporada em São Paulo, no Airbnb ou no Booking?\n\nO Lustrei ajuda você a achar diarista para a limpeza entre um hóspede e outro:\n\n✅ Você diz a hora que o hóspede sai e até que horas o imóvel precisa ficar pronto\n✅ Vê o preço de cada diarista e escolhe quem vai\n✅ Recebe um aviso quando o imóvel estiver pronto\n\n${price}\n\nVeja como funciona: https://lustrei.com.br/temporada`;
  return (
    <details className="card-lar p-4">
      <summary className="cursor-pointer text-[18px] font-extrabold">Mensagem para quem aluga no Airbnb</summary>
      <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-foam p-3 text-[16px]">{message}</p>
      <div className="mt-3 flex flex-col gap-2">
        <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-success px-4 text-[17px] font-extrabold text-primary-foreground">
          <MessageCircle className="size-5" aria-hidden="true" /> Mandar no WhatsApp
        </a>
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard.writeText(message).then(
              () => toast.success("Mensagem copiada."),
              () => toast.error("Não deu para copiar. Segure o dedo no texto e copie."),
            )
          }
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-mist px-4 text-[16px] font-extrabold"
        >
          <Copy className="size-5" aria-hidden="true" /> Copiar a mensagem
        </button>
      </div>
      <p className="mt-2 text-[15px] font-semibold text-stone">Mande para pessoas que você conhece ou em grupos que aceitam divulgação.</p>
    </details>
  );
}
