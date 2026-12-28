import { findHood, neighborhoodsOf } from "@/lib/places";
import { addressFormProblem, addressFromCep } from "@/lib/address";
import { AddressParts } from "@/components/lar/AddressCard";
import { inStoreApp } from "@/lib/storeApp";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { BlockedList } from "@/components/lar/FlagPerson";
import { TermsGate } from "@/components/lar/TermsGate";
import { CepField, CityPicker, NeighborhoodSelect } from "@/components/lar/PlaceFields";
import { isServedCity } from "@/lib/coverage";
import { InviteProCard } from "@/components/lar/InvitePro";
import { BriefcaseBusiness, CalendarDays, ChevronRight, ClipboardList, KeyRound, Loader2, LogOut, MessageCircle, Pencil, Plus, Star, Trash2, UserRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { FreeWatchCard } from "@/components/lar/FreeDay";
import { Shell } from "@/components/lar/ClientShell";
import { FixedCard } from "@/components/lar/FixedCard";
import { HousePicker } from "@/components/lar/HouseDetails";
import { ProfilePhoto } from "@/components/lar/ProfilePhoto";
import { PinAuth } from "@/components/lar/PinAuth";
import { Badge, Button, Field, inputClass, Sheet } from "@/components/lar/ui";
import {
  claimLocalRequests,
  getClientAccount,
  myReputation,
  myRequests,
  saveClientAccount,
  type ClientAccount,
  type ClientReviewItem,
  type MyRequest,
} from "@/lib/clientAccount";
import { getClientMemory, isDemoMarket } from "@/lib/market";
import { SUPPORT_WHATSAPP } from "@/lib/config";
import { loginFromHash } from "@/lib/loginId";
import { DEFAULT_HOUSE, dayInfo, formatBRLShort, hour, houseSummary, maskPhone, mobileProblem, openExternal, whatsappLink, type HouseDetails } from "@/lib/model";
import { useStore } from "@/lib/store";
import { callApi, supabase } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/minha-conta")({ component: MinhaConta });

function statusOf(item: MyRequest): { text: string; tone: "new" | "waiting" | "confirmed" | "absence" | "verified" } {
  if (item.status === "aberto") return { text: "ESCOLHA A DIARISTA", tone: "new" };
  if (item.status === "cancelado") return { text: "CANCELADO", tone: "absence" };
  if (item.status === "expirado") return { text: "ENCERRADO", tone: "absence" };
  if (item.jobStatus === "paga") return { text: "FEITA", tone: "verified" };
  if (item.jobStatus === "cancelada") return { text: "CANCELADA", tone: "absence" };
  return { text: "CONFIRMADA", tone: "confirmed" };
}

function MinhaConta() {
  useTitle("Minha conta · Lustrei");
  const { mode, status } = useStore();
  const demo = isDemoMarket();
  const memory = getClientMemory();

  if (demo || mode === "demo") return <DemoConta />;
  if (status === "loading") return <Carregando />;
  if (status === "signed-out") return <PinAuth audience="cliente" initialStep={memory && memory.requests.length > 0 && !loginFromHash() ? "criar" : "entrar"} />;
  return <ContaLogada />;
}

function Carregando() {
  return (
    <Shell demo={false}>
      <div className="flex flex-1 items-center justify-center text-primary">
        <Loader2 className="size-10 animate-spin" aria-hidden="true" />
        <span className="sr-only">Carregando</span>
      </div>
    </Shell>
  );
}

/** Na demonstração não há conta: mostra os pedidos guardados neste aparelho. */
function DemoConta() {
  const memory = getClientMemory();
  return (
    <Shell demo>
      <div className="flex flex-col gap-4 px-5 pb-8 pt-6">
        <h1 className="font-display text-[32px] font-extrabold">Minha conta</h1>
        <p className="rounded-2xl bg-card p-4 text-[16px] font-bold text-stone">
          Na demonstração seus pedidos ficam só neste aparelho. No Lustrei de verdade, você cria uma conta com e-mail e PIN e vê tudo em qualquer celular.
        </p>
        {(memory?.requests ?? []).map((item) => (
          <Link key={item.id} to="/pedido/$id" params={{ id: item.id }} className="card-lar flex items-center gap-3 p-4">
            <ClipboardList className="size-6 text-primary" aria-hidden="true" />
            <span className="flex-1 text-[17px] font-extrabold">Pedido de {new Date(item.createdAt).toLocaleDateString("pt-BR")}</span>
            <ChevronRight className="size-5 text-stone" aria-hidden="true" />
          </Link>
        ))}
        <Link to="/pedir" className="text-center font-extrabold text-primary underline">
          Solicitar faxina
        </Link>
      </div>
    </Shell>
  );
}

function ContaLogada() {
  const navigate = useNavigate();
  const { email, signOut } = useStore();
  const [account, setAccount] = useState<ClientAccount | null | undefined>(undefined);
  const [requests, setRequests] = useState<MyRequest[]>([]);
  const [rep, setRep] = useState<{ rating: number | null; reviewCount: number; reviews: ClientReviewItem[] } | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    const found = await getClientAccount();
    setAccount(found);
    if (!found) return;
    const claimed = await claimLocalRequests();
    if (claimed > 0) toast.success(claimed === 1 ? "1 pedido deste celular foi guardado na sua conta." : `${claimed} pedidos deste celular foram guardados na sua conta.`);
    const [list, reputation] = await Promise.all([myRequests(), myReputation()]);
    setRequests(list);
    setRep(reputation);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const exit = async () => {
    await signOut();
    navigate({ to: "/" });
  };

  const remove = async () => {
    const answer = window.prompt("Isso apaga sua conta e a ligação com seus pedidos. Para confirmar, escreva EXCLUIR.");
    if (answer?.trim().toUpperCase() !== "EXCLUIR") return;
    const result = await callApi<{ ok: boolean }>("/api/conta", { method: "DELETE" });
    if (!result.ok) return toast.error(result.error);
    await supabase?.auth.signOut();
    toast.success("Conta excluída.");
    navigate({ to: "/" });
  };

  if (account === undefined) return <Carregando />;
  if (account === null) return <CompletarDados email={email} onSaved={() => void load()} />;

  const upcoming = requests.filter((item) => item.status === "aberto" || (item.status === "aceito" && item.jobStatus !== "paga" && item.jobStatus !== "cancelada"));
  const past = requests.filter((item) => !upcoming.includes(item) && !(item.planId && item.jobStatus === "cancelada"));
  // Datas da diarista fixa aparecem juntas, num cartão só.
  const plans = [...new Map(upcoming.filter((item) => item.planId).map((item) => [item.planId!, item.id])).entries()];
  const single = upcoming.filter((item) => !item.planId || item.status === "aberto");

  return (
    <Shell demo={false}>
      <TermsGate kind="cliente" />
      <div className="flex flex-col gap-5 px-5 pb-8 pt-6">
        <div className="flex items-center gap-4">
          <ProfilePhoto side="cliente" name={account.name} />
          <div className="min-w-0">
            <p className="text-[16px] font-bold text-stone">Olá,</p>
            <h1 className="font-display text-[34px] font-extrabold leading-tight">{account.name.split(" ")[0]}</h1>
          </div>
        </div>

        <Button client className="min-h-14 text-[18px]" icon={<Plus className="size-5" aria-hidden="true" />} onClick={() => navigate({ to: "/pedir" })}>
          Solicitar faxina
        </Button>

        {plans.map(([planId, requestId]) => (
          <FixedCard key={planId} requestId={requestId} />
        ))}
        <RequestList title="Em andamento" items={single} empty="Nenhum pedido em andamento." />
        <RequestList title="Histórico de faxinas" items={past} empty="Suas faxinas feitas aparecem aqui." />

        <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="nota-title">
          <h2 id="nota-title" className="flex items-center gap-2 text-[19px] font-extrabold">
            <Star className="size-5 fill-sol text-sol" aria-hidden="true" /> Sua nota com as diaristas
          </h2>
          {rep && rep.reviewCount > 0 ? (
            <>
              <p className="font-display text-[36px] font-extrabold leading-none">
                ★ {rep.rating?.toFixed(1)} <span className="text-[17px] font-bold text-stone">· {rep.reviewCount} {rep.reviewCount === 1 ? "avaliação" : "avaliações"}</span>
              </p>
              <ul className="flex flex-col gap-2">
                {rep.reviews.slice(0, 5).map((review, index) => (
                  <li key={index} className="rounded-2xl bg-foam p-3 text-[15px]">
                    <span className="font-extrabold text-warning">{"★".repeat(review.rating)}</span>
                    {review.tags.length > 0 ? <span className="ml-2 font-bold text-stone">{review.tags.join(" · ")}</span> : null}
                    {review.quote ? <p className="mt-1 font-bold">“{review.quote}”</p> : null}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-[16px] font-bold text-stone">Depois de cada faxina a diarista avalia como foi. Uma boa nota ajuda você a receber mais respostas.</p>
          )}
          <p className="text-[14px] font-bold text-stone">Só as diaristas do Lustrei veem sua nota, quando você pede uma faxina.</p>
        </section>

        <FreeWatchCard key={account.neighborhood} neighborhood={account.neighborhood} />
        <BlockedList />
        <InviteProCard name={account.name} neighborhood={account.neighborhood} city={account.city} />

        <section className="card-lar flex flex-col px-4 py-1">
          <MenuRow icon={Pencil} label="Meus dados e minha casa" onClick={() => setEditing(true)} />
          {SUPPORT_WHATSAPP ? <MenuRow icon={MessageCircle} label="Falar com o Lustrei" onClick={() => openExternal(whatsappLink(SUPPORT_WHATSAPP, "Oi! Preciso de ajuda com o Lustrei."))} /> : null}
          {inStoreApp ? null : <MenuRow icon={BriefcaseBusiness} label="Faxina para a minha empresa" onClick={() => navigate({ to: "/meu-negocio" })} />}
          <MenuRow icon={KeyRound} label="Trocar meu PIN" onClick={() => navigate({ to: "/novo-pin", search: { para: "cliente" } })} />
          <MenuRow icon={LogOut} label="Sair" onClick={() => void exit()} />
          <MenuRow icon={Trash2} label="Excluir minha conta" onClick={() => void remove()} danger />
        </section>
      </div>
      <Sheet open={editing} title="Meus dados" onClose={() => setEditing(false)}>
        <DadosForm
          initial={account}
          onSaved={() => {
            setEditing(false);
            void load();
          }}
        />
      </Sheet>
    </Shell>
  );
}

function MenuRow({ icon: Icon, label, onClick, danger = false }: { icon: typeof LogOut; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cn("flex min-h-14 items-center gap-3 border-b border-mist/70 text-left text-[17px] font-extrabold last:border-0", danger ? "text-error" : "text-foreground")}>
      <Icon className="size-5 shrink-0" aria-hidden="true" />
      <span className="flex-1">{label}</span>
      <ChevronRight className="size-5 text-stone" aria-hidden="true" />
    </button>
  );
}

function RequestList({ title, items, empty }: { title: string; items: MyRequest[]; empty: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="px-1 text-[18px] font-extrabold text-stone">{title}</h2>
      {items.length === 0 ? (
        <p className="card-lar p-4 text-[16px] font-bold text-stone">{empty}</p>
      ) : (
        items.map((item) => {
          const label = statusOf(item);
          return (
            <Link key={item.id} to="/pedido/$id" params={{ id: item.id }} className="card-lar flex items-center gap-3 p-4 transition active:scale-[0.98]">
              <CalendarDays className="size-7 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-[18px] font-extrabold">
                  {dayInfo(item.date).short}, {hour(item.start)}
                </span>
                <span className="block text-[15px] font-bold text-stone">
                  {item.service}
                  {item.proName ? ` · com ${item.proName}` : ""}
                  {item.value ? ` · ${formatBRLShort(item.value)}` : ""}
                </span>
                <span className="mt-1 flex flex-wrap gap-2">
                  <Badge tone={label.tone}>{label.text}</Badge>
                  {item.jobStatus === "paga" && !item.reviewed ? <span className="self-center text-[14px] font-extrabold text-primary">Avalie a diarista</span> : null}
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-stone" aria-hidden="true" />
            </Link>
          );
        })
      )}
    </section>
  );
}

function CompletarDados({ email, onSaved }: { email: string | null; onSaved: () => void }) {
  return (
    <Shell demo={false}>
      <div className="flex flex-col gap-4 px-5 pb-8 pt-6">
        <div className="flex size-14 items-center justify-center rounded-full bg-brand-pale text-primary">
          <UserRound className="size-7" aria-hidden="true" />
        </div>
        <h1 className="font-display text-[32px] font-extrabold leading-tight">Complete seus dados</h1>
        <p className="text-[17px] font-bold text-stone">
          {email ? `Conta ${email}. ` : ""}Com isso seus próximos pedidos já saem preenchidos e ficam guardados aqui.
        </p>
        <DadosForm initial={null} onSaved={onSaved} />
      </div>
    </Shell>
  );
}

function DadosForm({ initial, onSaved }: { initial: ClientAccount | null; onSaved: () => void }) {
  const memory = getClientMemory();
  const [name, setName] = useState(initial?.name ?? memory?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? memory?.phone ?? "");
  const [city, setCity] = useState(initial?.city ?? memory?.city ?? "");
  const [neighborhood, setNeighborhood] = useState(initial?.neighborhood ?? memory?.neighborhood ?? "");
  const [address, setAddress] = useState(initial?.address ?? memory?.address ?? "");
  const [house, setHouse] = useState<HouseDetails>(initial?.house ?? memory?.house ?? DEFAULT_HOUSE);
  const [showHouse, setShowHouse] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);

  const save = async () => {
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = "Escreva seu nome.";
    if (mobileProblem(phone)) next.phone = mobileProblem(phone);
    if (neighborhood.trim().length < 2) next.neighborhood = "Escreva seu bairro.";
    if (addressFormProblem(address)) next.address = addressFormProblem(address);
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    if (!isServedCity(city) && city !== initial?.city) return void toast.error("Por enquanto, atendemos só a cidade de São Paulo.");
    setSending(true);
    const problem = await saveClientAccount({ name, phone, city, neighborhood, address, house });
    setSending(false);
    if (problem) return toast.error(problem);
    toast.success("Dados salvos.");
    onSaved();
  };

  const small = cn(inputClass, "min-h-12 text-[17px]");
  return (
    <div className="flex flex-col gap-3">
      <Field label="Seu nome" error={errors.name}>
        <input className={small} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={80} />
      </Field>
      <Field label="Seu celular (WhatsApp)" error={errors.phone}>
        <input className={small} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" />
      </Field>
      <CepField
        inputClassName="min-h-12 text-[17px]"
        onFound={(info) => {
          setCity(info.city);
          void neighborhoodsOf(info.city).then((list) => setNeighborhood(findHood(list, info.neighborhood)?.name ?? info.neighborhood));
          setAddress((value) => addressFromCep(value, info.street));
        }}
      />
      <CityPicker value={city} onChange={setCity} inputClassName="min-h-12 text-[17px]" />
      <NeighborhoodSelect city={city} value={neighborhood} onChange={setNeighborhood} error={errors.neighborhood} inputClassName="min-h-12 text-[17px]" />
      <div>
        <AddressParts value={address} onChange={setAddress} error={errors.address} />
        <p className="mt-2 text-[15px] font-bold text-stone">Só quem for fazer a faxina vê o endereço.</p>
      </div>
      {showHouse ? (
        <HousePicker value={house} onChange={setHouse} />
      ) : (
        <button type="button" onClick={() => setShowHouse(true)} className="card-lar flex min-h-14 items-center gap-3 px-4 text-left">
          <span className="flex-1">
            <span className="block text-[16px] font-extrabold">Minha casa</span>
            <span className="block text-[15px] font-bold text-stone">{houseSummary(house)}</span>
          </span>
          <Pencil className="size-5 text-primary" aria-hidden="true" />
        </button>
      )}
      <Button client className="min-h-14 text-[18px]" sending={sending} onClick={() => void save()}>
        Salvar
      </Button>
    </div>
  );
}
