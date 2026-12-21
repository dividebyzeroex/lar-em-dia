import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  createSeedState,
  DEMO_STORAGE_KEY,
  type BookingRequest,
  type ClientFlow,
  type DemoState,
  type Job,
  type Profile,
  type Review,
  type Service,
} from "./demo";

interface DemoContextValue {
  state: DemoState;
  hydrated: boolean;
  updateProfile: (profile: Partial<Profile>) => void;
  addRequest: (request: BookingRequest) => void;
  mergeRemoteRequests: (requests: BookingRequest[]) => void;
  acceptRequest: (id: string) => void;
  rejectRequest: (id: string) => void;
  markArrived: (id: string) => void;
  markPaid: (id: string) => void;
  confirmJob: (id: string) => void;
  notifyAbsence: (id: string, colleague: string) => void;
  updateClient: (patch: Partial<ClientFlow>) => void;
  resetClient: () => void;
  setPlanPaid: (paid: boolean) => void;
  toggleBlockedDay: (dayKey: string) => void;
  updateService: (id: string, patch: Partial<Service>) => void;
  addService: (service: Service) => void;
  removeService: (id: string) => void;
  addReview: (review: Review) => void;
  resetDemo: () => void;
}

const DemoContext = createContext<DemoContextValue | null>(null);

function mergeStoredState(stored: Partial<DemoState>): DemoState {
  const seed = createSeedState();
  const storedProfile = stored.profile;
  const services =
    storedProfile && Array.isArray(storedProfile.services) && storedProfile.services.length > 0
      ? storedProfile.services
      : seed.profile.services.map((service) =>
          service.id === "padrao" && storedProfile?.dailyRate ? { ...service, price: storedProfile.dailyRate } : service,
        );
  return {
    ...seed,
    ...stored,
    profile: { ...seed.profile, ...storedProfile, services },
    client: { ...seed.client, ...stored.client },
    jobs: Array.isArray(stored.jobs) ? stored.jobs : seed.jobs,
    requests: Array.isArray(stored.requests) ? stored.requests : seed.requests,
    blockedDays: Array.isArray(stored.blockedDays) ? stored.blockedDays : seed.blockedDays,
    newReviews: Array.isArray(stored.newReviews) ? stored.newReviews : seed.newReviews,
  };
}

function readStored(): DemoState {
  if (typeof window === "undefined") return createSeedState();
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    return raw ? mergeStoredState(JSON.parse(raw) as Partial<DemoState>) : createSeedState();
  } catch {
    window.localStorage.removeItem(DEMO_STORAGE_KEY);
    return createSeedState();
  }
}

function jobFromRequest(request: BookingRequest): Job {
  return {
    id: `job-${request.id}`,
    requestId: request.id,
    clientName: request.name,
    dayKey: request.dayKey,
    dayLabel: request.dayLabel,
    time: request.time,
    endTime: request.endTime,
    address: `${request.neighborhood} · endereço combinado`,
    neighborhood: request.neighborhood,
    value: request.value,
    status: "confirmada",
    size: request.size,
    rooms: request.rooms,
    frequency: request.frequency,
    arrived: false,
    paid: false,
    ...(request.service ? { service: request.service } : {}),
  };
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(readStored);
  const hydrated = true;

  useEffect(() => {
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== DEMO_STORAGE_KEY || !event.newValue) return;
      try {
        setState(mergeStoredState(JSON.parse(event.newValue) as Partial<DemoState>));
      } catch {
        // Mantém a demonstração atual se outra aba gravar algo estranho.
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const updateProfile = useCallback((profile: Partial<Profile>) => {
    setState((previous) => ({ ...previous, profile: { ...previous.profile, ...profile } }));
  }, []);

  const addRequest = useCallback((request: BookingRequest) => {
    setState((previous) =>
      previous.requests.some((item) => item.id === request.id)
        ? previous
        : { ...previous, requests: [request, ...previous.requests] },
    );
  }, []);

  const mergeRemoteRequests = useCallback((remote: BookingRequest[]) => {
    setState((previous) => {
      const known = new Set(previous.requests.map((item) => item.id));
      const fresh = remote.filter((item) => !known.has(item.id));
      if (fresh.length === 0) return previous;
      return { ...previous, requests: [...fresh, ...previous.requests] };
    });
  }, []);

  const acceptRequest = useCallback((id: string) => {
    setState((previous) => {
      const request = previous.requests.find((item) => item.id === id);
      if (!request) return previous;
      const job = jobFromRequest(request);
      const jobs = previous.jobs.some((item) => item.id === job.id) ? previous.jobs : [...previous.jobs, job];
      return {
        ...previous,
        jobs,
        requests: previous.requests.map((item) => (item.id === id ? { ...item, status: "aceito" } : item)),
      };
    });
  }, []);

  const rejectRequest = useCallback((id: string) => {
    setState((previous) => ({
      ...previous,
      requests: previous.requests.map((item) => (item.id === id ? { ...item, status: "recusado" } : item)),
    }));
  }, []);

  const markArrived = useCallback((id: string) => {
    setState((previous) => ({
      ...previous,
      jobs: previous.jobs.map((job) => (job.id === id ? { ...job, arrived: true } : job)),
    }));
  }, []);

  const markPaid = useCallback((id: string) => {
    setState((previous) => ({
      ...previous,
      jobs: previous.jobs.map((job) => (job.id === id ? { ...job, paid: true, status: "paga" } : job)),
    }));
  }, []);

  const confirmJob = useCallback((id: string) => {
    setState((previous) => ({
      ...previous,
      jobs: previous.jobs.map((job) => (job.id === id ? { ...job, status: "confirmada" } : job)),
    }));
  }, []);

  const notifyAbsence = useCallback((id: string, colleague: string) => {
    setState((previous) => ({
      ...previous,
      jobs: previous.jobs.map((job) => (job.id === id ? { ...job, status: "falta", colleague } : job)),
    }));
  }, []);

  const updateClient = useCallback((patch: Partial<ClientFlow>) => {
    setState((previous) => ({ ...previous, client: { ...previous.client, ...patch } }));
  }, []);

  const resetClient = useCallback(() => {
    setState((previous) => ({ ...previous, client: { ...createSeedState().client, showTouchGuide: previous.client.showTouchGuide } }));
  }, []);

  const setPlanPaid = useCallback((paid: boolean) => {
    setState((previous) => ({ ...previous, planPaid: paid }));
  }, []);

  const toggleBlockedDay = useCallback((dayKey: string) => {
    setState((previous) => ({
      ...previous,
      blockedDays: previous.blockedDays.includes(dayKey)
        ? previous.blockedDays.filter((key) => key !== dayKey)
        : [...previous.blockedDays, dayKey],
    }));
  }, []);

  const setServices = (previous: DemoState, services: Service[]): DemoState => {
    const padrao = services.find((service) => service.id === "padrao");
    return { ...previous, profile: { ...previous.profile, services, dailyRate: padrao?.price ?? previous.profile.dailyRate } };
  };

  const updateService = useCallback((id: string, patch: Partial<Service>) => {
    setState((previous) => setServices(previous, previous.profile.services.map((service) => (service.id === id ? { ...service, ...patch } : service))));
  }, []);

  const addService = useCallback((service: Service) => {
    setState((previous) => setServices(previous, [...previous.profile.services, service]));
  }, []);

  const removeService = useCallback((id: string) => {
    setState((previous) => setServices(previous, previous.profile.services.filter((service) => service.id !== id)));
  }, []);

  const addReview = useCallback((review: Review) => {
    setState((previous) => ({ ...previous, newReviews: [review, ...previous.newReviews].slice(0, 5) }));
  }, []);

  const resetDemo = useCallback(() => {
    setState(createSeedState());
  }, []);

  const value = useMemo<DemoContextValue>(
    () => ({
      state,
      hydrated,
      updateProfile,
      addRequest,
      mergeRemoteRequests,
      acceptRequest,
      rejectRequest,
      markArrived,
      markPaid,
      confirmJob,
      notifyAbsence,
      updateClient,
      resetClient,
      setPlanPaid,
      toggleBlockedDay,
      updateService,
      addService,
      removeService,
      addReview,
      resetDemo,
    }),
    [state, hydrated, updateProfile, addRequest, mergeRemoteRequests, acceptRequest, rejectRequest, markArrived, markPaid, confirmJob, notifyAbsence, updateClient, resetClient, setPlanPaid, toggleBlockedDay, updateService, addService, removeService, addReview, resetDemo],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoContextValue {
  const context = useContext(DemoContext);
  if (!context) throw new Error("useDemo must be used inside DemoProvider");
  return context;
}
