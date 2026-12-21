// Excluir a conta e todos os dados (direito previsto na LGPD).
import { asaas, deleteAuthUser, env, fail, findProfile, getUser, json } from "./_lib.js";

export async function DELETE(request: Request): Promise<Response> {
  if (!env.serviceKey) return fail("Exclusão ainda não configurada. Fale com o suporte.", 503);
  const user = await getUser(request);
  if (!user) return fail("Entre na sua conta de novo.", 401);
  try {
    const profile = await findProfile(`id=eq.${user.id}`);
    if (profile?.asaas_subscription_id && env.asaasKey) {
      await asaas(`/subscriptions/${profile.asaas_subscription_id}`, { method: "DELETE" }).catch((error) => console.warn("[conta] assinatura", error));
    }
    // Apagar o usuário apaga em cascata perfil, clientes, agenda, pedidos e avaliações.
    await deleteAuthUser(user.id);
    return json({ ok: true });
  } catch (error) {
    console.error("[conta]", error);
    return fail("Não conseguimos excluir agora. Tente de novo ou fale com o suporte.", 502);
  }
}
