// Passo 2 do pedido, uma pergunta por tela. A casinha fica no alto e muda com cada resposta.
import { Check, ChevronRight, MessageSquareText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Casinha } from "@/components/lar/Casinha";
import { HousePicker } from "@/components/lar/HouseDetails";
import { WhoFor } from "@/components/lar/Receiver";
import { IncludedList } from "@/components/lar/RequestDetails";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { Button, inputClass } from "@/components/lar/ui";
import { formatBRLShort, isCleaning, type HouseDetails, type ServiceType } from "@/lib/model";
import { QuestionField } from "@/components/lar/RequestDetails";
import { answered, BASIC_EXTRAS, MESSAGE_MAX, toggleAnswer, type Answers, type ServiceGuide, type ServiceQuestion } from "@/lib/serviceDetails";
import { cn } from "@/lib/utils";

/** As telas do passo 2, em ordem. O lugar vem antes da contagem: a casinha já aparece com a forma certa. */
export function askScreens(guide: ServiceGuide): string[] {
  const ids = guide.questions.map((question) => question.id);
  return ["inicio", ...ids.filter((id) => id === "lugar"), ...(guide.rooms === "none" ? [] : ["casa"]), ...ids.filter((id) => id !== "lugar"), "mais"];
}

export function AskDetails({
  type,
  guide,
  advanced = [],
  asking,
  house,
  onHouse,
  answers,
  onAnswers,
  message,
  onMessage,
  other,
  onOther,
  houseError,
  onNext,
  onFinish,
}: {
  type: ServiceType;
  guide: ServiceGuide;
  /** Pedido expresso: perguntas que ficam em "Configurações avançadas", sem ser obrigatórias. */
  advanced?: ServiceQuestion[];
  asking: string;
  house: HouseDetails;
  onHouse: (value: HouseDetails) => void;
  answers: Answers;
  onAnswers: (value: Answers) => void;
  message: string;
  onMessage: (value: string) => void;
  other: boolean;
  onOther: (value: boolean) => void;
  houseError: string | undefined;
  /** Vai para a pergunta seguinte. */
  onNext: () => void;
  /** Acabaram as perguntas: escolher o dia. */
  onFinish: () => void;
}) {
  const question = guide.questions.find((item) => item.id === asking);
  const scene = guide.rooms !== "none" && asking !== "inicio";
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const timer = useRef(0);
  const [tried, setTried] = useState(false);
  // Resposta de antes (a pessoa voltou): mostra "Continuar". Resposta nova segue sozinha.
  const [kept, setKept] = useState(false);
  const basicExtras = guide.extras.filter((id) => BASIC_EXTRAS.includes(id));
  const moreExtras = guide.extras.filter((id) => !BASIC_EXTRAS.includes(id));
  const extrasChosen = house.extras.some((id) => moreExtras.includes(id)) || advanced.some((item) => answered(item, answers).length > 0);
  const [more, setMore] = useState(extrasChosen || message.trim() !== "");

  // Leitor de tela e botão "Ouvir" começam pela pergunta nova.
  useEffect(() => {
    setTried(false);
    setKept(Boolean(question && answered(question, answers).length > 0));
    if (first.current) first.current = false;
    else heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
    return () => window.clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking]);

  const title = question ? question.label : asking === "casa" ? (guide.rooms === "bathrooms" ? "Quantos banheiros?" : "Quantos cômodos tem?") : asking === "mais" ? (guide.extras.length > 0 ? "Quer acrescentar algo?" : "Quer explicar mais alguma coisa?") : type.name;
  const picked = question ? answered(question, answers) : [];

  // O aviso fica junto da pergunta: embaixo, o botão poderia cobrir.
  const problem = !tried ? "" : asking === "casa" ? (houseError ?? "") : question && picked.length === 0 ? "Toque em uma opção para continuar." : "";

  const choose = (option: string) => {
    if (!question) return;
    onAnswers(toggleAnswer(question, answers, option));
    window.clearTimeout(timer.current);
    // Uma resposta só: mostra a marca (e a casinha mudando) e segue sozinho.
    if (!question.multi || option === question.none) timer.current = window.setTimeout(onNext, 420);
  };

  return (
    <>
      {scene ? (
        <div className="vt-scene bg-linear-to-t from-brand-soft from-[10.7%] to-brand-pale to-[10.7%]">
          <Casinha className="[@media(max-height:700px)]:h-[120px]" house={house} answers={answers} bathroomsOnly={guide.rooms === "bathrooms"} />
        </div>
      ) : null}
      <div key={asking} className="route-enter flex flex-1 flex-col gap-4 px-5 pt-5">
        <div className={cn(asking === "inicio" && "flex items-center gap-3")}>
          {asking === "inicio" ? <ServiceIcon icon={type.icon} className="size-14" /> : null}
          <div>
            <h1 ref={heading} tabIndex={-1} className="font-display text-[29px] font-extrabold leading-[1.12] outline-none">
              {title}
            </h1>
            {asking === "inicio" ? (
              <p className="text-[17px] font-bold text-stone">
                {type.hours === 1 ? "Uma hora" : `Umas ${type.hours} horas`}, <span className="whitespace-nowrap">a partir de {formatBRLShort(type.minPrice)}</span>
              </p>
            ) : problem ? (
              <p role="alert" className="mt-1 text-[17px] font-bold text-error-deep">{problem}</p>
            ) : asking === "casa" ? (
              <p className="mt-1 text-[17px] font-bold text-stone">Toque no + para contar.</p>
            ) : question?.multi ? (
              <p className="mt-1 text-[17px] font-bold text-stone">Pode marcar mais de um.</p>
            ) : null}
          </div>
        </div>

        {asking === "inicio" ? (
          <>
            <div className="card-lar p-4">
              <IncludedList guide={guide} />
            </div>
            <WhoFor other={other} onChange={onOther} />
          </>
        ) : null}

        {asking === "casa" ? <HousePicker part="comodos" value={house} onChange={onHouse} bathroomsOnly={guide.rooms === "bathrooms"} error={tried ? houseError : undefined} /> : null}
        {asking === "casa" && basicExtras.length > 0 ? <HousePicker part="extras" value={house} onChange={onHouse} extras={basicExtras} /> : null}

        {question ? (
          <div role={question.multi ? "group" : "radiogroup"} aria-label={question.label} className="flex flex-col gap-2.5">
            {question.options.map((option) => {
              const active = picked.includes(option);
              return (
                <button
                  key={option}
                  type="button"
                  role={question.multi ? "checkbox" : "radio"}
                  aria-checked={active}
                  onClick={() => choose(option)}
                  className={cn(
                    "flex min-h-[62px] items-center gap-3 rounded-[20px] border-2 px-4 py-2 text-left text-[19px] font-extrabold leading-tight transition active:scale-[0.98]",
                    active ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card",
                  )}
                >
                  <span className="flex-1">{option}</span>
                  <span className={cn("flex size-7 shrink-0 items-center justify-center border-2", question.multi ? "rounded-lg" : "rounded-full", active ? "border-primary bg-primary text-primary-foreground" : "border-mist")} aria-hidden="true">
                    {active ? <Check className="size-5" strokeWidth={3} /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}

        {asking === "mais" ? (
          more ? (
            <>
              {advanced.length > 0 || moreExtras.length > 0 ? <p className="-mt-2 text-[17px] font-bold text-stone">Nada aqui é obrigatório. Ajuda {isCleaning(type.id) ? "a diarista" : "o profissional"} a dar o preço certo.</p> : null}
              {advanced.map((item) => (
                <QuestionField key={item.id} question={item} answers={answers} onChange={onAnswers} />
              ))}
              {moreExtras.length > 0 ? <HousePicker part="extras" value={house} onChange={onHouse} extras={moreExtras} /> : null}
              <label className="flex flex-col gap-2 text-[18px] font-extrabold">
                <span className="flex items-center gap-2">
                  <MessageSquareText className="size-5 text-primary" aria-hidden="true" /> Recado para {isCleaning(type.id) ? "a diarista" : "o profissional"} (se quiser)
                </span>
                <textarea
                  className={cn(inputClass, "min-h-28 py-3 text-[17px]")}
                  value={message}
                  onChange={(event) => onMessage(event.target.value)}
                  maxLength={MESSAGE_MAX}
                  rows={3}
                  placeholder={guide.rooms === "none" ? "Ex.: as camisas são de linho" : "Ex.: 2 suítes em cima, cozinha grande, quero lavar o chão da sala"}
                />
              </label>
            </>
          ) : (
            <div className="flex flex-col gap-2.5">
              <Choice onClick={onFinish}>Não, já contei tudo</Choice>
              <Choice onClick={() => setMore(true)}>{advanced.length > 0 || moreExtras.length > 0 ? "Configurações avançadas" : "Sim, escrever um recado"}</Choice>
            </div>
          )
        ) : null}

        {asking === "inicio" || asking === "casa" || question?.multi || kept || (asking === "mais" && more) ? (
          <div className="sticky bottom-0 -mx-5 mt-auto bg-foam px-5 pb-5 pt-3">
            <Button
              client
              className="min-h-16 text-[20px]"
              icon={<ChevronRight className="size-6" aria-hidden="true" />}
              onClick={() => {
                window.clearTimeout(timer.current);
                if (asking === "mais") return onFinish();
                if ((asking === "casa" && houseError) || (question && picked.length === 0)) {
                  setTried(true);
                  return window.scrollTo({ top: 0, behavior: "smooth" });
                }
                onNext();
              }}
            >
              {asking === "mais" ? "Escolher o dia" : "Continuar"}
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
}

function Choice({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[68px] items-center gap-3 rounded-[20px] border-2 border-mist bg-card px-4 py-2 text-left text-[19px] font-extrabold leading-tight transition active:scale-[0.98]"
    >
      <span className="flex-1">{children}</span>
      <ChevronRight className="size-6 shrink-0 text-primary" aria-hidden="true" />
    </button>
  );
}
