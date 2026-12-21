import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CalendarCheck2, ChevronRight, QrCode, Users } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { WelcomeIllustration } from "@/components/lar/illustrations";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { useDemo } from "@/lib/demo-store";
import { runTransition } from "@/lib/transitions";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/cadastro")({ component: Cadastro });

const neighborhoodOptions = ["Jardim", "Vila Nova", "Centro", "Santa Rosa"];
const EXAMPLE_CODE = "2580";

type Step = "inicio" | "dados" | "codigo" | "preco";
const ORDER: Step[] = ["inicio", "dados", "codigo", "preco"];

function Cadastro() {
  useTitle("Boas-vindas · Lustrei");
  const { state, updateProfile } = useDemo();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("inicio");
  const [name, setName] = useState(state.profile.name);
  const [phone, setPhone] = useState(state.profile.phone);
  const [neighborhoods, setNeighborhoods] = useState(state.profile.neighborhoods);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | undefined>();
  const [dailyRate, setDailyRate] = useState(String(state.profile.dailyRate));
  const [pixKey, setPixKey] = useState(state.profile.pixKey);
  const [extras, setExtras] = useState<string[]>(state.profile.services.filter((service) => service.enabled && service.id !== "padrao").map((service) => service.id));
  const codeInput = useRef<HTMLInputElement>(null);
  const price = Number(dailyRate);
  const priceHint = price > 0 && price < 60 ? `Confira o valor: R$ ${price} parece pouco para uma diária.` : undefined;
  const stepNumber = ORDER.indexOf(step);

  const goTo = (next: Step) => {
    const back = ORDER.indexOf(next) < ORDER.indexOf(step);
    runTransition(() => setStep(next), back ? "back" : "forward");
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    if (step === "codigo") codeInput.current?.focus();
  }, [step]);

  const toggleNeighborhood = (neighborhood: string) => {
    setNeighborhoods((current) => (current.includes(neighborhood) ? current.filter((item) => item !== neighborhood) : [...current, neighborhood]));
  };

  const checkCode = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 4);
    setCode(digits);
    setCodeError(undefined);
    if (digits.length < 4) return;
    if (digits === EXAMPLE_CODE) {
      window.setTimeout(() => goTo("preco"), 250);
    } else {
      setCodeError("Esse código não confere. Confira a mensagem.");
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step === "dados") {
      goTo("codigo");
      return;
    }
    if (step === "codigo") {
      checkCode(code);
      return;
    }
    const padraoPrice = price >= 60 ? price : 180;
    updateProfile({
      registered: true,
      name: name.trim() || "Maria Souza",
      phone,
      neighborhoods,
      dailyRate: padraoPrice,
      pixKey: pixKey.trim() || "maria.exemplo@lustrei.test",
      services: state.profile.services.map((service) =>
        service.id === "padrao" ? { ...service, price: padraoPrice, enabled: true } : { ...service, enabled: extras.includes(service.id) },
      ),
    });
    navigate({ to: "/diarista" });
  };

  if (step === "inicio") {
    return (
      <div className="relative flex min-h-screen flex-col overflow-hidden bg-linear-to-b from-night via-brand-deep to-primary px-5 pb-8 pt-28 text-primary-foreground sm:min-h-[900px]">
        <span className="bubble-float pointer-events-none absolute right-6 top-28 block size-16 rounded-full border-4 border-card/25" aria-hidden="true" />
        <span className="bubble-float-delayed pointer-events-none absolute right-24 top-48 block size-8 rounded-full border-4 border-card/25" aria-hidden="true" />
        <WelcomeIllustration className="mx-auto w-full max-w-[260px]" />
        <h1 className="mt-4 font-display text-[36px] font-extrabold leading-tight">Seu trabalho, do seu jeito</h1>
        <p className="mt-2 text-[19px] text-brand-soft">Clientes, agenda e Pix num lugar só.</p>
        <ul className="mt-6 flex flex-col gap-3">
          {[
            { icon: Users, text: "Seus clientes ficam com você" },
            { icon: CalendarCheck2, text: "Confirma a faxina na véspera com um toque" },
            { icon: QrCode, text: "Pix direto na sua conta, sem comissão" },
          ].map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 rounded-2xl bg-card/12 p-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-sol text-night">
                <Icon className="size-6" aria-hidden="true" />
              </span>
              <span className="text-[18px] font-extrabold">{text}</span>
            </li>
          ))}
        </ul>
        <p className="mt-5 text-[17px] font-bold text-sol">Plano de R$ 59 por mês. Nada é cobrado nesta demonstração.</p>
        <Button variant="manga" className="mt-auto min-h-16 text-[21px]" icon={<ChevronRight className="size-6" aria-hidden="true" />} onClick={() => goTo("dados")}>
          Começar
        </Button>
      </div>
    );
  }

  return (
    <div className="pb-8">
      <section className="relative overflow-hidden bg-linear-to-br from-primary to-brand-bright px-5 pb-6 pt-28 text-primary-foreground">
        <p className="text-[17px] font-bold text-brand-soft">Passo {stepNumber} de 3</p>
        <h1 className="mt-2 max-w-[290px] font-display text-[34px] font-extrabold leading-tight">
          {step === "dados" ? "Quem é você?" : step === "codigo" ? "Confira seu celular" : "Quanto você cobra?"}
        </h1>
        <p className="mt-2 max-w-[280px] text-[18px] text-brand-soft">
          {step === "dados" ? "Seus clientes vão ver isso." : step === "codigo" ? `Mandamos um código por SMS para ${phone}.` : "Você pode mudar quando quiser."}
        </p>
        <div className="mt-5 flex gap-2" aria-label={`Passo ${stepNumber} de 3`}>
          {[1, 2, 3].map((item) => (
            <span key={item} className={cn("h-2 w-14 rounded-full transition-colors duration-300", item <= stepNumber ? "bg-sol" : "bg-card/35")} />
          ))}
        </div>
        <WelcomeIllustration className="pointer-events-none absolute -right-12 top-28 w-44 opacity-90" />
      </section>

      <form onSubmit={submit} className="flex flex-col gap-4 px-5 pt-5">
        {step === "dados" ? (
          <>
            <Field label="Seu nome">
              <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required />
            </Field>
            <Field label="Seu celular">
              <input className={inputClass} value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" inputMode="tel" required />
            </Field>
            <fieldset>
              <legend className="mb-2 text-[17px] font-bold">Bairros onde você atende</legend>
              <div className="flex flex-wrap gap-2">
                {neighborhoodOptions.map((neighborhood) => {
                  const selected = neighborhoods.includes(neighborhood);
                  return (
                    <button
                      key={neighborhood}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleNeighborhood(neighborhood)}
                      className={cn(
                        "min-h-14 rounded-full border-2 px-4 text-[17px] font-extrabold transition active:scale-[0.97]",
                        selected ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card text-foreground",
                      )}
                    >
                      {selected ? "✓ " : ""}
                      {neighborhood}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <Button type="submit">Continuar</Button>
          </>
        ) : step === "codigo" ? (
          <>
            <label className="flex flex-col gap-3 text-[17px] font-bold">
              <span>Código de 4 números</span>
              <span className="relative block">
                <input
                  ref={codeInput}
                  className="absolute inset-0 h-full w-full opacity-0"
                  value={code}
                  onChange={(event) => checkCode(event.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={4}
                  aria-describedby="codigo-ajuda"
                />
                <span className="grid grid-cols-4 gap-3" aria-hidden="true">
                  {[0, 1, 2, 3].map((index) => {
                    const digit = code[index];
                    const current = index === code.length;
                    return (
                      <span
                        key={index}
                        className={cn(
                          "flex h-20 items-center justify-center rounded-2xl border-2 bg-card font-display text-[40px] font-extrabold transition",
                          codeError ? "border-error text-error" : digit ? "border-primary text-foreground" : current ? "border-sol" : "border-mist",
                          digit && "confetti-pop",
                        )}
                      >
                        {digit ?? ""}
                      </span>
                    );
                  })}
                </span>
              </span>
            </label>
            {codeError ? <p className="text-[17px] font-bold text-error" role="alert">{codeError}</p> : null}
            <p id="codigo-ajuda" className="rounded-2xl bg-sol-tint p-4 text-[17px] font-bold text-warning">
              Código de exemplo: {EXAMPLE_CODE}. Nenhum SMS é enviado nesta demonstração.
            </p>
            <Button type="button" variant="secondary" onClick={() => checkCode(EXAMPLE_CODE)}>
              Usar o código de exemplo
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setCode("");
                setCodeError(undefined);
                toast.success("Código de exemplo enviado de novo.");
              }}
            >
              Mandar o código de novo
            </Button>
            <Button variant="ghost" onClick={() => goTo("dados")}>Corrigir meu celular</Button>
          </>
        ) : (
          <>
            <Field label="Faxina padrão, a casa toda (R$)" hint={priceHint}>
              <input className={inputClass} value={dailyRate} onChange={(event) => setDailyRate(event.target.value)} inputMode="decimal" type="number" min="1" required />
            </Field>
            <fieldset>
              <legend className="mb-2 text-[17px] font-bold">Você também faz?</legend>
              <div className="flex flex-col gap-2">
                {state.profile.services
                  .filter((service) => service.id !== "padrao")
                  .map((service) => {
                    const on = extras.includes(service.id);
                    return (
                      <button
                        key={service.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setExtras((current) => (on ? current.filter((id) => id !== service.id) : [...current, service.id]))}
                        className={cn(
                          "flex min-h-16 items-center gap-3 rounded-[20px] border-2 bg-card px-3 text-left transition active:scale-[0.97]",
                          on ? "border-primary bg-brand-pale" : "border-mist",
                        )}
                      >
                        <ServiceIcon icon={service.icon} muted={!on} className="size-10" />
                        <span className="flex-1 text-[18px] font-extrabold">{service.name}</span>
                        <span className={cn("text-[17px] font-extrabold", on ? "text-primary" : "text-stone")}>{on ? `✓ R$ ${service.price}` : "Não"}</span>
                      </button>
                    );
                  })}
              </div>
              <p className="mt-2 text-[16px] font-bold text-stone">Depois você muda os preços em Eu, Meus serviços.</p>
            </fieldset>
            <Field label="Chave Pix" hint="Use uma chave de exemplo nesta demonstração.">
              <input className={inputClass} value={pixKey} onChange={(event) => setPixKey(event.target.value)} required />
            </Field>
            <div className="rounded-2xl bg-brand-pale p-4 text-[17px] font-bold text-brand-deep">
              Você pode mudar tudo depois. Nenhuma cobrança real acontece.
            </div>
            <Button type="submit" variant="success">Pronto, começar</Button>
            <Button variant="ghost" onClick={() => goTo("dados")}>Voltar ao passo 1</Button>
          </>
        )}
      </form>
    </div>
  );
}
