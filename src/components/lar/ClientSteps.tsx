// Como funciona, em três passos. As fotos de cada tela ficam guardadas atrás de um botão (e abrem no link /#passo-a-passo).
import { useLocation } from "@tanstack/react-router";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { SpeechButton } from "@/components/lar/ui";
import { cn } from "@/lib/utils";

interface Step {
  title: string;
  text: string;
  image: string;
  height: number;
  alt: string;
  note?: string;
}

const ASK: Step[] = [
  { title: "Toque em “Pedir faxina” e escolha o tipo", text: "Na dúvida, escolha Faxina padrão. É a limpeza da casa toda.", image: "passo-1", height: 516, alt: "Lista de tipos de faxina, com a Faxina padrão marcada para tocar." },
  { title: "Conte como é a casa", text: "Quantos quartos e banheiros, se tem bicho, se você tem os produtos. É só tocar nas respostas.", image: "passo-2", height: 516, alt: "Desenho da casa e botões de mais e menos para dizer quantos quartos e salas." },
  { title: "Escolha o dia e a hora", text: "Toque no dia. Depois, toque na hora em que a diarista deve chegar.", image: "passo-3", height: 516, alt: "Calendário com os dias para tocar." },
  { title: "Escreva o endereço e o seu contato", text: "Bairro, rua, seu nome, WhatsApp e e-mail. Confira o número antes de enviar.", image: "passo-4", height: 516, alt: "Campos para escrever nome e celular.", note: "Seu telefone e seu endereço só aparecem para a diarista que você escolher." },
];

const AFTER: Step[] = [
  { title: "Espere os preços", text: "Cada diarista que pode ir manda o preço dela. Avisamos no seu e-mail quando chegar o primeiro. Pode fechar a página.", image: "passo-5", height: 516, alt: "Tela Pedido enviado, agora espere os preços." },
  { title: "Escolha a diarista", text: "Veja o preço e o perfil de cada uma. Gostou? Toque em “Escolher”. Ou deixe o Lustrei escolher por você.", image: "passo-6", height: 516, alt: "Cartão de uma diarista com o preço e o botão Escolher.", note: "A faxina só fica marcada depois que você escolhe." },
  { title: "Pague só depois da faxina", text: "Ela vai no dia marcado. Quando terminar, você paga direto para ela, no Pix.", image: "passo-7", height: 516, alt: "Tela com o valor e a chave Pix da diarista." },
];

const SHORT = [
  { title: "Peça", text: "Conte como é a casa e escolha o dia." },
  { title: "Escolha", text: "Veja o preço e o perfil de cada diarista." },
  { title: "Pague no fim", text: "Direto para ela, no Pix, depois da faxina." },
];

export function ClientSteps() {
  const wanted = useLocation({ select: (location) => location.hash === "passo-a-passo" });
  const [open, setOpen] = useState(wanted);
  useEffect(() => {
    if (wanted) setOpen(true);
  }, [wanted]);
  return (
    <section id="passo-a-passo" className="mx-auto max-w-3xl scroll-mt-4 px-5 pt-12 sm:px-8" aria-labelledby="passos-title">
      <h2 id="passos-title" className="font-display text-[28px] font-extrabold leading-tight tracking-[-0.015em]">Como funciona</h2>
      <ol className="relative mt-4 flex flex-col gap-5">
        <span className="absolute bottom-6 left-[19px] top-6 w-0.5 bg-mist" aria-hidden="true" />
        {SHORT.map((step, index) => (
          <li key={step.title} className="relative flex items-center gap-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-background text-[19px] font-extrabold text-primary">{index + 1}</span>
            <span>
              <strong className="block text-[21px] font-extrabold leading-tight">{step.title}</strong>
              <span className="block text-[17px] font-semibold leading-snug text-foreground/85">{step.text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-5 flex items-start gap-2 text-[16px] font-bold text-brand-deep">
        <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> Só a diarista escolhida recebe seu telefone e seu endereço.
      </p>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="passos-telas"
        onClick={() => setOpen((value) => !value)}
        className="mt-2 flex min-h-12 items-center gap-1.5 text-[18px] font-extrabold text-primary underline underline-offset-4"
      >
        {open ? "Esconder as telas" : "Ver tela por tela"} <ChevronDown className={cn("size-5", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open ? (
        <div id="passos-telas">
          <div className="mt-2 flex items-center gap-3">
            <SpeechButton target="#passos-ouvir" />
            <p className="text-[18px] font-semibold leading-tight">Prefere escutar? Toque aqui.</p>
          </div>
          <div id="passos-ouvir">
            <Group title="Primeiro, você pede" text="São 4 passos." steps={ASK} from={1} />
            <Group title="Depois, você escolhe" text="O pedido já foi. Agora falta pouco." steps={AFTER} from={5} />
          </div>
          <p className="mt-3 text-center text-[15px] font-bold text-stone">As telas são exemplos.</p>
        </div>
      ) : null}
    </section>
  );
}

function Group({ title, text, steps, from }: { title: string; text: string; steps: Step[]; from: number }) {
  return (
    <div className="mt-7">
      <h3 className="font-display text-[25px] font-extrabold leading-tight text-primary">{title}</h3>
      <p className="text-[17px] font-bold text-foreground/75">{text}</p>
      <ol start={from} className="mt-3 flex flex-col gap-4">
        {steps.map((step, index) => (
          <li key={step.title} className="card-lar flex flex-col gap-3 overflow-hidden p-4 sm:flex-row sm:items-center sm:gap-6">
            <div className="flex-1">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sol font-display text-[24px] font-extrabold text-night">{from + index}</span>
                <h4 className="pt-1.5 text-[21px] font-extrabold leading-tight">{step.title}</h4>
              </div>
              <p className="mt-2 text-[18px] font-semibold leading-7">{step.text}</p>
              {step.note ? (
                <p className="mt-2 flex items-start gap-2 text-[16px] font-extrabold text-brand-deep">
                  <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> {step.note}
                </p>
              ) : null}
            </div>
            <img
              src={`/telas/${step.image}.webp`}
              alt={step.alt}
              width={640}
              height={step.height}
              loading="lazy"
              decoding="async"
              className="mx-auto h-auto w-full max-w-[320px] rounded-2xl border-2 border-mist sm:w-[280px]"
            />
          </li>
        ))}
      </ol>
    </div>
  );
}
