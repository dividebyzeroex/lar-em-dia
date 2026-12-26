// Passo a passo para quem pede faxina, com a foto de cada tela. Os passos 1 a 4 são os mesmos do pedido em /pedir.
import { ShieldCheck } from "lucide-react";
import { SpeechButton } from "@/components/lar/ui";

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

export function ClientSteps() {
  return (
    <section id="passo-a-passo" className="mx-auto max-w-3xl scroll-mt-4 px-5 pt-10 sm:px-8" aria-labelledby="passos-title">
      <h2 id="passos-title" className="font-display text-[32px] font-extrabold leading-tight">Como pedir, passo a passo</h2>
      <div className="mt-3 flex items-center gap-3">
        <SpeechButton target="#passos-ouvir" />
        <p className="text-[18px] font-semibold leading-tight">Prefere escutar? Toque aqui.</p>
      </div>
      <div id="passos-ouvir">
        <Group title="Primeiro, você pede" text="São 4 passos." steps={ASK} from={1} />
        <Group title="Depois, você escolhe" text="O pedido já foi. Agora falta pouco." steps={AFTER} from={5} />
      </div>
      <p className="mt-3 text-center text-[15px] font-bold text-stone">As telas são exemplos.</p>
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
