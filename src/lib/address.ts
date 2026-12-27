// Endereço da faxina: precisa de rua e número para a diarista chegar.
// A mesma regra está no banco (função address_ok).

// Sem "lookbehind" nas expressões: iPhone antigo (iOS < 16.4) não abre a página com ele.
/** Números que não são o da casa: "7 de Abril", CEP, apartamento e bloco. */
const NOT_HOUSE_NUMBER = [/(^|[^\p{L}\d])\d{1,2}[ºo°]? de \p{L}+/giu, /(^|\D)\d{5}-?\d{3}(?!\d)/gu, /(^|[^\p{L}\d])(?:apto|apt|ap|apartamento|bloco|bl)[. ]*\d+/giu];
const NO_NUMBER = /(^|[^\p{L}\d])(?:s\/n|sn(?![\p{L}\d])|sem n)/iu;

export const cleanAddress = (value: string) => value.replace(/\s+/g, " ").trim().slice(0, 200);

/** O que falta no endereço, em palavras simples. Vazio quando está completo. */
export function addressProblem(value: string): string {
  const text = cleanAddress(value);
  if (text.length < 5 || !/[a-z].*[a-z].*[a-z]/i.test(text)) return "Escreva a rua e o número.";
  const rest = NOT_HOUSE_NUMBER.reduce((current, pattern) => current.replace(pattern, "$1 "), text);
  if (!/\d/.test(rest) && !NO_NUMBER.test(rest)) return "Falta o número da casa ou do prédio. Se não tiver, escreva s/n.";
  return "";
}

const SHORT: Record<string, string> = { dr: "doutor", dra: "doutora", sta: "santa", sto: "santo", s: "sao", gal: "general", cel: "coronel", mal: "marechal", pe: "padre", cap: "capitao" };
const SKIP = new Set(["rua", "r", "avenida", "av", "alameda", "al", "travessa", "tv", "praca", "pca", "largo", "estrada", "rodovia", "de", "da", "do", "das", "dos", "e"]);
const streetWords = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).map((word) => SHORT[word] ?? word).filter((word) => word && !SKIP.has(word));

/** Rua que veio do CEP: se o endereço escrito já é dessa rua, fica (com o número); se é de outra, troca. */
export function addressFromCep(current: string, street: string): string {
  if (!street) return current;
  const written = streetWords(current);
  const wanted = streetWords(street);
  const same = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)));
  return written.length > 0 && wanted.every((word) => written.some((other) => same(word, other))) ? current : `${street}, `;
}
