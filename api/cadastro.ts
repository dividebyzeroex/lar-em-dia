// POST: o painel cadastra a diarista ou a cliente que tem dificuldade com o app (só administrador).
// POST com tipo "login": a pessoa troca o e-mail ou o celular de entrada (ver _login.ts).
// DELETE: a pessoa exclui a própria conta. Chega aqui por /api/conta (vercel.json): a Vercel limita a 12 rotas.
import { createClient, createPro, Refused } from "./_cadastro.js";
import { deleteAccount } from "./_conta.js";
import { env, fail, getUser, isAdmin, json } from "./_lib.js";
import { changeLogin } from "./_login.js";

export async function POST(request: Request): Promise<Response> {
  try {
    if (!env.serviceKey) throw new Refused("sem_configuracao", 503);
    const admin = await getUser(request);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (body.tipo === "login") return admin ? await changeLogin(admin, body) : fail("Entre na sua conta de novo.", 401);
    if (!admin) throw new Refused("sessao_expirada", 401);
    if (!(await isAdmin(admin.id))) throw new Refused("sem_acesso", 403);
    const by = { cadastrada_por: admin.id };
    return json(body.tipo === "cliente" ? await createClient(body, by) : await createPro(body, by, "painel"));
  } catch (error) {
    if (error instanceof Refused) return json({ error: error.code }, error.status);
    console.error("cadastro pelo painel", error);
    return json({ error: "falhou" }, 500);
  }
}

export const DELETE = deleteAccount;
