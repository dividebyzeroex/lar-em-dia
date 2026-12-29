// Trocar o e-mail ou o celular de entrada, sempre com o PIN atual.
// E-mail novo: código mandado para ele. Celular novo: a equipe confirma a mensagem que chega desse WhatsApp.
import { createHmac, randomInt } from "node:crypto";
import { type AuthUser, AuthAdminError, authAdmin, env, fail, findProfile, isAdmin, json, onlyDigits, stripe, supabaseRest } from "./_lib.js";
import { Mailer, SMTP_PASSWORD, escapeHtml, renderMail, type MailContent } from "./_mail.js";

const PHONE_DOMAIN = "@lustrei.local";
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

const ERRORS: Record<string, [string, number]> = {
  pin: ["PIN errado. Confira os 6 números.", 409],
  espere: ["Muitas tentativas com o PIN errado. Espere 1 hora e tente de novo.", 429],
  igual: ["Você já entra com esse.", 409],
  ja_usado: ["Esse e-mail ou celular já entra em outra conta. Use outro ou fale com o suporte.", 409],
  limite: ["Você já pediu muitas trocas hoje. Tente amanhã ou fale com o suporte.", 429],
  equipe: ["Esta conta é da equipe. O login dela não muda por aqui.", 409],
  codigo: ["Código errado. Confira os 6 números do e-mail.", 409],
  expirou: ["Esse código não vale mais. Comece a troca de novo.", 410],
  sem_conta: ["Não encontramos a conta.", 404],
  sem_acesso: ["Sem acesso.", 403],
};

type Kind = "email" | "celular";
interface Change {
  id?: string;
  user?: string;
  novo?: string;
  antigo?: string;
  erro?: string;
}

const rpc = <T = Change>(name: string, params: Record<string, unknown>) => supabaseRest<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(params) });
const refuse = (code: string) => fail(...(ERRORS[code] ?? (["Não deu certo agora. Tente de novo em instantes.", 502] as [string, number])));
const isPhone = (login: string) => login.endsWith(PHONE_DOMAIN);
const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
const digest = (user: string, code: string) => createHmac("sha256", `login:${env.serviceKey}`).update(`${user}:${code}`).digest("hex");

/** O que a pessoa digitou vira o login. Celular só de verdade: DDD e 9 na frente. */
export function readLogin(text: string): { kind: Kind; login: string } | null {
  const value = text.trim().toLowerCase();
  if (value.includes("@")) return value.length <= 200 && EMAIL.test(value) && !isPhone(value) ? { kind: "email", login: value } : null;
  if (/[a-z]/.test(value)) return null;
  let digits = onlyDigits(value);
  if (digits.length === 13 && digits.startsWith("55")) digits = digits.slice(2);
  return /^[1-9][1-9]9\d{8}$/.test(digits) ? { kind: "celular", login: `${digits}${PHONE_DOMAIN}` } : null;
}

async function mail(to: string, content: MailContent, why: string): Promise<void> {
  if (!SMTP_PASSWORD) throw new Error("e-mail sem configuração");
  const mailer = new Mailer();
  try {
    await mailer.send({ to, subject: content.subject, ...renderMail(content, escapeHtml(why)) });
  } finally {
    await mailer.close();
  }
}

async function tryTo(what: string, action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
  } catch (error) {
    console.warn(`[login] ${what}`, error);
  }
}

/** Muda o login de verdade, avisa o e-mail antigo e leva o e-mail novo para as cobranças. */
async function apply(id: string, change: Change, admin: string | null): Promise<Response> {
  const { user, novo, antigo } = change as Required<Change>;
  try {
    await authAdmin(`users/${encodeURIComponent(user)}`, { method: "PUT", body: JSON.stringify({ email: novo, email_confirm: true }) });
  } catch (error) {
    if (error instanceof AuthAdminError && /exists/.test(error.code)) return refuse("ja_usado");
    throw error;
  }
  await rpc("login_change_done", { p_id: id, p_admin: admin });
  if (!isPhone(antigo)) {
    await tryTo("aviso ao antigo", () =>
      mail(
        antigo,
        {
          subject: "O login da sua conta mudou",
          title: "O login da sua conta mudou",
          paragraphs: [
            `Sua conta no Lustrei não entra mais com este e-mail. Agora entra com ${isPhone(novo) ? `o celular terminado em ${novo.split("@")[0]!.slice(-4)}` : "outro e-mail"}.`,
            "Se foi você, está tudo certo. Se não foi, fale com o suporte agora mesmo.",
          ],
          button: { label: "Não fui eu", url: "https://wa.me/5511926774981?text=" + encodeURIComponent("Oi! O login da minha conta no Lustrei mudou e não fui eu.") },
        },
        "Você recebeu este aviso porque a sua conta no Lustrei usava este e-mail.",
      ),
    );
  }
  if (env.stripeKey && !isPhone(novo)) {
    await tryTo("cobranças", async () => {
      const profile = await findProfile(`id=eq.${user}`);
      if (profile?.stripe_customer_id) await stripe(`/customers/${profile.stripe_customer_id}`, { email: novo });
    });
  }
  return json({ ok: true, login: novo });
}

export async function changeLogin(user: AuthUser, body: Record<string, unknown>): Promise<Response> {
  const text = (key: string) => (typeof body[key] === "string" ? (body[key] as string) : "");
  const uuid = (key: string) => (/^[0-9a-f-]{36}$/.test(text(key)) ? text(key) : null);
  const action = text("acao");
  try {
    if (action === "pedir") {
      const wanted = readLogin(text("novo"));
      if (!wanted) return fail("Confira o e-mail, ou o celular com DDD.");
      if (!/^\d{6}$/.test(text("pin"))) return refuse("pin");
      const code = newCode();
      const started = await rpc("login_change_start", { p_user: user.id, p_pin: text("pin"), p_kind: wanted.kind, p_new: wanted.login, p_hash: digest(user.id, code), p_code: code });
      if (started.erro) return refuse(started.erro);
      if (wanted.kind === "celular") return json({ id: started.id, kind: wanted.kind, login: wanted.login, code });
      try {
        await mail(
          wanted.login,
          {
            subject: `${code} é o seu código do Lustrei`,
            preview: "Use para confirmar o seu novo e-mail de entrada.",
            title: "Confirme o seu novo e-mail",
            paragraphs: ["Digite este código no app do Lustrei:", code, "Ele vale por 30 minutos. Não passe para ninguém: a nossa equipe nunca pede esse código."],
            after: ["Não pediu a troca? Pode ignorar este e-mail. Nada muda na sua conta."],
          },
          "Você recebeu este e-mail porque alguém pediu para usar este endereço no Lustrei.",
        );
      } catch (error) {
        console.error("[login] código", error);
        await tryTo("fechar", () => rpc("login_change_close", { p_by: user.id, p_id: started.id }));
        return fail("Não conseguimos mandar o código para esse e-mail. Confira o endereço e tente de novo.", 502);
      }
      return json({ id: started.id, kind: wanted.kind, login: wanted.login });
    }

    const id = uuid("id");
    if (action === "conferir" && id) {
      const checked = await rpc("login_change_check", { p_user: user.id, p_id: id, p_hash: digest(user.id, onlyDigits(text("codigo")).slice(0, 6)) });
      return checked.erro ? refuse(checked.erro) : await apply(id, checked, null);
    }
    if (action === "desistir" && id) {
      await rpc("login_change_close", { p_by: user.id, p_id: id });
      return json({ ok: true });
    }

    // Daqui para baixo, só a equipe.
    if (!(await isAdmin(user.id))) return refuse("sem_acesso");
    if (action === "confirmar" && id) {
      const approved = await rpc("login_change_approve", { p_admin: user.id, p_id: id });
      return approved.erro ? refuse(approved.erro) : await apply(id, approved, user.id);
    }
    const target = uuid("user");
    if (action === "trocar" && target) {
      const wanted = readLogin(text("novo"));
      if (!wanted) return fail("Confira o e-mail, ou o celular com DDD.");
      const forced = await rpc("login_change_force", { p_admin: user.id, p_user: target, p_kind: wanted.kind, p_new: wanted.login });
      return forced.erro ? refuse(forced.erro) : await apply(forced.id!, forced, user.id);
    }
    return fail("Pedido inválido.");
  } catch (error) {
    console.error("[login]", error);
    return fail("Não deu certo agora. Tente de novo em instantes.", 502);
  }
}
