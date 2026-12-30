// Avisos no celular (Web Push).
// GET  → chave pública para o navegador se inscrever.
// POST → { action: "subscribe" | "unsubscribe" | "notify" | "admin_*", ... }
// O app só avisa "aconteceu tal coisa"; o servidor confere no banco se aconteceu mesmo,
// escolhe quem recebe e o texto, e manda cada aviso uma vez só.
import webpush from "web-push";
import { env, fail, getUser, json, supabaseRest, validHook } from "./_lib.js";

interface Keys {
  publicKey: string;
  privateKey: string;
}

interface Sub {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface Payload {
  title: string;
  body: string;
  url: string;
  tag: string;
  /** Painel: quantas pendências mostrar no ícone do app. */
  badge?: number;
}

const SUB_COLUMNS = "id,endpoint,p256dh,auth";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let cachedKeys: Keys | null = null;

async function vapidKeys(): Promise<Keys> {
  if (cachedKeys) return cachedKeys;
  const read = async () => (await supabaseRest<{ value: Keys }[]>("app_secrets?name=eq.vapid&select=value"))[0]?.value ?? null;
  let keys = await read();
  if (!keys) {
    const fresh = webpush.generateVAPIDKeys();
    await supabaseRest("app_secrets?on_conflict=name", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({ name: "vapid", value: fresh }),
    });
    keys = await read();
  }
  if (!keys) throw new Error("vapid indisponível");
  cachedKeys = keys;
  return keys;
}

function siteSubject(): string {
  return (env.siteUrl || "https://lustrei.com.br").replace(/\/$/, "");
}

/** Marca que o aviso saiu. Devolve false se ele já tinha saído antes. */
export async function firstTime(kind: string, ref: string): Promise<boolean> {
  const rows = await supabaseRest<unknown[]>("push_log?on_conflict=kind,ref", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify({ kind, ref }),
  });
  return Array.isArray(rows) && rows.length > 0;
}

export async function send(subs: Sub[], payload: Payload): Promise<number> {
  if (subs.length === 0) return 0;
  const keys = await vapidKeys();
  webpush.setVapidDetails(siteSubject(), keys.publicKey, keys.privateKey);
  const body = JSON.stringify(payload);
  let sent = 0;
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body, {
          TTL: 6 * 3600,
          urgency: "high",
        });
        sent += 1;
        await supabaseRest(`push_subscriptions?id=eq.${sub.id}`, {
          method: "PATCH",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ last_used_at: new Date().toISOString() }),
        });
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        // Celular desinstalou ou tirou a permissão: esquece a inscrição.
        if (status === 404 || status === 410) {
          await supabaseRest(`push_subscriptions?id=eq.${sub.id}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
        } else {
          console.warn("[push] envio", status, (error as Error).message);
        }
      }
    }),
  );
  return sent;
}

export async function subsOfProfiles(ids: string[]): Promise<Sub[]> {
  const clean = ids.filter((id) => uuid.test(id));
  if (clean.length === 0) return [];
  return supabaseRest<Sub[]>(`push_subscriptions?profile_id=in.(${clean.join(",")})&select=${SUB_COLUMNS}`);
}

export async function subsWatching(requestId: string): Promise<Sub[]> {
  const rows = await supabaseRest<{ push_subscriptions: Sub | null }[]>(
    `push_watch?request_id=eq.${requestId}&select=push_subscriptions(${SUB_COLUMNS})`,
  );
  return rows.map((row) => row.push_subscriptions).filter((sub): sub is Sub => Boolean(sub));
}

/** Celulares da cliente que acompanham uma busca da Faxina express. */
async function subsOfSearch(searchId: string): Promise<Sub[]> {
  const rows = await supabaseRest<{ push_subscriptions: Sub | null }[]>(`express_watch?search_id=eq.${searchId}&select=push_subscriptions(${SUB_COLUMNS})`);
  return rows.map((row) => row.push_subscriptions).filter((sub): sub is Sub => Boolean(sub));
}

async function searchWithToken(id: unknown, token: unknown): Promise<string | null> {
  if (typeof id !== "string" || typeof token !== "string" || !uuid.test(id) || !uuid.test(token)) return null;
  const rows = await supabaseRest<{ id: string }[]>(`express_searches?id=eq.${id}&token=eq.${token}&select=id`);
  return rows[0]?.id ?? null;
}

interface QueuedPush {
  id: number;
  profile_id: string | null;
  request_id: string | null;
  search_id?: string | null;
  admin_id?: string | null;
  topic?: string | null;
  title: string;
  body: string;
  url: string;
  tag: string;
}

interface RequestRow {
  id: string;
  client_token: string;
  status: string;
  neighborhood: string;
  city: string;
  date: string;
  created_at: string;
  name: string;
  direct_to: string | null;
  direct_opened_at: string | null;
  partner_id?: string | null;
  same_day?: boolean;
}

async function requestWithToken(id: unknown, token: unknown): Promise<RequestRow | null> {
  if (typeof id !== "string" || typeof token !== "string" || !uuid.test(id) || !uuid.test(token)) return null;
  const rows = await supabaseRest<RequestRow[]>(
    `booking_requests?id=eq.${id}&client_token=eq.${token}&select=id,client_token,status,neighborhood,city,date,created_at,name,direct_to,direct_opened_at,partner_id,same_day`,
  );
  return rows[0] ?? null;
}

async function waveTargets(id: string, wave: 0 | 1 | 2 | 3 | 4): Promise<string[]> {
  const rows = await supabaseRest<string[]>("rpc/push_targets_for_request", { method: "POST", body: JSON.stringify({ p_request: id, p_wave: wave }) });
  return rows ?? [];
}

async function groupOnly(id: string): Promise<boolean> {
  const value = await supabaseRest<boolean>("rpc/request_group_only_by_id", { method: "POST", body: JSON.stringify({ p_request: id }) });
  return value === true;
}

async function pushed(kind: string, ref: string): Promise<boolean> {
  const rows = await supabaseRest<{ kind: string }[]>(`push_log?kind=eq.${kind}&ref=eq.${encodeURIComponent(ref)}&select=kind&limit=1`);
  return rows.length > 0;
}

function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const value = new Date(Date.UTC(y!, m! - 1, d!, 12));
  return new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "numeric", timeZone: "UTC" }).format(value);
}

function minutesSince(iso: string): number {
  return (Date.now() - new Date(iso).getTime()) / 60000;
}

/** O aparelho, como o navegador manda. */
function readDevice(value: unknown): { endpoint: string; p256dh: string; auth: string } | null {
  const sub = value as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined;
  const endpoint = sub?.endpoint;
  const p256dh = sub?.keys?.p256dh;
  const auth = sub?.keys?.auth;
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://") || endpoint.length > 1000) return null;
  if (typeof p256dh !== "string" || typeof auth !== "string" || p256dh.length > 200 || auth.length > 100) return null;
  return { endpoint, p256dh, auth };
}

// ---------- Painel ----------

/** Assuntos que a equipe liga e desliga (os mesmos de src/lib/adminPush.ts). "seguranca" chega sempre. */
const ADMIN_TOPICS = ["clientes", "pendencias", "diaristas", "parceiros", "resumo", "visita_parada", "express_sozinha", "express_aceite", "reserva"];
const topicsOf = (value: unknown): string[] | null => (Array.isArray(value) ? ADMIN_TOPICS.filter((topic) => value.includes(topic)) : null);

async function subsOfAdmin(id: string, topic: string): Promise<Sub[]> {
  if (!uuid.test(id)) return [];
  // Quem deixou de ser administrador não recebe mais nada.
  const admins = await supabaseRest<unknown[]>(`admins?user_id=eq.${id}&select=email`);
  if (admins.length === 0) return [];
  const rows = await supabaseRest<(Sub & { admin_topics: string[] })[]>(`push_subscriptions?admin_id=eq.${id}&select=${SUB_COLUMNS},admin_topics`);
  return rows.filter((row) => topic === "seguranca" || row.admin_topics.includes(topic));
}

const adminBadge = (): Promise<number | undefined> =>
  supabaseRest<number>("rpc/admin_badge", { method: "POST", body: "{}" }).catch(() => undefined);

/** Ligar, desligar, escolher os assuntos e testar os avisos do painel neste aparelho. */
async function adminDevice(request: Request, body: Record<string, unknown>): Promise<Response> {
  const user = await getUser(request);
  if (!user) return fail("Entre na sua conta de novo.", 401);
  const admins = await supabaseRest<unknown[]>(`admins?user_id=eq.${user.id}&select=email`);
  if (admins.length === 0) return fail("Sem acesso.", 403);

  if (body.action === "admin_ligar") {
    const device = readDevice(body.subscription);
    if (!device) return fail("Inscrição inválida.");
    const saved = await supabaseRest<{ admin_topics: string[] }[]>("push_subscriptions?on_conflict=endpoint&select=admin_topics", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({ ...device, admin_id: user.id }),
    });
    return json({ on: true, topics: saved[0]?.admin_topics ?? ADMIN_TOPICS });
  }

  const endpoint = body.endpoint;
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://") || endpoint.length > 1000) return fail("Inscrição inválida.");
  const mine = `push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}&admin_id=eq.${user.id}`;
  const row = (await supabaseRest<(Sub & { profile_id: string | null; admin_topics: string[]; push_watch: unknown[] })[]>(
    `${mine}&select=${SUB_COLUMNS},profile_id,admin_topics,push_watch(request_id)`,
  ))[0];

  if (body.action === "admin_estado") return json({ on: Boolean(row), topics: row?.admin_topics ?? ADMIN_TOPICS });
  if (!row) return body.action === "admin_desligar" ? json({ on: false }) : fail("Ligue os avisos neste aparelho primeiro.", 404);

  if (body.action === "admin_desligar") {
    // O mesmo aparelho pode receber avisos de diarista ou de um pedido: esses continuam.
    const shared = Boolean(row.profile_id) || row.push_watch.length > 0;
    await supabaseRest(mine, { method: shared ? "PATCH" : "DELETE", headers: { Prefer: "return=minimal" }, ...(shared ? { body: JSON.stringify({ admin_id: null }) } : {}) });
    return json({ on: false });
  }
  if (body.action === "admin_assuntos") {
    const topics = topicsOf(body.topics);
    if (!topics) return fail("Assuntos inválidos.");
    await supabaseRest(mine, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ admin_topics: topics }) });
    return json({ on: true, topics });
  }
  if (body.action === "admin_teste") {
    const badge = await adminBadge();
    const sent = await send([row], { title: "Os avisos do painel estão funcionando", body: "É assim que chegam clientes novas e pendências.", url: "/admin#dia", tag: "painel-teste", ...(badge === undefined ? {} : { badge }) });
    return sent > 0 ? json({ ok: true }) : fail("O aviso não saiu. Desligue e ligue os avisos de novo.", 502);
  }
  return fail("Ação desconhecida.");
}

async function subscribe(request: Request, body: Record<string, unknown>): Promise<Response> {
  const device = readDevice(body.subscription);
  if (!device) return fail("Inscrição inválida.");

  const user = await getUser(request);
  let profileId: string | null = null;
  if (user) {
    const profile = await supabaseRest<{ id: string }[]>(`profiles?id=eq.${user.id}&select=id`);
    profileId = profile[0]?.id ?? null;
  }
  const watched = body.requestId ? await requestWithToken(body.requestId, body.token) : null;
  if (body.requestId && !watched) return fail("Pedido não encontrado.", 404);
  const search = body.searchId ? await searchWithToken(body.searchId, body.token) : null;
  if (body.searchId && !search) return fail("Busca não encontrada.", 404);
  if (!profileId && !watched && !search) return fail("Entre na sua conta para receber avisos.", 401);

  const row: Record<string, unknown> = { ...device };
  if (profileId) row.profile_id = profileId;
  const saved = await supabaseRest<{ id: string }[]>("push_subscriptions?on_conflict=endpoint&select=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(row),
  });
  const subId = saved[0]?.id;
  if (subId && watched) {
    await supabaseRest("push_watch?on_conflict=subscription_id,request_id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({ subscription_id: subId, request_id: watched.id }),
    });
  }
  if (subId && search) {
    await supabaseRest("express_watch?on_conflict=subscription_id,search_id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({ subscription_id: subId, search_id: search }),
    });
  }
  return json({ ok: true });
}

async function notify(request: Request, body: Record<string, unknown>): Promise<Response> {
  const kind = body.kind;

  // Cliente pediu faxina: avisa as diaristas que veem esse pedido.
  if (kind === "novo_pedido") {
    const row = await requestWithToken(body.id, body.token);
    if (!row || row.status !== "aberto" || minutesSince(row.created_at) > 60) return json({ ok: true, sent: 0 });
    if (!(await firstTime("novo_pedido", row.id))) return json({ ok: true, sent: 0 });
    const direct = Boolean(row.direct_to);
    // Pedido de morador: nos primeiros 30 minutos, só as diaristas do grupo do prédio.
    if (!direct && row.partner_id && (await groupOnly(row.id))) {
      await firstTime("onda_predio", row.id);
      const sent = await send(await subsOfProfiles(await waveTargets(row.id, 3)), {
        title: "Pedido de faxina no seu prédio",
        body: `${row.neighborhood ? `${row.neighborhood}, ` : ""}${dayLabel(row.date)}. Só as diaristas do prédio veem por 30 minutos. Toque para responder.`,
        url: "/diarista/pedidos",
        tag: `pedido-${row.id}`,
      });
      return json({ ok: true, sent });
    }
    // Primeiro quem atende o bairro; as outras da cidade recebem uns minutos depois (segunda_onda).
    // Se ninguém atende o bairro, avisa todas já.
    // Para hoje não dá para esperar: todas de uma vez.
    let targets = await waveTargets(row.id, direct || row.same_day ? 0 : 1);
    const nearby = !direct && !row.same_day && targets.length > 0;
    if (!direct && !nearby) {
      targets = await waveTargets(row.id, 0);
      await firstTime("segunda_onda", row.id);
    }
    const sent = await send(await subsOfProfiles(targets), {
      title: direct ? `${row.name.trim().split(/\s+/)[0] || "Uma cliente"} pediu faxina direto para você` : row.same_day ? "Faxina para hoje: você pode ir?" : nearby ? "Pedido de faxina no seu bairro" : "Novo pedido de faxina",
      body: `${row.neighborhood ? `${row.neighborhood}, ` : ""}${dayLabel(row.date)}. Toque para ver e responder${direct ? " com o seu preço" : ""}.`,
      url: direct ? `/diarista/pedido/${row.id}` : "/diarista/pedidos",
      tag: `pedido-${row.id}`,
    });
    return json({ ok: true, sent });
  }

  // Segunda leva (chamada pelo banco a cada 5 min): avisa as outras diaristas da cidade
  // dos pedidos abertos há mais de 10 minutos.
  if (kind === "segunda_onda") {
    if (!(await validHook(request))) return fail("Sem acesso.", 403);
    const from = new Date(Date.now() - 90 * 60_000).toISOString();
    const to = new Date(Date.now() - 10 * 60_000).toISOString();
    const rows = await supabaseRest<RequestRow[]>(
      `booking_requests?status=eq.aberto&direct_to=is.null&created_at=gte.${from}&created_at=lte.${to}&select=id,client_token,status,neighborhood,city,date,created_at,name,direct_to,direct_opened_at,partner_id&limit=50`,
    );
    let sent = 0;
    for (const row of rows) {
      // Pedido do prédio: espera os 30 minutos do grupo e depois avisa toda a região.
      const building = Boolean(row.partner_id) && (await pushed("onda_predio", row.id));
      if (building && (await groupOnly(row.id))) continue;
      if (!building && minutesSince(row.created_at) > 70) continue;
      if (!(await firstTime("segunda_onda", row.id))) continue;
      sent += await send(await subsOfProfiles(await waveTargets(row.id, building ? 4 : 2)), {
        title: "Novo pedido de faxina",
        body: `${row.neighborhood ? `${row.neighborhood}, ` : ""}${dayLabel(row.date)}. Toque para ver e responder.`,
        url: "/diarista/pedidos",
        tag: `pedido-${row.id}`,
      });
    }
    return json({ ok: true, sent });
  }

  // Avisos que o banco deixou prontos (automation_tick, a cada 5 min): lembretes e segunda chamada.
  if (kind === "fila") {
    if (!(await validHook(request))) return fail("Sem acesso.", 403);
    let sent = 0;
    for (let round = 0; round < 5; round += 1) {
      const rows = await supabaseRest<QueuedPush[]>("rpc/push_claim", { method: "POST", body: JSON.stringify({ p_limit: 50 }) });
      if (rows.length === 0) break;
      const badge = rows.some((row) => row.admin_id) ? await adminBadge() : undefined;
      const results = await Promise.all(
        rows.map(async (row) => {
          try {
            if (row.admin_id) {
              return await send(await subsOfAdmin(row.admin_id, row.topic ?? ""), { title: row.title, body: row.body, url: row.url, tag: row.tag, ...(badge === undefined ? {} : { badge }) });
            }
            const subs = row.profile_id ? await subsOfProfiles([row.profile_id]) : row.request_id ? await subsWatching(row.request_id) : row.search_id ? await subsOfSearch(row.search_id) : [];
            return await send(subs, { title: row.title, body: row.body, url: row.url, tag: row.tag });
          } catch (error) {
            console.error("[push] fila", row.id, error);
            return 0;
          }
        }),
      );
      sent += results.reduce((total, count) => total + count, 0);
      if (rows.length < 50) break;
    }
    return json({ ok: true, sent });
  }

  // Cliente abriu um pedido direto para todas: avisa as diaristas da região.
  if (kind === "aberto_todas") {
    const row = await requestWithToken(body.id, body.token);
    if (!row || row.status !== "aberto" || row.direct_to || !row.direct_opened_at || minutesSince(row.direct_opened_at) > 60) return json({ ok: true, sent: 0 });
    // Um aviso por abertura: o pedido pode ser liberado de novo se a diarista desistir.
    if (!(await firstTime("aberto_todas", `${row.id}:${row.direct_opened_at}`))) return json({ ok: true, sent: 0 });
    const targets = await supabaseRest<string[]>("rpc/push_targets_for_request", { method: "POST", body: JSON.stringify({ p_request: row.id }) });
    const answered = await supabaseRest<{ owner: string }[]>(`bids?request_id=eq.${row.id}&select=owner`);
    const known = new Set(answered.map((bid) => bid.owner));
    const sent = await send(await subsOfProfiles((targets ?? []).filter((id) => !known.has(id))), {
      title: "Novo pedido de faxina",
      body: `${row.neighborhood ? `${row.neighborhood}, ` : ""}${dayLabel(row.date)}. Toque para ver e responder.`,
      url: "/diarista/pedidos",
      tag: `pedido-${row.id}`,
    });
    return json({ ok: true, sent });
  }

  // Cliente escolheu uma diarista: avisa a escolhida.
  if (kind === "escolhida") {
    const row = await requestWithToken(body.id, body.token);
    if (!row || row.status !== "aceito") return json({ ok: true, sent: 0 });
    const jobs = await supabaseRest<{ owner: string; date: string; start_time: string; neighborhood: string }[]>(
      `jobs?request_id=eq.${row.id}&select=owner,date,start_time,neighborhood&limit=1`,
    );
    const job = jobs[0];
    if (!job || !(await firstTime("escolhida", `${row.id}:${job.owner}`))) return json({ ok: true, sent: 0 });
    const sent = await send(await subsOfProfiles([job.owner]), {
      title: "Você foi escolhida!",
      body: `Faxina ${dayLabel(job.date)} às ${job.start_time.slice(0, 5)}${job.neighborhood ? `, ${job.neighborhood}` : ""}. Já está na sua agenda.`,
      url: "/diarista",
      tag: `escolhida-${row.id}`,
    });
    return json({ ok: true, sent });
  }

  // Daqui para baixo quem avisa é a diarista logada.
  const user = await getUser(request);
  if (!user) return fail("Entre na sua conta de novo.", 401);

  // Diarista respondeu: avisa a cliente (só na primeira resposta, para não encher o celular).
  if (kind === "resposta") {
    const requestId = body.requestId;
    if (typeof requestId !== "string" || !uuid.test(requestId)) return fail("Pedido inválido.");
    const bids = await supabaseRest<{ id: string }[]>(`bids?request_id=eq.${requestId}&owner=eq.${user.id}&status=eq.ativo&select=id`);
    if (bids.length === 0) return json({ ok: true, sent: 0 });
    // O Lustrei escolhe por ela: o aviso vem com o nome da escolhida, não a cada preço.
    const auto = await supabaseRest<{ state: string }[]>(`request_auto?request_id=eq.${requestId}&state=in.(ligado,escolhida)&select=state`);
    if (auto.length > 0) return json({ ok: true, sent: 0 });
    // Pedido reaberto é uma rodada nova: a cliente é avisada de novo na primeira resposta.
    const opened = (await supabaseRest<{ direct_opened_at: string | null }[]>(`booking_requests?id=eq.${requestId}&select=direct_opened_at`))[0]?.direct_opened_at;
    if (!(await firstTime("resposta", opened ? `${requestId}:${opened}` : requestId))) return json({ ok: true, sent: 0 });
    const sent = await send(await subsWatching(requestId), {
      title: "Chegou um preço para a sua faxina",
      body: "Toque para ver o preço e escolher quem vai.",
      url: `/pedido/${requestId}`,
      tag: `resposta-${requestId}`,
    });
    return json({ ok: true, sent });
  }

  // Diarista não pode atender o pedido direto: avisa a cliente.
  if (kind === "direto_recusado") {
    const requestId = body.requestId;
    if (typeof requestId !== "string" || !uuid.test(requestId)) return fail("Pedido inválido.");
    const rows = await supabaseRest<{ id: string }[]>(
      `booking_requests?id=eq.${requestId}&direct_to=eq.${user.id}&direct_declined_at=not.is.null&status=eq.aberto&select=id`,
    );
    if (rows.length === 0 || !(await firstTime("direto_recusado", requestId))) return json({ ok: true, sent: 0 });
    const sent = await send(await subsWatching(requestId), {
      title: "Sua diarista não pode nesse dia",
      body: "Toque para abrir o pedido para outras diaristas da região.",
      url: `/pedido/${requestId}`,
      tag: `direto-${requestId}`,
    });
    return json({ ok: true, sent });
  }

  // Amiga indicou uma solicitação.
  if (kind === "indicacao") {
    const { requestId, friendId } = body;
    if (typeof requestId !== "string" || typeof friendId !== "string" || !uuid.test(requestId) || !uuid.test(friendId)) return fail("Dados inválidos.");
    const shares = await supabaseRest<{ id: string; created_at: string }[]>(
      `request_shares?request_id=eq.${requestId}&from_pro=eq.${user.id}&to_pro=eq.${friendId}&select=id,created_at`,
    );
    const share = shares[0];
    if (!share || minutesSince(share.created_at) > 60 || !(await firstTime("indicacao", share.id))) return json({ ok: true, sent: 0 });
    const from = await supabaseRest<{ name: string }[]>(`profiles?id=eq.${user.id}&select=name`);
    const sent = await send(await subsOfProfiles([friendId]), {
      title: `${(from[0]?.name ?? "Uma amiga").split(" ")[0]} indicou uma faxina para você`,
      body: "Toque para ver e dizer o seu preço.",
      url: "/diarista/pedidos",
      tag: `indicacao-${share.id}`,
    });
    return json({ ok: true, sent });
  }

  // Admin abriu uma cidade: avisa todas as diaristas dela, uma vez só.
  if (kind === "abertura") {
    const admins = await supabaseRest<unknown[]>(`admins?user_id=eq.${user.id}&select=email`);
    if (!admins.length) return fail("Sem acesso.", 403);
    const cityKey = typeof body.city === "string" ? body.city : "";
    const launch = (await supabaseRest<{ city: string; status: string; opened_at: string | null }[]>(
      `launches?city_key=eq.${encodeURIComponent(cityKey)}&select=city,status,opened_at`,
    ))[0];
    if (!launch || launch.status !== "aberto" || !launch.opened_at || minutesSince(launch.opened_at) > 24 * 60) return json({ ok: true, sent: 0 });
    if (!(await firstTime("abertura", cityKey))) return json({ ok: true, sent: 0 });
    const targets = await supabaseRest<string[]>("rpc/push_targets_for_city", { method: "POST", body: JSON.stringify({ p_city_key: cityKey }) });
    const sent = await send(await subsOfProfiles(targets ?? []), {
      title: `O Lustrei abriu em ${launch.city}!`,
      body: "Os pedidos de faxina começam hoje. Seus dias grátis de Fundadora já estão valendo.",
      url: "/diarista/pedidos",
      tag: `abertura-${cityKey}`,
    });
    return json({ ok: true, sent });
  }

  // Amiga quer passar uma faxina confirmada.
  if (kind === "passar_faxina") {
    const offerId = body.offerId;
    if (typeof offerId !== "string" || !uuid.test(offerId)) return fail("Dados inválidos.");
    const offers = await supabaseRest<{ id: string; to_pro: string }[]>(
      `job_transfers?id=eq.${offerId}&from_pro=eq.${user.id}&status=eq.pendente&select=id,to_pro`,
    );
    const offer = offers[0];
    if (!offer || !(await firstTime("passar_faxina", offer.id))) return json({ ok: true, sent: 0 });
    const from = await supabaseRest<{ name: string }[]>(`profiles?id=eq.${user.id}&select=name`);
    const sent = await send(await subsOfProfiles([offer.to_pro]), {
      title: `${(from[0]?.name ?? "Uma amiga").split(" ")[0]} quer passar uma faxina para você`,
      body: "Toque para ver o dia e o endereço e dizer se aceita.",
      url: "/diarista/amigas",
      tag: `passar-${offer.id}`,
    });
    return json({ ok: true, sent });
  }

  return fail("Aviso desconhecido.");
}

export async function GET(): Promise<Response> {
  if (!env.serviceKey) return fail("Avisos ainda não configurados.", 503);
  try {
    return json({ publicKey: (await vapidKeys()).publicKey });
  } catch (error) {
    console.error("[push] chave", error);
    return fail("Avisos indisponíveis agora.", 502);
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!env.serviceKey) return fail("Avisos ainda não configurados.", 503);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("Pedido inválido.");
  try {
    if (body.action === "subscribe") return await subscribe(request, body);
    if (body.action === "unsubscribe") {
      if (typeof body.endpoint === "string" && body.endpoint.startsWith("https://")) {
        // O aparelho também recebe os avisos do painel: sai só o da diarista e dos pedidos.
        const row = `push_subscriptions?endpoint=eq.${encodeURIComponent(body.endpoint)}`;
        const panel = (await supabaseRest<{ id: string }[]>(`${row}&admin_id=not.is.null&select=id`))[0];
        if (panel) {
          await supabaseRest(row, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ profile_id: null }) });
          await supabaseRest(`push_watch?subscription_id=eq.${panel.id}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
          return json({ ok: true, keep: true });
        }
        await supabaseRest(row, {
          method: "DELETE",
          headers: { Prefer: "return=minimal" },
        });
      }
      return json({ ok: true });
    }
    if (body.action === "notify") return await notify(request, body);
    if (typeof body.action === "string" && body.action.startsWith("admin_")) return await adminDevice(request, body);
    return fail("Ação desconhecida.");
  } catch (error) {
    console.error("[push]", error);
    return fail("Não conseguimos avisar agora.", 502);
  }
}
