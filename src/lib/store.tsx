import { toast } from "sonner";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { demoBackend, EMPTY_DATA, liveBackend, type AppData, type Backend } from "./backend";
import { createSeed, writeDemo } from "./demo";
import { fetchFeed, placeBid as placeBidIn, resetDemoMarket, withdrawBid as withdrawBidIn } from "./market";
import { newId, planInfo, todayKey, type Client, type FeedItem, type Job, type PlanInfo, type Profile } from "./model";
import { isDemoMode, setDemoChosen, supabase } from "./supabase";

export type StoreStatus = "loading" | "signed-out" | "ready" | "error";

export interface NewJob {
  clientId: string | null;
  clientName: string;
  clientPhone: string;
  date: string;
  start: string;
  end: string;
  address: string;
  neighborhood: string;
  value: number;
  size: string;
  rooms: number;
  frequency: string;
  notes: string;
  service?: string | null;
}

interface StoreValue {
  mode: "demo" | "live";
  status: StoreStatus;
  email: string | null;
  userId: string | null;
  data: AppData;
  plan: PlanInfo;
  refresh: () => Promise<void>;
  saveProfile: (patch: Partial<Profile>) => Promise<string | null>;
  /** Pedidos do leilão para dar lance e os lances que ela já deu. */
  feed: FeedItem[];
  placeBid: (requestId: string, price: number, message: string) => Promise<string | null>;
  withdrawBid: (requestId: string) => Promise<void>;
  confirmJob: (id: string) => Promise<void>;
  markArrived: (id: string) => Promise<void>;
  markPaid: (id: string) => Promise<void>;
  notifyAbsence: (id: string, colleague: string | null) => Promise<void>;
  cancelJob: (id: string) => Promise<void>;
  createJob: (input: NewJob) => Promise<Job | null>;
  /** Cliente fixa: devolve quantas faxinas entraram na agenda. */
  createRepeat: (input: NewJob, every: number) => Promise<number | null>;
  stopRepeat: (repeatId: string) => Promise<boolean>;
  saveClient: (client: Partial<Client> & { name: string }) => Promise<Client | null>;
  toggleBlockedDay: (date: string) => Promise<void>;
  signOut: () => Promise<void>;
  resetDemo: () => void;
}

const StoreContext = createContext<StoreValue | null>(null);

const samePhone = (a: string, b: string) => a.replace(/\D/g, "").slice(-9) === b.replace(/\D/g, "").slice(-9) && a.replace(/\D/g, "").length >= 9;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<"demo" | "live">(() => (isDemoMode() ? "demo" : "live"));
  const backend: Backend = mode === "demo" ? demoBackend : liveBackend;
  const [status, setStatus] = useState<StoreStatus>("loading");
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const [email, setEmail] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const dataRef = useRef(data);
  dataRef.current = data;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const refresh = useCallback(async () => {
    try {
      const [next, nextFeed] = await Promise.all([
        backend.load(),
        fetchFeed(mode === "demo").catch((error: unknown) => {
          console.error("[lustrei]", error);
          return null;
        }),
      ]);
      setData(next);
      if (nextFeed) setFeed(nextFeed);
      setStatus("ready");
    } catch (error) {
      console.error("[lustrei]", error);
      setStatus((current) => (current === "ready" ? current : "error"));
    }
  }, [backend, mode]);

  // Troca de modo quando a pessoa entra ou sai da demonstração em outra tela.
  useEffect(() => {
    const sync = () => {
      const next = isDemoMode() ? "demo" : "live";
      // Ao trocar de modo, mostra "carregando" na hora: senão as telas veem o estado do modo
      // anterior (ex.: "sem login") e ficam mandando de uma página para outra sem parar.
      if (next !== modeRef.current) setStatus("loading");
      setMode(next);
    };
    window.addEventListener("lustrei-mode", sync);
    window.addEventListener("storage", sync);
    // Uma tela filha pode ter trocado o modo antes deste efeito existir (os efeitos dos filhos rodam primeiro).
    sync();
    return () => {
      window.removeEventListener("lustrei-mode", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    if (mode === "demo") {
      setEmail(null);
      setUserId("demo");
      void refresh();
      const onStorage = (event: StorageEvent) => {
        if (event.key?.startsWith("lustrei-demo")) void refresh();
      };
      window.addEventListener("storage", onStorage);
      return () => window.removeEventListener("storage", onStorage);
    }
    const db = supabase!;
    let active = true;
    setStatus("loading");
    const apply = (session: { user: { id: string; email?: string } } | null) => {
      if (!active) return;
      if (!session) {
        setEmail(null);
        setUserId(null);
        setData(EMPTY_DATA);
        setFeed([]);
        setStatus("signed-out");
        return;
      }
      // Quem acabou de entrar (ou criar a conta) ainda não tem os dados carregados:
      // sem isso a tela da diarista via "signed-out" e voltava para /entrar.
      setStatus((current) => (current === "signed-out" ? "loading" : current));
      setEmail(session.user.email ?? null);
      setUserId(session.user.id);
      void refresh();
    };
    db.auth.getSession().then(({ data: result }) => apply(result.session));
    const { data: listener } = db.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") apply(session);
      // O login pode ter mudado: a sessão renovada traz o novo.
      else if (event === "TOKEN_REFRESHED" && session?.user.email) setEmail(session.user.email);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [mode, refresh]);

  // Pedidos novos chegam pelo leilão: confere de tempos em tempos e quando o app volta à tela.
  useEffect(() => {
    if (status !== "ready") return;
    // Na demonstração as clientes de exemplo respondem em segundos.
    const timer = window.setInterval(() => void refresh(), mode === "demo" ? 5_000 : 20_000);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [status, mode, refresh]);

  const updateJob = useCallback(
    async (id: string, patch: Partial<Job>) => {
      const job = dataRef.current.jobs.find((item) => item.id === id);
      if (!job) return;
      const next = { ...job, ...patch };
      setData((previous) => ({ ...previous, jobs: previous.jobs.map((item) => (item.id === id ? next : item)) }));
      const error = await backend.saveJob(next);
      if (error) {
        toast.error(error);
        void refresh();
      }
    },
    [backend, refresh],
  );

  const saveClient = useCallback(
    async (input: Partial<Client> & { name: string }) => {
      const existing = input.id ? dataRef.current.clients.find((item) => item.id === input.id) : undefined;
      const client: Client = {
        id: existing?.id ?? input.id ?? newId(),
        name: input.name.trim(),
        phone: input.phone ?? existing?.phone ?? "",
        address: input.address ?? existing?.address ?? "",
        neighborhood: input.neighborhood ?? existing?.neighborhood ?? "",
        notes: input.notes ?? existing?.notes ?? "",
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };
      setData((previous) => ({
        ...previous,
        clients: existing ? previous.clients.map((item) => (item.id === client.id ? client : item)) : [...previous.clients, client],
      }));
      const ok = await backend.saveClient(client);
      if (!ok) {
        void refresh();
        return null;
      }
      return client;
    },
    [backend, refresh],
  );

  const createJob = useCallback(
    async (input: NewJob, requestId: string | null = null) => {
      // Faxina futura espera a diarista confirmar na véspera.
      const job: Job = { ...input, service: input.service ?? null, id: newId(), requestId, status: input.date > todayKey() ? "esperando" : "confirmada", arrivedAt: null, paidAt: null, colleague: null };
      setData((previous) => ({ ...previous, jobs: [...previous.jobs, job] }));
      const error = await backend.saveJob(job);
      if (error) {
        toast.error(error);
        void refresh();
        return null;
      }
      return job;
    },
    [backend, refresh],
  );

  const createRepeat = useCallback(
    async (input: NewJob, every: number) => {
      const result = await backend.createRepeat({ ...input, service: input.service ?? null, id: newId(), requestId: null, status: "esperando", arrivedAt: null, paidAt: null, colleague: null }, every);
      await refresh();
      if (typeof result === "number") return result;
      toast.error(result);
      return null;
    },
    [backend, refresh],
  );

  const stopRepeat = useCallback(
    async (repeatId: string) => {
      const error = await backend.stopRepeat(repeatId);
      await refresh();
      if (error) toast.error(error);
      return !error;
    },
    [backend, refresh],
  );

  const placeBid = useCallback(
    async (requestId: string, price: number, message: string) => {
      const result = await placeBidIn(mode === "demo", requestId, price, message);
      void refresh();
      return result.ok ? null : result.error;
    },
    [mode, refresh],
  );

  const withdrawBid = useCallback(
    async (requestId: string) => {
      const result = await withdrawBidIn(mode === "demo", requestId);
      if (!result.ok) toast.error(result.error);
      void refresh();
    },
    [mode, refresh],
  );

  const saveProfile = useCallback(
    async (patch: Partial<Profile>) => {
      const current = dataRef.current.profile;
      const base: Profile =
        current ??
        ({
          ...createSeed().profile!,
          id: userId ?? "demo",
          name: "",
          phone: "",
          slug: "",
          neighborhoods: [],
          extraCities: [],
          pixKey: "",
          colleagues: [],
          planStatus: "trial",
          paidUntil: null,
          createdAt: new Date().toISOString(),
        } satisfies Profile);
      const next = { ...base, ...patch };
      if (patch.services) {
        // A diária mostrada no app acompanha o preço da faxina padrão.
        const padrao = patch.services.find((service) => service.id === "padrao" && service.enabled) ?? patch.services.find((service) => service.enabled);
        if (padrao && !patch.dailyRate) next.dailyRate = padrao.price;
      }
      const error = await backend.saveProfile(next);
      if (!error) {
        if (mode === "live" && !current) await refresh();
        else setData((previous) => ({ ...previous, profile: next }));
      }
      return error;
    },
    [backend, mode, refresh, userId],
  );

  const toggleBlockedDay = useCallback(
    async (date: string) => {
      const blocked = !dataRef.current.blockedDays.includes(date);
      setData((previous) => ({
        ...previous,
        blockedDays: blocked ? [...previous.blockedDays, date] : previous.blockedDays.filter((item) => item !== date),
      }));
      const ok = await backend.setBlocked(date, blocked);
      if (!ok) void refresh();
    },
    [backend, refresh],
  );

  const signOut = useCallback(async () => {
    if (mode === "demo") {
      setDemoChosen(false);
      window.dispatchEvent(new Event("lustrei-mode"));
      return;
    }
    if (!supabase) return;
    // Sem internet o servidor não responde e a sessão ficaria no celular: apaga ao menos aqui.
    const { error } = await supabase.auth.signOut().catch((reason: unknown) => ({ error: reason }));
    if (error) await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  }, [mode]);

  const resetDemo = useCallback(() => {
    const seed = createSeed();
    writeDemo(seed);
    resetDemoMarket();
    setData(seed);
    void refresh();
  }, [refresh]);

  const value = useMemo<StoreValue>(
    () => ({
      mode,
      status,
      email,
      userId,
      data,
      plan: planInfo(data.profile),
      refresh,
      saveProfile,
      feed,
      placeBid,
      withdrawBid,
      confirmJob: (id) => updateJob(id, { status: "confirmada" }),
      markArrived: (id) => updateJob(id, { arrivedAt: new Date().toISOString() }),
      markPaid: (id) => updateJob(id, { status: "paga", paidAt: new Date().toISOString() }),
      notifyAbsence: (id, colleague) => updateJob(id, { status: "falta", colleague }),
      cancelJob: (id) => updateJob(id, { status: "cancelada" }),
      createJob: (input) => createJob(input),
      createRepeat,
      stopRepeat,
      saveClient,
      toggleBlockedDay,
      signOut,
      resetDemo,
    }),
    [mode, status, email, userId, data, feed, refresh, saveProfile, placeBid, withdrawBid, updateJob, createJob, createRepeat, stopRepeat, saveClient, toggleBlockedDay, signOut, resetDemo],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const context = useContext(StoreContext);
  if (!context) throw new Error("useStore must be used inside StoreProvider");
  return context;
}

export function enterDemo(): void {
  setDemoChosen(true);
  window.dispatchEvent(new Event("lustrei-mode"));
}

export function leaveDemo(): void {
  setDemoChosen(false);
  window.dispatchEvent(new Event("lustrei-mode"));
}
