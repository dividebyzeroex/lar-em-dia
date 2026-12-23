// Lista de espera das clientes enquanto a cidade está em pré-lançamento.
import { Bell, Check, ChevronRight, MapPin, Sparkles } from "lucide-react";
import { CityPicker, NeighborhoodSelect } from "./PlaceFields";
import { InviteProCard } from "@/components/lar/InvitePro";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { findPrelaunch, joinWaitlist, notOpenYet, type PrelaunchCity } from "@/lib/launch";
import { maskPhone, validPhone } from "@/lib/model";
import { cn } from "@/lib/utils";

interface Props {
  cities: PrelaunchCity[];
  initial: { name: string; phone: string; city: string; neighborhood: string };
  serviceId?: string;
  /** A cidade já abriu, ou o bairro está no piloto: segue para o pedido normal. */
  onOpenCity: (city: string, neighborhood?: string) => void;
}

export function Waitlist({ cities, initial, serviceId, onOpenCity }: Props) {
  const main = cities[0]!;
  const [name, setName] = useState(initial.name);
  const [phone, setPhone] = useState(initial.phone);
  const [city, setCity] = useState(initial.city || main.city);
  const [neighborhood, setNeighborhood] = useState(initial.neighborhood);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const names = cities.map((item) => item.city).join(", ");
  const pilots = cities.filter((item) => item.pilot.length > 0);
  // Com bairros já atendidos, pergunta primeiro onde é a faxina. Quem já disse um bairro de fora vai direto para a lista.
  const [asking, setAsking] = useState(() => pilots.length > 0 && !initial.neighborhood.trim());

  const submit = async () => {
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = "Escreva seu nome.";
    if (!validPhone(phone)) next.phone = "Confira o celular com DDD.";
    if (city.trim().length < 2) next.city = "Escreva e toque na sua cidade na lista.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    if (!notOpenYet(cities, city, neighborhood)) return onOpenCity(city.trim(), neighborhood.trim());
    setSending(true);
    const result = await joinWaitlist({ name: name.trim(), phone, city: city.trim(), neighborhood: neighborhood.trim(), serviceId });
    setSending(false);
    if (!result.ok) return void toast.error(result.error);
    if (result.open) return onOpenCity(city.trim(), neighborhood.trim());
    setDone(true);
  };

  if (done) {
    return (
      <div className="flex flex-1 flex-col items-center gap-4 px-6 py-12 text-center" role="status">
        <span className="flex size-20 items-center justify-center rounded-full bg-success-bg">
          <Check className="size-10 text-success" aria-hidden="true" />
        </span>
        <h1 className="font-display text-[30px] font-extrabold leading-tight">Pronto, {name.trim().split(" ")[0]}!</h1>
        <p className="text-[18px] font-bold text-stone">
          Você está na lista. Quando o Lustrei chegar {findPrelaunch(cities, city)?.pilot.length ? "ao seu bairro" : `em ${city.trim()}`}, mandamos uma mensagem no seu WhatsApp para você pedir sua faxina.
        </p>
        <InviteProCard name={name} neighborhood={neighborhood} city={city} prelaunch />
      </div>
    );
  }

  if (asking) {
    return (
      <>
        <div className="bg-linear-to-br from-primary to-brand-bright px-5 pb-6 pt-6 text-primary-foreground">
          <p className="flex items-center gap-2 text-[15px] font-extrabold text-sol">
            <MapPin className="size-4" aria-hidden="true" /> {pilots.map((item) => item.city).join(", ")}
          </p>
          <h1 className="mt-2 font-display text-[30px] font-extrabold leading-tight">Em que bairro é a faxina?</h1>
          <p className="mt-2 text-[17px] font-semibold text-brand-soft">Já atendemos os bairros abaixo. Toque no seu.</p>
        </div>
        <div className="flex flex-col gap-3 px-5 pb-8 pt-5">
          {pilots.map((item) => (
            <ul key={item.city} className="flex flex-col gap-2" aria-label={`Bairros atendidos em ${item.city}`}>
              {item.pilot.map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    onClick={() => onOpenCity(item.city, name)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-[20px] border-2 border-mist bg-card px-4 text-left text-[18px] font-extrabold transition hover:border-primary active:scale-[0.97]"
                  >
                    <MapPin className="size-5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="flex-1">{name}</span>
                    <ChevronRight className="size-5 shrink-0 text-stone" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ))}
          <button
            type="button"
            onClick={() => {
              setAsking(false);
              window.scrollTo({ top: 0 });
            }}
            className="mt-2 flex min-h-14 items-center justify-center rounded-[20px] border-2 border-primary px-4 text-[17px] font-extrabold text-primary"
          >
            Meu bairro não está aqui
          </button>
          <button type="button" onClick={() => onOpenCity("")} className="flex min-h-12 items-center justify-center gap-1 text-[16px] font-extrabold text-primary underline">
            Sou de outra cidade <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="bg-linear-to-br from-primary to-brand-bright px-5 pb-6 pt-6 text-primary-foreground">
        <p className="flex items-center gap-2 text-[15px] font-extrabold text-sol">
          <Sparkles className="size-4" aria-hidden="true" /> {pilots.length > 0 ? "Em breve no seu bairro" : `Em breve em ${names}`}
        </p>
        <h1 className="mt-2 font-display text-[30px] font-extrabold leading-tight">Estamos reunindo as diaristas da sua região.</h1>
        <p className="mt-2 text-[17px] font-semibold text-brand-soft">
          Deixe seu WhatsApp. Quando {pilots.length > 0 ? "chegarmos ao seu bairro" : "abrirmos"}, você é das primeiras a saber e já pode pedir sua faxina.
        </p>
        {pilots.length > 0 ? (
          <button type="button" onClick={() => setAsking(true)} className="mt-3 min-h-11 text-[16px] font-extrabold underline underline-offset-4">
            Ver os bairros que já atendemos
          </button>
        ) : null}
      </div>
      <div className="flex flex-col gap-4 px-5 pb-8 pt-5">
        <div className="card-lar flex flex-col gap-3 p-4">
          <Field label="Seu nome" error={errors.name}>
            <input className={cn(inputClass, "min-h-12 text-[17px]")} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={80} />
          </Field>
          <Field label="Seu celular (WhatsApp)" error={errors.phone}>
            <input className={cn(inputClass, "min-h-12 text-[17px]")} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" />
          </Field>
          <CityPicker value={city} onChange={setCity} error={errors.city} inputClassName="min-h-12 text-[17px]" />
          <NeighborhoodSelect city={city} value={neighborhood} onChange={setNeighborhood} inputClassName="min-h-12 text-[17px]" />
        </div>
        <Button variant="success" client className="min-h-14 text-[18px]" sending={sending} icon={<Bell className="size-5" aria-hidden="true" />} onClick={() => void submit()}>
          {pilots.length > 0 ? "Me avise quando chegar" : "Me avise quando abrir"}
        </Button>
        <p className="text-center text-[14px] font-bold text-stone">Só usamos seu WhatsApp para avisar quando você já puder pedir. Sem cadastro, sem senha.</p>
        <button
          type="button"
          onClick={() => onOpenCity("")}
          className="flex min-h-12 items-center justify-center gap-1 text-[16px] font-extrabold text-primary underline"
        >
          Sou de outra cidade <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
