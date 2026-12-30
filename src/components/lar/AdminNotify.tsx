// Painel: instalar como app e receber os avisos no celular.
import { BellOff, BellRing, Check, MoreVertical, RefreshCw, Send, Share, SquarePlus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ADMIN_TOPICS, useAdminPush } from "@/lib/adminPush";
import { isStandalone, useInstall } from "@/lib/install";
import { cn } from "@/lib/utils";

const LATER = "lustrei-painel-app-depois";
const primary = "flex min-h-14 items-center justify-center gap-2 rounded-[18px] bg-primary px-5 text-[18px] font-extrabold text-primary-foreground disabled:opacity-60";
const quiet = "flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-mist bg-card px-4 text-[16px] font-extrabold text-primary disabled:opacity-60";

type Push = ReturnType<typeof useAdminPush>;

async function turnOn(push: Push) {
  const error = await push.turnOn();
  if (error) toast.error(error);
  else toast.success("Pronto! Este aparelho recebe os avisos do painel.");
}

/** Como colocar o painel na tela do aparelho. */
function InstallSteps() {
  const install = useInstall();
  if (install.canPrompt) {
    return (
      <button
        type="button"
        className={cn(quiet, "self-start")}
        onClick={async () => {
          if (await install.install()) toast.success("Pronto! O painel está na sua tela, com o nome Painel.");
        }}
      >
        <SquarePlus className="size-5" aria-hidden="true" /> Instalar o app do painel
      </button>
    );
  }
  if (install.platform === "outro") return <p className="text-[16px] text-stone">No computador, use o Chrome ou o Edge e toque no ícone de instalar, no fim da barra de endereço.</p>;
  const steps =
    install.platform === "iphone"
      ? [
          <>
            No Safari, toque em <Share className="inline size-5 align-[-3px] text-primary" aria-label="Compartilhar" />
          </>,
          "Escolha “Adicionar à Tela de Início” e toque em “Adicionar”",
          "Abra o app Painel e entre com a sua conta",
          "Toque em “Ligar os avisos”",
        ]
      : [
          <>
            No Chrome, toque em <MoreVertical className="inline size-5 align-[-3px] text-primary" aria-label="os três pontinhos" />
          </>,
          "Escolha “Adicionar à tela inicial” ou “Instalar app”",
          "Abra pelo ícone Painel",
        ];
  return (
    <ol className="flex flex-col gap-2 text-[16px] font-bold">
      {steps.map((step, index) => (
        <li key={index} className="flex items-start gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-[15px] text-primary-foreground">{index + 1}</span>
          <span className="pt-0.5">{step}</span>
        </li>
      ))}
    </ol>
  );
}

/** No alto de "Meu dia", enquanto este aparelho não recebe os avisos. */
export function NotifyInvite() {
  const push = useAdminPush();
  const [hidden, setHidden] = useState(() => Number(window.localStorage.getItem(LATER) ?? 0) > Date.now());
  if (hidden || (push.state !== "desligado" && push.state !== "instalar-primeiro")) return null;
  return (
    <section className="card-lar flex max-w-[640px] flex-col gap-3 p-5" aria-labelledby="painel-avisos">
      <div className="flex items-start gap-3">
        <BellRing className="mt-0.5 size-7 shrink-0 text-warning" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 id="painel-avisos" className="font-display text-[22px] font-extrabold leading-tight">
            Saiba na hora, com o painel fechado
          </h2>
          <p className="mt-1 text-[16px] text-stone">O celular avisa quando chega cliente nova e quando algo precisa de você.</p>
        </div>
        <button
          type="button"
          aria-label="Agora não"
          className="-mr-2 -mt-2 flex size-11 shrink-0 items-center justify-center rounded-full text-stone"
          onClick={() => {
            window.localStorage.setItem(LATER, String(Date.now() + 7 * 864e5));
            setHidden(true);
          }}
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      {push.state === "desligado" ? (
        <button type="button" disabled={push.busy} className={primary} onClick={() => void turnOn(push)}>
          <BellRing className="size-6" aria-hidden="true" /> {push.busy ? "Ligando…" : "Ligar os avisos"}
        </button>
      ) : null}
      {isStandalone() ? null : (
        <>
          {push.state === "desligado" ? <p className="text-[16px] font-bold">Para ter o ícone Painel na tela, separado do Lustrei:</p> : null}
          <InstallSteps />
        </>
      )}
    </section>
  );
}

/** Ajustes: o app, os avisos deste aparelho e o que chega neles. */
export function NotifyAdmin() {
  const push = useAdminPush();
  const on = push.state === "ligado";
  const note = {
    carregando: "Conferindo este aparelho…",
    "sem-suporte": "Este navegador não recebe avisos. No celular, use o Chrome (Android) ou o Safari (iPhone).",
    "instalar-primeiro": "No iPhone, os avisos só funcionam com o painel instalado. Siga os passos abaixo.",
    bloqueado: "Os avisos estão bloqueados. Libere nos ajustes do celular: Notificações → Painel (ou o navegador).",
    desligado: "Desligados neste aparelho.",
    ligado: "Ligados neste aparelho, mesmo com o painel fechado.",
    erro: "Não conseguimos conferir este aparelho agora.",
  }[push.state];

  return (
    <section className="flex flex-col gap-4" aria-labelledby="adm-avisos">
      <h2 id="adm-avisos" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
        App e avisos no celular
      </h2>

      <div className="card-lar flex flex-col gap-3 p-5">
        <div className="flex items-center gap-3">
          {on ? <BellRing className="size-7 shrink-0 text-primary" aria-hidden="true" /> : <BellOff className="size-7 shrink-0 text-stone" aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            <h3 className="text-[19px] font-extrabold">Avisos</h3>
            <p className="text-[16px] text-stone" role="status">
              {note}
            </p>
          </div>
        </div>
        {push.state === "desligado" ? (
          <button type="button" disabled={push.busy} className={primary} onClick={() => void turnOn(push)}>
            <BellRing className="size-6" aria-hidden="true" /> {push.busy ? "Ligando…" : "Ligar os avisos"}
          </button>
        ) : null}
        {push.state === "erro" ? (
          <button type="button" className={cn(quiet, "self-start")} onClick={() => void push.retry()}>
            <RefreshCw className="size-5" aria-hidden="true" /> Tentar de novo
          </button>
        ) : null}
        {on ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={push.busy}
              className={quiet}
              onClick={async () => {
                const error = await push.test();
                if (error) toast.error(error);
                else toast.success("Mandamos um aviso. Ele aparece em alguns segundos.");
              }}
            >
              <Send className="size-5" aria-hidden="true" /> Mandar um aviso de teste
            </button>
            <button
              type="button"
              disabled={push.busy}
              className={cn(quiet, "text-stone")}
              onClick={async () => {
                const error = await push.turnOff();
                if (error) toast.error(error);
                else toast("Avisos desligados neste aparelho.");
              }}
            >
              Desligar
            </button>
          </div>
        ) : null}
      </div>

      {on ? (
        <fieldset className="card-lar flex flex-col p-5">
          <legend className="sr-only">O que chega neste aparelho</legend>
          <h3 className="text-[19px] font-extrabold" aria-hidden="true">
            O que chega neste aparelho
          </h3>
          {ADMIN_TOPICS.map((topic) => {
            const checked = push.topics.includes(topic.id);
            return (
              <label key={topic.id} className="flex min-h-16 cursor-pointer items-center gap-3 border-t border-mist py-3 first-of-type:border-0">
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={checked}
                  disabled={push.busy}
                  onChange={async (event) => {
                    const error = await push.choose(topic.id, event.target.checked);
                    if (error) toast.error(error);
                  }}
                />
                <span
                  className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg border-2 peer-focus-visible:outline peer-focus-visible:outline-4 peer-focus-visible:outline-sol", checked ? "border-primary bg-primary text-primary-foreground" : "border-stone bg-card")}
                  aria-hidden="true"
                >
                  {checked ? <Check className="size-5" /> : null}
                </span>
                <span className="min-w-0">
                  <span className="block text-[17px] font-extrabold leading-snug">{topic.label}</span>
                  <span className="block text-[15px] text-stone">{topic.about}</span>
                </span>
              </label>
            );
          })}
          <p className="border-t border-mist pt-3 text-[15px] font-bold text-stone">Pedido de ajuda durante a faxina e denúncia chegam sempre.</p>
        </fieldset>
      ) : null}

      {isStandalone() ? null : (
        <div className="card-lar flex flex-col gap-3 p-5">
          <h3 className="text-[19px] font-extrabold">Painel como app</h3>
          <p className="text-[16px] text-stone">Fica na tela do celular com o nome Painel, separado do app Lustrei. O ícone ganha uma marca quando algo espera você.</p>
          <InstallSteps />
        </div>
      )}
    </section>
  );
}
