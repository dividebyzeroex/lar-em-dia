// E-mail personalizado enviado pelo painel (contato@lustrei.com.br, pela Hostinger).
import { createHmac, timingSafeEqual } from "node:crypto";
import { env, fail, getUser, json, supabaseRest } from "./_lib.js";
import { mailTransport, renderMail, SITE, SMTP_PASSWORD, SMTP_USER } from "./_mail.js";
const BATCH = 25;

type Audience = "clientes" | "diaristas" | "teste" | "um";
interface Person {
  email: string;
  nome: string;
}

function optoutToken(email: string): string {
  return createHmac("sha256", `optout:${env.serviceKey}`).update(email.toLowerCase()).digest("base64url").slice(0, 32);
}

function validToken(email: string, token: string): boolean {
  const expected = Buffer.from(optoutToken(email));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

function firstName(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? "";
}

function personalize(text: string, person: Person): string {
  const first = firstName(person.nome);
  return text
    .replace(/\{primeiro_nome\}/gi, first || "tudo bem")
    .replace(/\{nome\}/gi, person.nome.trim() || first || "tudo bem");
}

function render(subject: string, body: string, unsubscribe: string): { html: string; text: string } {
  const paragraphs = body.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  const mail = renderMail(
    { subject, title: paragraphs[0] ?? subject, paragraphs: paragraphs.slice(1) },
    `Você recebeu este e-mail porque tem conta no Lustrei. <a href="${unsubscribe}" style="color:#8a8077">Não quero mais receber e-mails</a>.`,
  );
  return { html: mail.html, text: `${mail.text}\n\nNão quer mais receber? ${unsubscribe}` };
}

async function isAdmin(email: string | undefined): Promise<boolean> {
  if (!email) return false;
  const rows = await supabaseRest<{ email: string }[]>(`admins?select=email&email=eq.${encodeURIComponent(email.toLowerCase())}`);
  return rows.length > 0;
}

async function audience(kind: "clientes" | "diaristas"): Promise<Person[]> {
  return supabaseRest<Person[]>("rpc/email_audience", { method: "POST", body: JSON.stringify({ p_audience: kind }) });
}

async function optedOut(email: string): Promise<boolean> {
  const rows = await supabaseRest<{ email: string }[]>(`email_optout?select=email&email=eq.${encodeURIComponent(email)}`);
  return rows.length > 0;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Saída da lista pelo link do rodapé. */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const email = (url.searchParams.get("sair") ?? "").trim().toLowerCase();
  const token = url.searchParams.get("t") ?? "";
  const page = (title: string, text: string, status = 200) =>
    new Response(
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font-family:Arial,sans-serif;background:#f6f1ea;margin:0;padding:40px 16px"><div style="max-width:480px;margin:auto;background:#fff;border-radius:16px;padding:28px"><h1 style="font-size:24px;color:#1f6f5c;margin:0 0 12px">${title}</h1><p style="font-size:18px;line-height:1.5;color:#2b2622">${text}</p><p><a href="${SITE}" style="color:#1f6f5c;font-size:17px">Voltar ao Lustrei</a></p></div></body></html>`,
      { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
    );
  if (!EMAIL_RE.test(email) || !validToken(email, token)) return page("Link inválido", "Este link não está certo. Se quiser sair da lista, responda qualquer e-mail nosso.", 400);
  try {
    await supabaseRest("email_optout", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates" },
      body: JSON.stringify({ email }),
    });
  } catch (error) {
    console.error("[email] optout", error);
    return page("Não deu certo", "Tente de novo daqui a pouco.", 502);
  }
  return page("Pronto", "Você não vai mais receber nossos e-mails de novidades.");
}

interface SendBody {
  audience?: Audience;
  to?: string;
  subject?: string;
  body?: string;
  offset?: number;
  count?: boolean;
}

/** Envio pelo painel, em lotes: o painel chama de novo com o offset seguinte até terminar. */
export async function POST(request: Request): Promise<Response> {
  // Saída em um clique pelo próprio app de e-mail (List-Unsubscribe-Post).
  if (new URL(request.url).searchParams.has("sair")) return GET(request);
  if (!env.serviceKey) return fail("Envio ainda não configurado.", 503);
  const user = await getUser(request);
  if (!user) return fail("Entre na sua conta de novo.", 401);
  if (!(await isAdmin(user.email))) return fail("Só administradores.", 403);

  let input: SendBody;
  try {
    input = (await request.json()) as SendBody;
  } catch {
    return fail("Pedido inválido.");
  }
  const kind = input.audience;
  if (kind !== "clientes" && kind !== "diaristas" && kind !== "teste" && kind !== "um") return fail("Escolha para quem enviar.");

  let people: Person[];
  if (kind === "teste") {
    people = [{ email: user.email!.toLowerCase(), nome: "Teste" }];
  } else if (kind === "um") {
    const to = (input.to ?? "").trim().toLowerCase();
    if (!EMAIL_RE.test(to)) return fail("Digite um e-mail válido.");
    if (await optedOut(to)) return fail("Essa pessoa pediu para não receber e-mails.");
    people = [{ email: to, nome: "" }];
  } else {
    people = await audience(kind);
  }
  if (input.count) return json({ total: people.length });

  const subject = (input.subject ?? "").trim();
  const body = (input.body ?? "").trim();
  if (subject.length < 3 || subject.length > 150) return fail("Escreva um assunto (até 150 letras).");
  if (body.length < 10 || body.length > 10000) return fail("Escreva a mensagem.");
  if (!SMTP_PASSWORD) return fail("A senha do e-mail ainda não foi configurada na Vercel.", 503);

  const offset = Math.max(0, Math.floor(Number(input.offset) || 0));
  const batch = people.slice(offset, offset + BATCH);
  const transport = mailTransport();

  let sent = 0;
  const failed: string[] = [];
  for (const person of batch) {
    const unsubscribe = `${SITE}/api/email?sair=${encodeURIComponent(person.email)}&t=${optoutToken(person.email)}`;
    const finalSubject = personalize(subject, person);
    const mail = render(finalSubject, personalize(body, person), unsubscribe);
    try {
      await transport.sendMail({
        from: { name: "Lustrei", address: SMTP_USER },
        to: person.email,
        subject: finalSubject,
        text: mail.text,
        html: mail.html,
        headers: {
          "List-Unsubscribe": `<${unsubscribe}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      });
      sent += 1;
    } catch (error) {
      console.error("[email] envio", person.email, error);
      failed.push(person.email);
    }
  }
  transport.close();
  const next = offset + batch.length;
  return json({ total: people.length, sent, failed, next: next < people.length ? next : null });
}
