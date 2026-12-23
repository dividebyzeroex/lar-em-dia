// Garantia do primeiro mês: roda todo dia (cron da Vercel).
// Se no primeiro mês pago nenhum pedido chegou para a diarista, devolve a mensalidade no Stripe.
// Pode rodar quantas vezes for: cada garantia é resolvida uma vez só.
import { env, fail, json, stripe, supabaseRest, updateProfile } from "./_lib.js";

interface Due {
  id: string;
  invoice: string | null;
  requests: number;
}

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) return fail("sem acesso", 401);
  if (!env.serviceKey || !env.stripeKey) return fail("não configurado", 503);

  const due = await supabaseRest<Due[]>("rpc/guarantees_due", { method: "POST", body: "{}" });
  const result = { conferidas: due.length, devolvidas: 0, com_pedido: 0, erros: 0 };
  for (const item of due) {
    const done = new Date().toISOString();
    if (item.requests > 0 || !item.invoice) {
      await updateProfile(item.id, { guarantee_status: "recebeu_pedido", guarantee_done_at: done });
      result.com_pedido += 1;
      continue;
    }
    try {
      // Cartão: guardamos a fatura (in_…). Pix: o pagamento (pi_…).
      let target: { charge: string } | { payment_intent: string };
      if (item.invoice.startsWith("pi_")) target = { payment_intent: item.invoice };
      else {
        const invoice = await stripe<{ charge: string | null; amount_paid: number }>(`/invoices/${item.invoice}`, undefined, "GET");
        if (!invoice.charge || invoice.amount_paid <= 0) throw new Error("fatura sem cobrança");
        target = { charge: invoice.charge };
      }
      await stripe("/refunds", {
        ...target,
        reason: "requested_by_customer",
        metadata: { motivo: "garantia_primeiro_mes", profile_id: item.id },
      });
      await updateProfile(item.id, { guarantee_status: "devolvido", guarantee_done_at: done });
      result.devolvidas += 1;
    } catch (error) {
      // Já devolvido antes (ex.: aviso repetido) conta como feito.
      const message = error instanceof Error ? error.message : String(error);
      const already = /already been refunded/i.test(message);
      await updateProfile(item.id, { guarantee_status: already ? "devolvido" : "erro", guarantee_done_at: done });
      if (already) result.devolvidas += 1;
      else {
        result.erros += 1;
        console.error("[garantia]", item.id, message);
        // Tenta de novo amanhã; avisa a equipe uma vez para resolver no Stripe se precisar.
        await supabaseRest("rpc/enqueue_email", {
          method: "POST",
          body: JSON.stringify({ p_kind: "admin_garantia_erro", p_ref: item.id, p_email: "contato@lustrei.com.br", p_data: { id: item.id, motivo: message.slice(0, 200) } }),
        }).catch((failure) => console.error("[garantia] aviso", failure));
      }
    }
  }
  return json(result);
}
