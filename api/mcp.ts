// MCP: a porta por onde a IA que atende o WhatsApp usa o Lustrei. Endereço público: https://lustrei.com.br/mcp
// Autorização: "Authorization: Bearer <chave>" (criada no painel, em Ajustes). O banco guarda só o resumo da chave.
// Quem está falando: cabeçalho "X-Lustrei-Whatsapp", preenchido pelo sistema do WhatsApp, nunca pela IA.
import { createHash, createHmac } from "node:crypto";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { handleLeads, leadsPath } from "./_leads.js";
import { env, json, siteUrl, supabaseRest } from "./_lib.js";
import { buildServer, whatsappNumber } from "./_mcp.js";

function keyOf(request: Request): string {
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization")?.trim() ?? "")?.[1];
  return bearer ?? request.headers.get("x-api-key")?.trim() ?? "";
}

const onlyPost = () => new Response(JSON.stringify({ error: "Este endereço é para programas de IA (MCP). Use POST." }), { status: 405, headers: { "Content-Type": "application/json; charset=utf-8", Allow: "POST" } });

/** /api/leads divide esta rota: a Vercel limita a 12. */
const leadsOr = (other: (request: Request) => Response | Promise<Response>) => (request: Request): Response | Promise<Response> => {
  const path = leadsPath(request);
  return path === null ? other(request) : handleLeads(request, path);
};
export const GET = leadsOr(onlyPost);
export const DELETE = leadsOr(onlyPost);
export const PATCH = leadsOr(onlyPost);
export const POST = leadsOr(serveMcp);

async function serveMcp(request: Request): Promise<Response> {
  if (!env.serviceKey) return json({ error: "sem_configuracao" }, 503);
  const key = keyOf(request);
  const refused = () => new Response(JSON.stringify({ error: "Chave errada ou desligada. Confira no painel do Lustrei, em Ajustes." }), { status: 401, headers: { "Content-Type": "application/json; charset=utf-8", "WWW-Authenticate": 'Bearer realm="Lustrei"' } });
  if (!/^lus_[A-Za-z0-9_-]{40,60}$/.test(key)) return refused();
  const hash = createHash("sha256").update(key).digest("hex");
  try {
    if (!(await supabaseRest<boolean>("rpc/mcp_check", { method: "POST", body: JSON.stringify({ p_hash: hash }) }))) return refused();
  } catch (error) {
    console.error("[mcp] chave", error instanceof Error ? error.message.slice(0, 200) : "erro");
    return json({ error: "Fora do ar agora. Tente de novo em instantes." }, 503);
  }
  const phone = whatsappNumber(request.headers.get("x-lustrei-whatsapp"));
  const person = phone ? createHmac("sha256", `mcp:${env.serviceKey}`).update(phone).digest("hex").slice(0, 32) : "";
  const handler = createMcpHandler(() => buildServer({ hash, phone, person, base: siteUrl(request) }), {
    maxRequestBodySize: 100_000,
    // Sem canal de avisos: ele ficaria aberto até o limite da Vercel, sem nunca avisar nada.
    maxSubscriptions: 0,
    onerror: (error) => console.error("[mcp]", error.message.slice(0, 200)),
  });
  return handler.fetch(request);
}
