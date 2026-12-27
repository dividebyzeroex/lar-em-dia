// Cadastro feito por outra pessoa no lugar da diarista ou da cliente: pelo painel (cadastro.ts) ou pela conversa no WhatsApp (_mcp.ts).
// Cria a conta com PIN provisório e o perfil. Os termos quem aceita é a pessoa, na primeira entrada.
// Sem e-mail, o login é o celular: por dentro, <celular>@lustrei.local (nunca recebe e-mail).
import { randomInt } from "node:crypto";
import { authAdmin, AuthAdminError, deleteAuthUser, isAdmin, onlyDigits, supabaseRest, type AuthUser } from "./_lib.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const PHONE_DOMAIN = "@lustrei.local";

/** Cidades onde a diarista já pode se cadastrar (a mesma lista de src/lib/coverage.ts). Pedidos, só em São Paulo. */
export const PRO_CITIES = ["São Paulo", "Caçapava", "São José dos Campos", "Campinas"];
const cityKey = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
export const proCity = (value: string) => PRO_CITIES.find((city) => cityKey(city) === cityKey(value));

/** Erro com código: o painel traduz para a mensagem (src/lib/admin.ts). */
export class Refused extends Error {
  constructor(readonly code: string, readonly status = 400) {
    super(code);
  }
}

interface Existing {
  id: string;
  name: string;
  source: string | null;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (value: unknown, max: number, size: number) =>
  Array.isArray(value) ? value.map((item) => text(item, size)).filter((item) => item.length >= 2).slice(0, max) : [];

function newPin(): string {
  for (;;) {
    const pin = String(randomInt(1_000_000)).padStart(6, "0");
    if (!/^(\d)\1{5}$/.test(pin) && !"0123456789012345".includes(pin) && !"9876543210987654".includes(pin)) return pin;
  }
}

function nationalPhone(value: unknown): string {
  let digits = onlyDigits(value);
  if (digits.length > 11 && digits.startsWith("55")) digits = digits.slice(2);
  if (digits.length !== 10 && digits.length !== 11) throw new Refused("telefone_invalido");
  return digits;
}

function services(value: unknown): { id: string; price: number; enabled: boolean }[] {
  const result = (Array.isArray(value) ? value : [])
    .slice(0, 20)
    .map((item: Record<string, unknown>) => ({ ...item, id: text(item?.id, 40), price: Number(item?.price), enabled: item?.enabled === true }))
    .filter((item) => item.id && item.price > 0 && item.price < 10_000);
  if (!result.some((item) => item.id === "padrao" && item.enabled)) throw new Refused("pro_sem_servico");
  return result;
}

async function readForm(body: Record<string, unknown>) {
  if (body.consent !== true) throw new Refused("sem_autorizacao");
  const name = text(body.name, 81);
  if (name.length < 2 || name.length > 80 || name.includes("@")) throw new Refused("pro_nome_invalido");
  const digits = nationalPhone(body.phone);
  const email = text(body.email, 200).toLowerCase();
  if (email && (!EMAIL_RE.test(email) || email.endsWith(PHONE_DOMAIN))) throw new Refused("email_invalido");
  const city = text(body.city, 60);
  if (city.length < 2) throw new Refused("pro_sem_cidade");
  if (!proCity(city)) throw new Refused("cidade_fechada");
  const neighborhoods = list(body.neighborhoods, 300, 60);
  if (neighborhoods.length === 0) throw new Refused("pro_sem_bairro");
  const [type] = await supabaseRest<{ min_price: number }[]>("service_types?id=eq.padrao&select=min_price");
  const rate = Math.round(Number(body.daily_rate) * 100) / 100;
  if (!(rate >= Number(type?.min_price ?? 1) && rate <= 2000)) throw new Refused("pro_valor_invalido");
  const pixKey = text(body.pix_key, 101);
  const pixType = text(body.pix_key_type, 20) || "celular";
  if (pixKey.length > 100 || !["cpf", "celular", "email", "aleatoria"].includes(pixType)) throw new Refused("pro_pix_invalido");
  const slug = text(body.slug, 40);
  if (!SLUG_RE.test(slug)) throw new Refused("pro_nome_invalido");
  const ddd = digits.slice(0, 2);
  return {
    login: email || `${digits}${PHONE_DOMAIN}`,
    digits,
    slug,
    fields: {
      name,
      phone: `(${ddd}) ${digits.slice(2, -4)}-${digits.slice(-4)}`,
      city,
      neighborhoods,
      extra_cities: list(body.extra_cities, 20, 60),
      daily_rate: rate,
      services: services(body.services),
      pix_key: pixKey,
      pix_key_type: pixType,
      pix_city: city.slice(0, 40),
    },
  };
}

/** Outra diarista com o mesmo celular (com ou sem DDD, em qualquer formato). */
async function phoneTaken(digits: string): Promise<boolean> {
  const rows = await supabaseRest<{ name: string; phone: string }[]>(`profiles?select=name,phone&phone=like.*${digits.slice(-4)}`);
  return rows.some((row) => row.name.trim() && onlyDigits(row.phone).slice(-9) === digits.slice(-9));
}

async function findUser(login: string): Promise<AuthUser | null> {
  const found = await authAdmin<{ users?: AuthUser[] }>(`users?filter=${encodeURIComponent(login)}&per_page=100`);
  return found.users?.find((user) => user.email?.toLowerCase() === login) ?? null;
}

interface ClientRow {
  id: string;
  name: string;
  phone: string;
  city: string;
  neighborhood: string;
  address: string;
}
export interface NewClient extends ClientRow {
  existing: boolean;
  email: string;
  pin?: string;
}
/** Quem cadastrou, e o WhatsApp quando foi o próprio WhatsApp que informou o número. */
export interface MadeBy {
  cadastrada_por: string;
  whatsapp?: string;
}
const CLIENT_FIELDS = "id,name,phone,city,neighborhood,address";

/** Já é cliente: o painel mostra quem é e segue para o pedido, sem mexer no PIN. */
async function knownClient(row: ClientRow): Promise<NewClient> {
  const user = await authAdmin<AuthUser>(`users/${row.id}`);
  return { existing: true, ...row, email: user.email ?? "" };
}

export async function createClient(body: Record<string, unknown>, by: MadeBy): Promise<NewClient> {
  if (body.consent !== true) throw new Refused("sem_autorizacao");
  const name = text(body.name, 81);
  if (name.length < 2 || name.length > 80) throw new Refused("cliente_nome_invalido");
  const digits = nationalPhone(body.phone);
  if (digits.length !== 11 || digits[2] !== "9") throw new Refused("telefone_invalido");
  const email = text(body.email, 200).toLowerCase();
  if (email && (!EMAIL_RE.test(email) || email.endsWith(PHONE_DOMAIN))) throw new Refused("email_invalido");
  const phone = `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  const fields = { name, phone, city: "São Paulo", neighborhood: text(body.neighborhood, 60), address: text(body.address, 200) };
  if ((await supabaseRest<unknown[]>(`blocked_phones?select=phone_key&phone_key=eq.${digits}`)).length > 0) throw new Refused("telefone_bloqueado");

  const near = await supabaseRest<ClientRow[]>(`client_accounts?select=${CLIENT_FIELDS}&phone=like.*${digits.slice(-4)}&order=created_at`);
  const same = near.find((row) => onlyDigits(row.phone).slice(-9) === digits.slice(-9));
  if (same) return knownClient(same);
  // Rua e número já no cadastro: ninguém precisa perguntar depois.
  if (!(await supabaseRest<boolean>("rpc/address_ok", { method: "POST", body: JSON.stringify({ p_address: fields.address }) }))) throw new Refused("endereco_incompleto");

  const login = email || `${digits}${PHONE_DOMAIN}`;
  const pin = newPin();
  const access = { password: pin, email_confirm: true, user_metadata: { pin_provisorio: true }, app_metadata: by };
  let id: string;
  let created = false;
  try {
    id = (await authAdmin<AuthUser>("users", { method: "POST", body: JSON.stringify({ email: login, ...access }) })).id;
    created = true;
  } catch (error) {
    if (!(error instanceof AuthAdminError) || error.code !== "email_exists") throw error;
    const user = await findUser(login);
    if (!user) throw new Refused("login_de_outra_area", 409);
    const [client] = await supabaseRest<ClientRow[]>(`client_accounts?id=eq.${user.id}&select=${CLIENT_FIELDS}`);
    if (client) return knownClient(client);
    // Login de diarista, parceiro ou da equipe: não mistura e não troca o PIN de ninguém.
    const [pro] = await supabaseRest<Existing[]>(`profiles?id=eq.${user.id}&select=id,name,source`);
    const partner = await supabaseRest<unknown[]>(`partners?user_id=eq.${user.id}&select=id`);
    if (pro?.name.trim() || partner.length > 0 || (await isAdmin(user.id))) throw new Refused("login_de_outra_area", 409);
    if (body.use_existing !== true) throw new Refused("conta_sem_cadastro", 409);
    id = user.id;
  }
  try {
    await supabaseRest("client_accounts", { method: "POST", body: JSON.stringify({ id, ...fields }) });
    // O PIN de uma conta que já existia só muda depois que o cadastro foi salvo.
    if (!created) await authAdmin(`users/${id}`, { method: "PUT", body: JSON.stringify(access) });
    return { existing: false, id, ...fields, email: login, pin };
  } catch (error) {
    if (created) await deleteAuthUser(id).catch((undo) => console.error("cadastro: não desfez a conta", id, undo));
    throw error;
  }
}

async function freeSlug(base: string): Promise<string> {
  const stem = base.slice(0, 36).replace(/-+$/, "");
  const rows = await supabaseRest<{ slug: string | null }[]>(`profiles?select=slug&slug=like.${stem}*`);
  const used = new Set(rows.map((row) => row.slug));
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) if (!used.has(`${stem}-${n}`)) return `${stem}-${n}`;
}

export interface NewPro {
  id: string;
  pin: string;
  email: string;
  name: string;
  phone: string;
  slug: string;
}

/** source: de onde veio o cadastro, para os números do painel. */
export async function createPro(body: Record<string, unknown>, by: MadeBy, source: string): Promise<NewPro> {
  const form = await readForm(body);
  if (await phoneTaken(form.digits)) throw new Refused("celular_ja_cadastrado", 409);

  const pin = newPin();
  const access = { password: pin, email_confirm: true, user_metadata: { pin_provisorio: true }, app_metadata: by };
  let id: string;
  let created = false;
  let profile: Existing | undefined;
  try {
    id = (await authAdmin<AuthUser>("users", { method: "POST", body: JSON.stringify({ email: form.login, ...access }) })).id;
    created = true;
  } catch (error) {
    if (!(error instanceof AuthAdminError) || error.code !== "email_exists") throw error;
    // Já tem conta. Só segue se ela parou no meio do cadastro e o administrador confirmou.
    const user = await findUser(form.login);
    if (!user) throw new Refused("email_ja_cadastrado", 409);
    if (await isAdmin(user.id)) throw new Refused("email_de_admin", 409);
    [profile] = await supabaseRest<Existing[]>(`profiles?id=eq.${user.id}&select=id,name,source`);
    if (profile?.name.trim()) throw new Refused("email_ja_cadastrado", 409);
    if (body.use_existing !== true) throw new Refused("conta_sem_cadastro", 409);
    id = user.id;
  }

  try {
    const slug = await freeSlug(form.slug);
    if (profile) {
      await supabaseRest(`profiles?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ ...form.fields, slug, source: profile.source ?? source }) });
    } else {
      const [trial] = await supabaseRest<{ value: number }[]>("app_settings?key=eq.trial_days&select=value");
      const ends = new Date(Date.now() + Number(trial?.value ?? 7) * 86_400_000).toISOString();
      await supabaseRest("profiles", { method: "POST", body: JSON.stringify({ id, ...form.fields, slug, source, trial_ends_at: ends }) });
    }
    // O PIN de uma conta que já existia só muda depois que o perfil foi salvo.
    if (!created) await authAdmin(`users/${id}`, { method: "PUT", body: JSON.stringify(access) });
    return { id, pin, email: form.login, name: form.fields.name, phone: form.fields.phone, slug };
  } catch (error) {
    // Sem perfil, a conta nova não serve: desfaz para tentar de novo.
    if (created) await deleteAuthUser(id).catch((undo) => console.error("cadastro: não desfez a conta", id, undo));
    throw error;
  }
}
