// Excluir a conta e todos os dados (direito previsto na LGPD).
import { stopBusiness } from "./_empresas.js";
import { sweepProfilePhotos } from "./_perfil.js";
import { deleteAuthUser, env, fail, findProfile, getUser, json, stripe, supabaseRest, todaySaoPaulo } from "./_lib.js";

const patch = (path: string, body: unknown) => supabaseRest(path, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(body) });
const remove = (path: string) => supabaseRest(path, { method: "DELETE", headers: { Prefer: "return=minimal" } });
const rpc = (name: string, body: unknown) => supabaseRest(`rpc/${name}`, { method: "POST", body: JSON.stringify(body) });

/** Denúncia feita por quem excluiu a conta: fica o relato, sem dizer de quem era. */
const FORGOTTEN = { reporter_name: "", reporter_phone: "", reporter_key: "" };

/** Avisar o outro lado ajuda, mas não pode impedir a exclusão. */
async function tryTo(what: string, action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
  } catch (error) {
    console.warn(`[conta] ${what}`, error);
  }
}

/** Fecha as diaristas fixas em andamento. O banco desmarca as datas e avisa a outra pessoa. */
async function endFixed(filter: string, by: "cliente" | "diarista"): Promise<void> {
  await tryTo("fixas", async () => {
    const plans = await supabaseRest<{ id: string }[]>(`fixed_plans?${filter}&status=in.(convite,ativa)&select=id`);
    for (const plan of plans) await tryTo("fixa", () => rpc("fixed_end", { p_plan: plan.id, p_by: by }));
  });
}

interface BookedRequest {
  id: string;
  date: string;
  start_time: string;
  end_time: string;
}

/** A diarista sai: a cliente que tinha faxina marcada é avisada e o pedido volta para as outras diaristas. */
async function releaseJobs(id: string): Promise<void> {
  const today = todaySaoPaulo();
  await endFixed(`owner=eq.${id}`, "diarista");
  await tryTo("desmarcar", () => patch(`jobs?owner=eq.${id}&request_id=not.is.null&date=gte.${today}&status=in.(esperando,confirmada)&arrived_at=is.null`, { status: "falta" }));
  // As de hoje não reabrem sozinhas; sem isto o pedido da cliente sumiria junto com a conta.
  await tryTo("reabrir", async () => {
    const left = await supabaseRest<{ request_id: string }[]>(`jobs?owner=eq.${id}&request_id=not.is.null&date=gte.${today}&status=eq.falta&select=request_id`);
    if (!left.length) return;
    const requests = await supabaseRest<BookedRequest[]>(`booking_requests?id=in.(${left.map((item) => item.request_id).join(",")})&owner=eq.${id}&status=eq.aceito&select=id,date,start_time,end_time`);
    for (const item of requests) await rpc("reopen_request", { p_id: item.id, p_date: item.date, p_start: item.start_time, p_end: item.end_time, p_left_by: id });
  });
}

/** A cliente sai: cancela o que está marcado e apaga nome, telefone, endereço e recados dos pedidos antigos. */
async function forgetClient(id: string, email: string | null | undefined): Promise<void> {
  await endFixed(`client_user=eq.${id}`, "cliente");
  const requests = await supabaseRest<{ id: string; status: string }[]>(`booking_requests?client_user=eq.${id}&select=id,status`);
  const slices: string[] = [];
  for (let i = 0; i < requests.length; i += 80) slices.push(requests.slice(i, i + 80).map((item) => item.id).join(","));
  const today = todaySaoPaulo();
  for (const ids of slices) {
    await tryTo("cancelar pedidos", async () => {
      await patch(`booking_requests?id=in.(${ids})&status=eq.aberto`, { status: "cancelado" });
      await patch(`bids?request_id=in.(${ids})&status=eq.ativo`, { status: "perdeu" });
    });
    await tryTo("cancelar faxinas", () => patch(`jobs?request_id=in.(${ids})&date=gte.${today}&status=in.(esperando,confirmada)&arrived_at=is.null`, { status: "cancelada" }));
    await tryTo("fechar pedidos", () => patch(`booking_requests?id=in.(${ids})&date=gte.${today}&status=eq.aceito`, { status: "cancelado" }));
    await patch(`jobs?request_id=in.(${ids})`, { client_phone: "", address: "", notes: "", receiver_name: "", receiver_phone: "" });
    await patch(`booking_requests?id=in.(${ids})`, { name: "Cliente", phone: "0000000000", address: "", notes: "", receiver_name: "", receiver_phone: "", contact_state: null, contact_deadline: null });
    await patch(`reviews?request_id=in.(${ids})`, { name: "Cliente" });
    await remove(`client_reviews?request_id=in.(${ids})`);
    await remove(`push_watch?request_id=in.(${ids})`);
    await remove(`request_contacts?request_id=in.(${ids})`);
  }
  // Os bloqueios que ela fez somem. As denúncias que fez ficam sem o nome; as feitas sobre ela, por 1 ano.
  for (const ids of slices) await remove(`person_blocks?by_side=eq.cliente&request_id=in.(${ids})`);
  await remove(`person_blocks?by_side=eq.cliente&client_user=eq.${id}`);
  for (const ids of slices) await patch(`person_reports?reporter_side=eq.cliente&request_id=in.(${ids})`, FORGOTTEN);
  await patch(`person_reports?reporter_key=eq.conta:${id}`, FORGOTTEN);
  await patch(`fixed_plans?client_user=eq.${id}`, { name: "Cliente", phone: "0000000000", address: "", notes: "" });
  if (email) await remove(`email_outbox?to_email=eq.${encodeURIComponent(email)}&status=eq.enviado`);
}

export async function deleteAccount(request: Request): Promise<Response> {
  if (!env.serviceKey) return fail("Exclusão ainda não configurada. Fale com o suporte.", 503);
  const user = await getUser(request);
  if (!user) return fail("Entre na sua conta de novo.", 401);
  try {
    const profile = await findProfile(`id=eq.${user.id}`);
    if (profile?.stripe_subscription_id && env.stripeKey) {
      await stripe(`/subscriptions/${profile.stripe_subscription_id}`, undefined, "DELETE").catch((error) => console.warn("[conta] assinatura", error));
    }
    if (env.stripeKey) await stopBusiness(user.id);
    if (profile) await releaseJobs(user.id);
    await patch(`person_reports?reporter_key=eq.pro:${user.id}`, FORGOTTEN);
    await forgetClient(user.id, user.email);
    // Apagar o usuário apaga em cascata perfil, clientes, agenda, pedidos e avaliações.
    await deleteAuthUser(user.id);
    await tryTo("fotos de perfil", sweepProfilePhotos);
    return json({ ok: true });
  } catch (error) {
    console.error("[conta]", error);
    return fail("Não conseguimos excluir agora. Tente de novo ou fale com o suporte.", 502);
  }
}
