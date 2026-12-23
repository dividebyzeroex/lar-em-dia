// E-mail de quem pede faxina: confere o jeito e sugere a correção dos erros de digitação mais comuns.

const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/;

const PROVIDERS = ["gmail.com", "hotmail.com", "outlook.com", "outlook.com.br", "yahoo.com.br", "yahoo.com", "icloud.com", "live.com", "bol.com.br", "uol.com.br", "terra.com.br", "msn.com", "globo.com", "ig.com.br"];
/** Existem de verdade, embora pareçam erro. */
const REAL = new Set(["mail.com", "ymail.com", "email.com", "hotmail.com.br", "me.com", "gmx.com"]);
/** Terminações que não existem nesses provedores. */
const FIXED: Record<string, string> = { "gmail.com.br": "gmail.com", "gmail.com.com": "gmail.com", "icloud.com.br": "icloud.com" };

export const cleanEmail = (value: string): string => value.trim().toLowerCase();

export function emailProblem(value: string): string {
  const email = cleanEmail(value);
  if (!email) return "Escreva seu e-mail. É por ele que avisamos quando chegar orçamento.";
  if (!email.includes("@")) return "Falta o @ no e-mail.";
  return EMAIL_RE.test(email) && email.length <= 120 ? "" : "Confira o e-mail, por exemplo nome@gmail.com.";
}

/** Quantas letras de diferença (conta letras trocadas de lugar como uma). */
function distance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) rows[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, rows[i - 2]![j - 2]! + 1);
      rows[i]![j] = best;
    }
  return rows[a.length]![b.length]!;
}

/** "ana@gmial.com" vira "ana@gmail.com". Nulo quando parece certo. */
export function emailSuggestion(value: string): string | null {
  const email = cleanEmail(value);
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const user = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (domain.length < 4 || PROVIDERS.includes(domain) || REAL.has(domain)) return null;
  // "gmail" sozinho, sem o .com.
  const right = FIXED[domain] ?? PROVIDERS.find((item) => item.split(".")[0] === domain) ?? PROVIDERS.find((item) => distance(domain, item) === 1) ?? PROVIDERS.find((item) => item.length >= 9 && distance(domain, item) === 2);
  return right ? `${user}@${right}` : null;
}
