// Fotos de perfil (ver _perfil.ts) e fotos do antes e depois da faxina. As da faxina ficam em pasta fechada: quem envia é a diarista daquele dia,
// quem vê é ela e a cliente (com a chave do pedido), por links que valem uma hora.
import { env, fail, getUser, json, storage, supabaseRest } from "./_lib.js";
import { profilePhoto } from "./_perfil.js";

const BUCKET = "fotos-faxina";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 1_500_000;

const ERRORS: Record<string, [string, number]> = {
  sem_fotos: ["A cliente não liberou fotos nesta casa.", 403],
  muitas_fotos: ["Já são 4 fotos. Apague uma para enviar outra.", 409],
  faxina_fechada: ["As fotos são só no dia da faxina.", 409],
  nao_encontrado: ["Faxina não encontrada.", 404],
};

const rpc = <T>(name: string, params: Record<string, unknown>) => supabaseRest<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(params) });

/** Apaga do armazenamento os arquivos que já não têm registro (30 dias, ou apagados por alguém). */
export async function sweepPhotos(): Promise<number> {
  const paths = await rpc<string[]>("photo_sweep", {});
  if (!Array.isArray(paths) || paths.length === 0) return 0;
  const gone = await storage(`object/${BUCKET}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: paths }) });
  if (!gone.ok) throw new Error(`armazenamento ${gone.status}`);
  await rpc("photo_swept", { p_paths: paths });
  return paths.length;
}

export async function POST(request: Request): Promise<Response> {
  if (!env.serviceKey) return fail("Fotos ainda não configuradas.", 503);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = (key: string) => (typeof body?.[key] === "string" ? (body[key] as string) : "");
  const id = (key: string) => (UUID.test(text(key)) ? text(key) : null);
  if (!body) return fail("Pedido inválido.");

  // Foto de perfil, da diarista ou da cliente: sempre com a conta aberta.
  if (text("action").startsWith("perfil-")) {
    const viewer = await getUser(request);
    if (!viewer) return fail("Entre na sua conta de novo.", 401);
    return profilePhoto({ action: text("action"), viewer: viewer.id, side: text("side"), target: id("user"), job: id("job"), image: text("image") });
  }

  const job = id("job");
  const requestId = id("request");
  const token = id("token");
  const user = job ? await getUser(request) : null;
  if (job && !user) return fail("Entre na sua conta de novo.", 401);
  if (!job && !(requestId && token)) return fail("Pedido inválido.");

  try {
    if (text("action") === "ver") {
      const rows = await rpc<{ id: string; moment: string; path: string }[]>("photo_list", { p_job: job, p_user: user?.id ?? null, p_request: job ? null : requestId, p_token: job ? null : token });
      if (rows.length === 0) return json({ photos: [] });
      const signed = await storage(`object/sign/${BUCKET}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expiresIn: 3600, paths: rows.map((row) => row.path) }),
      });
      if (!signed.ok) throw new Error(`links ${signed.status}`);
      const links = (await signed.json()) as { path: string; signedURL: string | null }[];
      const urls = new Map(links.map((item) => [item.path, item.signedURL]));
      return json({ photos: rows.flatMap((row) => (urls.get(row.path) ? [{ id: row.id, moment: row.moment, url: `${env.supabaseUrl}/storage/v1${urls.get(row.path)}` }] : [])) });
    }

    if (text("action") === "apagar") {
      const photo = id("photo");
      if (!photo) return fail("Pedido inválido.");
      const gone = await rpc<boolean>("photo_remove", { p_photo: photo, p_user: user?.id ?? null, p_request: job ? null : requestId, p_token: job ? null : token });
      if (!gone) return fail("Foto não encontrada.", 404);
      await sweepPhotos().catch((error) => console.warn("[fotos] limpeza", error));
      return json({ ok: true });
    }

    if (text("action") === "enviar" && job && user) {
      const moment = text("moment");
      if (moment !== "antes" && moment !== "depois") return fail("Pedido inválido.");
      if (text("image").length > MAX_BYTES * 1.4) return fail("Foto grande demais. Tente outra.", 413);
      const file = Buffer.from(text("image"), "base64");
      // Só JPEG, que é o que o app gera.
      if (file.length < 200 || file.length > MAX_BYTES || file[0] !== 0xff || file[1] !== 0xd8 || file[2] !== 0xff) return fail("Não conseguimos ler essa foto. Tente outra.");
      const row = await rpc<{ id: string; path: string }>("photo_add", { p_job: job, p_user: user.id, p_moment: moment });
      const saved = await storage(`object/${BUCKET}/${row.path}`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: new Uint8Array(file) });
      if (!saved.ok) {
        await rpc("photo_remove", { p_photo: row.id, p_user: user.id, p_request: null, p_token: null }).catch(() => undefined);
        throw new Error(`envio ${saved.status}`);
      }
      return json({ ok: true, id: row.id });
    }
    return fail("Pedido inválido.");
  } catch (error) {
    const known = Object.keys(ERRORS).find((key) => String(error).includes(key));
    if (known) return fail(ERRORS[known]![0], ERRORS[known]![1]);
    console.error("[fotos]", error);
    return fail("Não deu certo agora. Tente de novo em instantes.", 502);
  }
}
