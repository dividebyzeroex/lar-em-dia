import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { demoBackend, EMPTY_DATA, liveBackend, type AppData, type Backend } from "./backend";
import { createSeed, DEMO_STORAGE_KEY, writeDemo } from "./demo";
import { newId, planInfo, todayKey, type BookingRequest, type Client, type Job, type PlanInfo, type Profile } from "./model";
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
  acceptRequest: (id: string) => Promise<Job | null>;
  rejectRequest: (id: string) => Promise<void>;
  confirmJob: (id: string) => Promise<void>;
  markArrived: (id: string) => Promise<void>;
  markPaid: (id: string) => Promise<void>;
  notifyAbsence: (id: string, colleague: string | null) => Promise<void>;
  cancelJob: (id: string) => Promise<void>;
  createJob: (input: NewJob) => Promise<Job | null>;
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
  const dataRef = useRef(data);
  dataRef.current = data;

  const refresh = useCallback(async () => {
    try {
      const next = await backend.load();
      setData(next);
      setStatus("ready");
    } catch (error) {
      console.error("[lustrei]", error);
      setStatus((current) => (current === "ready" ? current : "error"));
    }
  }, [backend]);

  // Troca de modo quando a pessoa entra ou sai da demonstração em outra tela.
  useEffect(() => {
    const sync = () => setMode(isDemoMode() ? "demo" : "live");
    window.addEventListener("lustrei-mode", sync);
    window.addEventListener("storage", sync);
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
        if (event.key === DEMO_STORAGE_KEY) void refresh();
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
        setStatus("signed-out");
        return;
      }
      setEmail(session.user.email ?? null);
      setUserId(session.user.id);
      void refresh();
    };
    db.auth.getSession().then(({ data: result }) => apply(result.session));
    const { data: listener } = db.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") apply(session);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [mode, refresh]);

  // Pedidos novos chegam pelo link: confere de tempos em tempos e quando o app volta à tela.
  useEffect(() => {
    if (status !== "ready" || mode !== "live") return;
    const timer = window.setInterval(() => void refresh(), 20_000);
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
      const ok = await backend.saveJob(next);
      if (!ok) void refresh();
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
      const ok = await backend.saveJob(job);
      if (!ok) {
        void refresh();
        return null;
      }
      return job;
    },
    [backend, refresh],
  );

  const setRequestStatus = useCallback(
    async (request: BookingRequest, status: BookingRequest["status"]) => {
      const next = { ...request, status };
      setData((previous) => ({ ...previous, requests: previous.requests.map((item) => (item.id === request.id ? next : item)) }));
      await backend.saveRequest(next);
    },
    [backend],
  );

  const acceptRequest = useCallback(
    async (id: string) => {
      const request = dataRef.current.requests.find((item) => item.id === id);
      if (!request) return null;
      const already = dataRef.current.jobs.find((job) => job.requestId === id);
      if (already) return already;
      const known = dataRef.current.clients.find((client) => (request.phone && samePhone(client.phone, request.phone)) || client.name.toLowerCase() === request.name.toLowerCase());
      const client =
        known ??
        (await saveClient({
          name: request.name,
          phone: request.phone,
          address: request.address,
          neighborhood: request.neighborhood,
          notes: request.notes,
        }));
      const job = await createJob(
        {
          clientId: client?.id ?? null,
          clientName: request.name,
          clientPhone: request.phone,
          date: request.date,
          start: request.start,
          end: request.end,
          address: request.address || client?.address || "",
          neighborhood: request.neighborhood,
          value: request.value,
          size: request.size,
          rooms: request.rooms,
          frequency: request.frequency,
          notes: request.notes,
          service: request.service,
        },
        id,
      );
      if (job) await setRequestStatus(request, "aceito");
      return job;
    },
    [createJob, saveClient, setRequestStatus],
  );

  const rejectRequest = useCallback(
    async (id: string) => {
      const request = dataRef.current.requests.find((item) => item.id === id);
      if (request) await setRequestStatus(request, "recusado");
    },
    [setRequestStatus],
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
    await supabase?.auth.signOut();
  }, [mode]);

  const resetDemo = useCallback(() => {
    const seed = createSeed();
    writeDemo(seed);
    setData(seed);
  }, []);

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
      acceptRequest,
      rejectRequest,
      confirmJob: (id) => updateJob(id, { status: "confirmada" }),
      markArrived: (id) => updateJob(id, { arrivedAt: new Date().toISOString() }),
      markPaid: (id) => updateJob(id, { status: "paga", paidAt: new Date().toISOString() }),
      notifyAbsence: (id, colleague) => updateJob(id, { status: "falta", colleague }),
      cancelJob: (id) => updateJob(id, { status: "cancelada" }),
      createJob: (input) => createJob(input),
      saveClient,
      toggleBlockedDay,
      signOut,
      resetDemo,
    }),
    [mode, status, email, userId, data, refresh, saveProfile, acceptRequest, rejectRequest, updateJob, createJob, saveClient, toggleBlockedDay, signOut, resetDemo],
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
