// Login de quem não tem e-mail: a pessoa digita o celular e, por dentro, vira <celular>@lustrei.local.
// Esse endereço não existe de verdade: nunca mostre para a pessoa nem mande e-mail para ele.
import { publicOrigin } from "./host";
import { maskPhone, onlyDigits } from "./model";

const PHONE_DOMAIN = "@lustrei.local";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** E-mail ou celular digitado vira o e-mail de login. null quando não é nenhum dos dois. */
export function loginToEmail(text: string): string | null {
  const value = text.trim().toLowerCase();
  if (EMAIL_RE.test(value)) return value;
  if (/[@a-z]/.test(value)) return null;
  let digits = onlyDigits(value);
  if (digits.length > 11 && digits.startsWith("55")) digits = digits.slice(2);
  return digits.length === 10 || digits.length === 11 ? `${digits}${PHONE_DOMAIN}` : null;
}

export function isPhoneLogin(email: string | null | undefined): boolean {
  return Boolean(email?.toLowerCase().endsWith(PHONE_DOMAIN));
}

/** Como mostrar o login para a pessoa: o celular formatado ou o e-mail. */
export function loginLabel(email: string): string {
  return isPhoneLogin(email) ? maskPhone(email.split("@")[0]!) : email;
}

/** Link de entrar já com o login escrito. Vai depois do # para não passar pelo servidor. */
export function loginLink(email: string): string {
  return `${publicOrigin()}/entrar#${isPhoneLogin(email) ? email.split("@")[0] : encodeURIComponent(email)}`;
}

/** Texto de acesso da cliente cadastrada pelo painel. */
export function clientLoginText(email: string, pin: string): string {
  const phone = isPhoneLogin(email);
  const link = `${publicOrigin()}/minha-conta#${phone ? email.split("@")[0] : encodeURIComponent(email)}`;
  return `Entre aqui: ${link}\nUse ${phone ? "seu celular" : "seu e-mail"}, ${loginLabel(email)}, e o PIN ${pin}. Depois você escolhe um PIN só seu. Não passe o PIN para ninguém.`;
}

/** Login que veio no link (depois do #), pronto para o campo. */
export function loginFromHash(): string {
  if (typeof window === "undefined") return "";
  try {
    const email = loginToEmail(decodeURIComponent(window.location.hash.slice(1)));
    return email ? loginLabel(email) : "";
  } catch {
    return "";
  }
}
