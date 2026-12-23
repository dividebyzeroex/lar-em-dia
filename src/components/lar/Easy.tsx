// Peças que ajudam quem tem pouca prática com o celular: atalho na tela inicial e ajuda no WhatsApp.
import { BellOff, BellRing, MessageCircle, MoreVertical, Share, Smartphone, SquarePlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { SUPPORT_WHATSAPP } from "@/lib/config";
import { useInstall } from "@/lib/install";
import { whatsappLink } from "@/lib/model";
import { usePush } from "@/lib/push";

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

const NOTIFY_LATER = "lustrei-avisos-depois";

function laterActive(): boolean {
  return Number(window.localStorage.getItem(NOTIFY_LATER) ?? 0) > Date.now();
}

/**
 * Convite para ligar os avisos no celular. Diarista: faxinas novas e amigas.
 * Cliente (com watch): quando uma diarista responder ao pedido.
 */
export function NotifyCard({ who, watch, heading, message }: { who: "diarista" | "cliente"; watch?: { requestId: string; token: string }; heading?: string; message?: string }) {
  const push = usePush(watch);
  const [hidden, setHidden] = useState(() => typeof window !== "undefined" && laterActive());
  if (hidden || push.state === "carregando" || push.state === "sem-suporte" || push.state === "ligado" || push.state === "bloqueado") return null;

  const title = heading ?? (who === "diarista" ? "Quer ser avisada de faxinas novas?" : "Quer um aviso quando uma diarista responder?");
  const text =
    message ??
    (who === "diarista"
      ? "O celular toca quando chegar uma solicitação na sua cidade ou quando uma cliente escolher você, mesmo com o Lustrei fechado."
      : "O celular avisa assim que chegar a primeira resposta. Não precisa ficar abrindo a página.");

  return (
    <section className="card-lar flex flex-col gap-3 border-2 border-sol/40 p-5" aria-labelledby="avisos-titulo">
      <div className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-sol-tint text-brand-deep">
          <BellRing className="size-7" aria-hidden="true" />
        </span>
        <h2 id="avisos-titulo" className="font-display text-[22px] font-extrabold leading-tight">
          {title}
        </h2>
      </div>
      {push.state === "instalar-primeiro" ? (
        <p className="text-[17px] leading-6">
          No iPhone, os avisos funcionam com o Lustrei na tela de início. Coloque o Lustrei na tela, abra por lá e ligue os avisos.
        </p>
      ) : (
        <>
          <p className="text-[17px] leading-6">{text}</p>
          <Button
            icon={<BellRing className="size-6" aria-hidden="true" />}
            disabled={push.busy}
            onClick={async () => {
              const result = await push.turnOn();
              if (result.ok) toast.success(who === "diarista" ? "Pronto! Vamos avisar você." : "Pronto! Avisamos quando alguém responder.");
              else if (result.error) toast.error(result.error);
            }}
          >
            {push.busy ? "Ligando..." : who === "diarista" ? "Quero ser avisada" : "Quero o aviso"}
          </Button>
        </>
      )}
      <button
        type="button"
        onClick={() => {
          window.localStorage.setItem(NOTIFY_LATER, String(Date.now() + 7 * 864e5));
          setHidden(true);
        }}
        className="min-h-12 text-[17px] font-extrabold text-stone"
      >
        Agora não
      </button>
    </section>
  );
}

/** Linha de ajuste "Avisos no celular" (ligar e desligar). */
export function NotifySetting() {
  const push = usePush();
  if (push.state === "carregando" || push.state === "sem-suporte") return null;
  const on = push.state === "ligado";
  const note =
    push.state === "bloqueado"
      ? "Os avisos estão bloqueados. Libere nos ajustes do celular: Notificações → Lustrei (ou o navegador)."
      : push.state === "instalar-primeiro"
        ? "No iPhone, coloque o Lustrei na tela de início e abra por lá para ligar."
        : on
          ? "Ligados neste celular: faxinas novas, quando uma cliente escolher você e recados das amigas."
          : "Desligados. Ligue para saber das faxinas novas na hora.";

  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="ajuste-avisos">
      <div className="flex items-center justify-between gap-3">
        <h2 id="ajuste-avisos" className="flex items-center gap-2 font-display text-[22px] font-bold">
          {on ? <BellRing className="size-6 text-primary" aria-hidden="true" /> : <BellOff className="size-6 text-stone" aria-hidden="true" />}
          Avisos no celular
        </h2>
        {push.state === "ligado" || push.state === "desligado" ? (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby="ajuste-avisos"
            disabled={push.busy}
            onClick={async () => {
              if (on) {
                await push.turnOff();
                toast("Avisos desligados neste celular.");
              } else {
                const result = await push.turnOn();
                if (result.ok) toast.success("Avisos ligados!");
                else if (result.error) toast.error(result.error);
              }
            }}
            className={`relative h-9 w-16 shrink-0 rounded-full transition ${on ? "bg-primary" : "bg-mist"}`}
          >
            <span className={`absolute top-1 size-7 rounded-full bg-card shadow transition-all ${on ? "left-8" : "left-1"}`} />
          </button>
        ) : null}
      </div>
      <p className="text-[16px] leading-6 text-stone">{note}</p>
    </section>
  );
}
