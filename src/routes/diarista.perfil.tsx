import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, ChevronRight, Plus, Tags, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ChipToggle, CityField, NeighborhoodPicker, PixFields, SlugField, WorkDaysPicker } from "@/components/lar/ProfileFields";
import { placeKey } from "@/lib/places";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { maskPhone, validPhone, validPixKey, type Colleague } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/perfil")({ component: Perfil });

function Perfil() {
  useTitle("Meus dados · Lustrei");
  const { data, saveProfile } = useStore();
  const navigate = useNavigate();
  const router = useRouter();
  const profile = data.profile!;
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone);
  const [slug, setSlug] = useState(profile.slug);
  const [slugOk, setSlugOk] = useState(true);
  const [city, setCity] = useState(profile.city);
  const [neighborhoods, setNeighborhoods] = useState(profile.neighborhoods);
  const [extraCities, setExtraCities] = useState(profile.extraCities);
  const lastCity = useRef(city);
  const changeCity = (next: string) => {
    if (next && lastCity.current && placeKey(next) !== placeKey(lastCity.current)) setNeighborhoods([]);
    if (next) lastCity.current = next;
    setCity(next);
  };
  const [pixType, setPixType] = useState(profile.pixKeyType);
  const [pixKey, setPixKey] = useState(profile.pixKey);
  const [pixCity, setPixCity] = useState(profile.pixCity);
  const [workDays, setWorkDays] = useState(profile.workDays);
  const [maxPerDay, setMaxPerDay] = useState(profile.maxPerDay);
  const [colleagues, setColleagues] = useState<Colleague[]>(profile.colleagues);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) return toast.error("Escreva seu nome.");
    if (name.includes("@")) return toast.error("Aqui vai o seu nome, não o e-mail.");
    if (!validPhone(phone)) return toast.error("Confira seu celular com DDD.");
    if (!slugOk) return toast.error("Escolha um endereço de página disponível.");
    if (city.trim().length < 2) return toast.error("Escolha na lista a cidade onde você trabalha.");
    if (neighborhoods.length === 0) return toast.error("Escolha pelo menos um bairro, uma região ou a cidade toda.");
    if (!validPixKey(pixKey, pixType)) return toast.error("Confira a chave Pix.");
    if (workDays.length === 0) return toast.error("Escolha pelo menos um dia de trabalho.");
    setSaving(true);
    const error = await saveProfile({
      name: name.trim(),
      phone,
      slug,
      city: city.trim(),
      neighborhoods,
      extraCities,
      pixKey: pixKey.trim(),
      pixKeyType: pixType,
      pixCity: pixCity.trim() || "São Paulo",
      workDays,
      maxPerDay,
      colleagues: colleagues.filter((item) => item.name.trim()).map((item) => ({ ...item, name: item.name.trim() })),
    });
    setSaving(false);
    if (error) return toast.error(error);
    toast.success("Salvo.");
    navigate({ to: "/diarista/eu" });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5 px-5 pb-8 pt-28" noValidate>
      <button type="button" onClick={() => router.history.back()} className="flex min-h-12 w-fit items-center gap-2 rounded-full bg-card px-4 text-[17px] font-extrabold text-primary shadow-sm">
        <ArrowLeft className="size-5" aria-hidden="true" /> Voltar
      </button>
      <h1 className="font-display text-[32px] font-extrabold">Meus dados, dias e bairros</h1>

      <section className="card-lar flex flex-col gap-4 p-5">
        <h2 className="font-display text-[22px] font-bold">O que a cliente vê</h2>
        <Field label="Seu nome">
          <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
        </Field>
        <Field label="Seu celular (WhatsApp)">
          <input className={inputClass} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" />
        </Field>
        <p className="text-[15px] text-stone">
          Este é o número de contato. O e-mail ou celular de entrada muda em{" "}
          <Link to="/diarista/conta" className="font-extrabold text-primary underline">
            Avisos, PIN e sair
          </Link>
          .
        </p>
        <SlugField value={slug} onChange={setSlug} onValidity={setSlugOk} />
        {slug !== profile.slug ? <p className="text-[15px] font-bold text-warning">Atenção: o endereço antigo da sua página para de funcionar.</p> : null}
        <CityField value={city} onChange={changeCity} />
        <NeighborhoodPicker city={city} value={neighborhoods} onChange={setNeighborhoods} />
        <Link to="/diarista/servicos" className="flex min-h-14 items-center gap-3 rounded-[18px] border-2 border-mist bg-card px-4 text-[17px] font-extrabold text-primary">
          <Tags className="size-5" aria-hidden="true" />
          <span className="flex-1">Serviços e preços</span>
          <ChevronRight className="size-5" aria-hidden="true" />
        </Link>
      </section>

      <section className="card-lar flex flex-col gap-4 p-5">
        <h2 className="font-display text-[22px] font-bold">Quando você trabalha</h2>
        <p className="text-[16px] text-stone">Você só recebe pedidos para os dias marcados aqui, enquanto tiver lugar na agenda.</p>
        <WorkDaysPicker value={workDays} onChange={setWorkDays} />
        <fieldset>
          <legend className="mb-2 text-[17px] font-bold">Quantas faxinas por dia, no máximo?</legend>
          <div className="flex gap-2">
            {[1, 2, 3].map((value) => (
              <ChipToggle key={value} selected={maxPerDay === value} onClick={() => setMaxPerDay(value)}>
                {value}
              </ChipToggle>
            ))}
          </div>
        </fieldset>
      </section>

      <section id="pix" className="card-lar flex scroll-mt-28 flex-col gap-4 p-5">
        <h2 className="font-display text-[22px] font-bold">Pix</h2>
        <PixFields type={pixType} value={pixKey} city={pixCity} onType={setPixType} onValue={setPixKey} onCity={setPixCity} />
      </section>

      <section id="colegas" className="card-lar flex scroll-mt-28 flex-col gap-4 p-5">
        <h2 className="font-display text-[22px] font-bold">Colegas para indicar</h2>
        <p className="text-[16px] text-stone">Para colegas que não usam o Lustrei. Quando você não puder ir, o nome e o celular de uma delas vão na mensagem para a cliente. Quem usa o Lustrei fica em Eu → Amigas da faxina.</p>
        {colleagues.map((colleague, index) => (
          <div key={index} className="flex flex-col gap-2 rounded-2xl border-2 border-mist p-3">
            <div className="flex gap-2">
              <input
                className={inputClass}
                value={colleague.name}
                onChange={(event) => setColleagues(colleagues.map((item, i) => (i === index ? { ...item, name: event.target.value } : item)))}
                placeholder="Nome"
                aria-label="Nome da colega"
                maxLength={60}
              />
              <button type="button" onClick={() => setColleagues(colleagues.filter((_, i) => i !== index))} className="flex min-h-14 min-w-14 items-center justify-center rounded-2xl text-error" aria-label="Tirar colega">
                <Trash2 className="size-5" aria-hidden="true" />
              </button>
            </div>
            <input
              className={inputClass}
              value={colleague.phone}
              onChange={(event) => setColleagues(colleagues.map((item, i) => (i === index ? { ...item, phone: maskPhone(event.target.value) } : item)))}
              placeholder="Celular"
              aria-label="Celular da colega"
              inputMode="tel"
            />
            <input
              className={inputClass}
              value={colleague.note ?? ""}
              onChange={(event) => setColleagues(colleagues.map((item, i) => (i === index ? { ...item, note: event.target.value } : item)))}
              placeholder="Ex.: atende Vila Nova, tem carro"
              aria-label="Observação sobre a colega"
              maxLength={80}
            />
          </div>
        ))}
        {colleagues.length < 5 ? (
          <button
            type="button"
            onClick={() => setColleagues([...colleagues, { name: "", phone: "" }])}
            className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-mist text-[16px] font-extrabold text-primary"
          >
            <Plus className="size-5" aria-hidden="true" /> Adicionar colega
          </button>
        ) : null}
      </section>

      <Button type="submit" variant="success" sending={saving}>
        Salvar
      </Button>
    </form>
  );
}
