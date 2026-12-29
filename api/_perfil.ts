// Foto de perfil. A da diarista fica em pasta pública (a página dela é pública).
// A da cliente fica em pasta fechada e sai só por link de uma hora, para quem o banco permitir.
import { randomUUID } from "node:crypto";
import { env, fail, json, storage, supabaseRest } from "./_lib.js";

export const SIDES = { diarista: "fotos-diarista", cliente: "fotos-cliente" } as const;
type Side = keyof typeof SIDES;
const MAX_BYTES = 400_000;

const ERRORS: Record<string, [string, number]> = {
  limite: ["Você já trocou a foto muitas vezes hoje. Tente amanhã.", 429],
  sem_perfil: ["Termine o seu cadastro antes de colocar a foto.", 409],
  suspensa: ["A sua conta de diarista está suspensa. Fale com o suporte do Lustrei.", 403],
  sem_acesso: ["Sem acesso.", 403],
};

const rpc = <T>(name: string, params: Record<string, unknown>) => supabaseRest<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(params) });

/** Apaga do armazenamento as fotos de perfil trocadas, tiradas ou de contas excluídas. */
export async function sweepProfilePhotos(): Promise<number> {
  const rows = await rpc<{ path: string; side: Side }[]>("profile_photo_sweep", {});
  let count = 0;
  for (const side of Object.keys(SIDES) as Side[]) {
    const paths = (rows ?? []).filter((row) => row.side === side).map((row) => row.path);
    if (paths.length === 0) continue;
    const gone = await storage(`object/${SIDES[side]}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: paths }) });
    if (!gone.ok) throw new Error(`armazenamento ${gone.status}`);
    await rpc("profile_photo_swept", { p_paths: paths });
    count += paths.length;
  }
  return count;
}

const tidy = () => sweepProfilePhotos().catch((error) => console.warn("[perfil] limpeza", error));

async function save(user: string, side: Side, image: string): Promise<Response> {
  if (image.length > MAX_BYTES * 1.4) return fail("Foto grande demais. Tente outra.", 413);
  const file = Buffer.from(image, "base64");
  // Só JPEG, que é o que o app gera.
  if (file.length < 200 || file.length > MAX_BYTES || file[0] !== 0xff || file[1] !== 0xd8 || file[2] !== 0xff) return fail("Não conseguimos ler essa foto. Tente outra.");
  // Nome novo a cada troca: não diz de quem é e não fica preso na memória do navegador.
  const path = `${randomUUID()}.jpg`;
  const saved = await storage(`object/${SIDES[side]}/${path}`, { method: "POST", headers: { "Content-Type": "image/jpeg", "Cache-Control": "max-age=3600" }, body: new Uint8Array(file) });
  if (!saved.ok) throw new Error(`envio ${saved.status}`);
  try {
    await rpc("profile_photo_set", { p_user: user, p_side: side, p_path: path });
  } catch (error) {
    await storage(`object/${SIDES[side]}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: [path] }) }).catch(() => undefined);
    throw error;
  }
  await tidy();
  return json({ ok: true, path });
}

async function link(viewer: string, side: Side, target: string, job: string | null): Promise<Response> {
  if (side === "diarista") {
    const path = await rpc<string | null>("pro_photo", { p_id: target });
    return json({ url: path ? `${env.supabaseUrl}/storage/v1/object/public/${SIDES.diarista}/${path}` : null });
  }
  const path = await rpc<string | null>("profile_photo_client", { p_viewer: viewer, p_user: target, p_job: job });
  if (!path) return json({ url: null });
  const signed = await storage(`object/sign/${SIDES.cliente}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 3600 }) });
  if (!signed.ok) throw new Error(`link ${signed.status}`);
  const { signedURL } = (await signed.json()) as { signedURL: string };
  return json({ url: `${env.supabaseUrl}/storage/v1${signedURL}` });
}

export interface ProfilePhotoCall {
  action: string;
  viewer: string;
  side: string;
  /** Outra pessoa (só a equipe) ou nulo para a própria. */
  target: string | null;
  job: string | null;
  image: string;
}

export async function profilePhoto({ action, viewer, side, target, job, image }: ProfilePhotoCall): Promise<Response> {
  if (side !== "diarista" && side !== "cliente") return fail("Pedido inválido.");
  try {
    if (action === "perfil-enviar") return await save(viewer, side, image);
    if (action === "perfil-ver") return await link(viewer, side, target ?? viewer, job);
    if (action === "perfil-tirar") {
      await rpc("profile_photo_remove", { p_by: viewer, p_user: target ?? viewer, p_side: side });
      await tidy();
      return json({ ok: true });
    }
    return fail("Pedido inválido.");
  } catch (error) {
    let known = Object.keys(ERRORS).find((key) => String(error).includes(key));
    // O banco recusa do mesmo jeito quem não terminou o cadastro e quem está suspensa: aqui a pessoa fica sabendo qual é.
    if (known === "sem_perfil" && side === "diarista") {
      const [blocked] = await supabaseRest<{ id: string }[]>(`profiles?id=eq.${encodeURIComponent(viewer)}&blocked_at=not.is.null&select=id`).catch(() => []);
      if (blocked) known = "suspensa";
    }
    if (known) return fail(ERRORS[known]![0], ERRORS[known]![1]);
    console.error("[perfil]", error);
    return fail("Não deu certo agora. Tente de novo em instantes.", 502);
  }
}
