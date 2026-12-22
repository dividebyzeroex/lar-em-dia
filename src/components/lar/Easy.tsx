// Peças que ajudam quem tem pouca prática com o celular: atalho na tela inicial e ajuda no WhatsApp.
import { MessageCircle, MoreVertical, Share, Smartphone, SquarePlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { SUPPORT_WHATSAPP } from "@/lib/config";
import { useInstall } from "@/lib/install";
import { whatsappLink } from "@/lib/model";

/** Convite para deixar o Lustrei na tela do celular. Some quando já está instalado ou ela pede para esperar. */
export function InstallCard({ who }: { who: "diarista" | "cliente" }) {
  const install = useInstall();
  if (!install.show) return null;
  const why = who === "diarista" ? "Assim você abre a sua agenda com um toque, sem procurar o link." : "Assim você acompanha o pedido e pede a próxima faxina com um toque.";

  return (
    <section className="card-lar flex flex-col gap-3 border-2 border-primary/30 p-5" aria-labelledby="instalar-titulo">
      <div className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-mint text-primary">
          <Smartphone className="size-7" aria-hidden="true" />
        </span>
        <h2 id="instalar-titulo" className="font-display text-[22px] font-extrabold leading-tight">
          Deixe o Lustrei na tela do celular
        </h2>
      </div>
      <p className="text-[17px] leading-6">{why}</p>
      {install.canPrompt ? (
        <Button
          icon={<SquarePlus className="size-6" aria-hidden="true" />}
          onClick={async () => {
            if (await install.install()) toast.success("Pronto! O Lustrei está na tela do seu celular.");
          }}
        >
          Colocar na tela do celular
        </Button>
      ) : install.platform === "iphone" ? (
        <ol className="flex flex-col gap-2 text-[17px] font-bold">
          <li className="flex items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">1</span>
            Toque em <Share className="size-6 shrink-0 text-primary" aria-label="Compartilhar" /> embaixo da tela
          </li>
          <li className="flex items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">2</span>
            Escolha "Adicionar à Tela de Início"
          </li>
          <li className="flex items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">3</span>
            Toque em "Adicionar"
          </li>
        </ol>
      ) : (
        <ol className="flex flex-col gap-2 text-[17px] font-bold">
          <li className="flex items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">1</span>
            Toque em <MoreVertical className="size-6 shrink-0 text-primary" aria-label="os três pontinhos" /> no alto da tela
          </li>
          <li className="flex items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">2</span>
            Escolha "Adicionar à tela inicial"
          </li>
        </ol>
      )}
      <button type="button" onClick={install.later} className="min-h-12 text-[17px] font-extrabold text-stone">
        Agora não
      </button>
    </section>
  );
}

/** Botão de ajuda pelo WhatsApp do suporte. Só aparece quando o número está configurado. */
export function HelpButton({ text = "Oi! Preciso de ajuda com o Lustrei.", label = "Precisa de ajuda? Chame no WhatsApp", dark = false }: { text?: string; label?: string; dark?: boolean }) {
  if (!SUPPORT_WHATSAPP) return null;
  return (
    <a
      href={whatsappLink(SUPPORT_WHATSAPP, text)}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex min-h-14 items-center justify-center gap-2 rounded-[18px] border-2 px-4 text-[17px] font-extrabold ${dark ? "border-card/40 text-primary-foreground" : "border-mist bg-card text-success"}`}
    >
      <MessageCircle className="size-6 shrink-0" aria-hidden="true" />
      {label}
    </a>
  );
}
