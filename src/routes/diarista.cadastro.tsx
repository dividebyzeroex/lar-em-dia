import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { WelcomeIllustration } from "@/components/lar/illustrations";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { useDemo } from "@/lib/demo-store";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/cadastro")({ component: Cadastro });

const neighborhoodOptions = ["Jardim", "Vila Nova", "Centro", "Santa Rosa"];

function Cadastro() {
  useTitle("Boas-vindas · Lar em Dia");
  const { state, updateProfile } = useDemo();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [name, setName] = useState(state.profile.name);
  const [phone, setPhone] = useState(state.profile.phone);
  const [neighborhoods, setNeighborhoods] = useState(state.profile.neighborhoods);
  const [dailyRate, setDailyRate] = useState(String(state.profile.dailyRate));
  const [pixKey, setPixKey] = useState(state.profile.pixKey);
  const price = Number(dailyRate);
  const priceHint = price > 0 && price < 60 ? `Confira o valor: R$ ${price} parece pouco para uma diária.` : undefined;

  const toggleNeighborhood = (neighborhood: string) => {
    setNeighborhoods((current) => (current.includes(neighborhood) ? current.filter((item) => item !== neighborhood) : [...current, neighborhood]));
  };

  const finish = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step === 1) {
      setStep(2);
      return;
    }
    updateProfile({
      registered: true,
      name: name.trim() || "Maria Souza",
      phone,
      neighborhoods,
      dailyRate: price >= 60 ? price : 180,
      pixKey: pixKey.trim() || "maria.exemplo@lardemdia.test",
    });
    navigate({ to: "/diarista" });
  };

  return (
    <div className="pb-8">
      <section className="relative overflow-hidden bg-linear-to-br from-primary to-brand-bright px-5 pb-6 pt-28 text-primary-foreground">
        <p className="text-[17px] font-bold text-brand-soft">Passo {step} de 2</p>
        <h1 className="mt-2 max-w-[290px] font-display text-[34px] font-extrabold leading-tight">Boas-vindas ao Lar em Dia</h1>
        <p className="mt-2 max-w-[280px] text-[18px] text-brand-soft">Seus clientes, sua agenda e seu Pix num lugar só.</p>
        <div className="mt-5 flex gap-2" aria-label={`Passo ${step} de 2`}>
          <span className="h-2 w-16 rounded-full bg-sol" />
          <span className={cn("h-2 w-16 rounded-full transition", step === 2 ? "bg-sol" : "bg-card/35")} />
        </div>
        <WelcomeIllustration className="pointer-events-none absolute -right-12 top-28 w-48 opacity-90" />
      </section>

      <form onSubmit={finish} className="flex flex-col gap-4 px-5 pt-5">
        {step === 1 ? (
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
        ) : (
          <>
            <Field label="Diária (R$)" hint={priceHint}>
              <input className={inputClass} value={dailyRate} onChange={(event) => setDailyRate(event.target.value)} inputMode="decimal" type="number" min="1" required />
            </Field>
            <Field label="Chave Pix" hint="Use uma chave de exemplo nesta demonstração.">
              <input className={inputClass} value={pixKey} onChange={(event) => setPixKey(event.target.value)} required />
            </Field>
            <div className="rounded-2xl bg-brand-pale p-4 text-[17px] font-bold text-brand-deep">
              Você pode mudar tudo depois. Nenhuma cobrança real acontece.
            </div>
            <Button type="submit" variant="success">Pronto, começar</Button>
            <Button variant="ghost" onClick={() => setStep(1)}>Voltar ao passo 1</Button>
          </>
        )}
      </form>
    </div>
  );
}
