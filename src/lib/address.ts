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

// ---------- Rua, número e complemento em campos separados (guardados num texto só) ----------

export interface AddressParts {
  street: string;
  number: string;
  complement: string;
}

export const NO_HOUSE_NUMBER = "s/n";
const STREET_THEN_NUMBER = /^(\S+\s+.+?)\s+(\d+[a-z]?|s\/n)(?=[\s,-]|$)(?!\s+de\s)[\s-]*(.*)$/i;
const STARTS_WITH_NUMBER = /^(?:n[ºo°.]+\s*)?(\d+[a-z]?|s\/n)(?=[\s-]|$)[\s-]*(.*)$/i;

/** "Rua Alvorada, 750, apto 3" em partes. O que não der para separar fica na rua. */
export function splitAddress(value: string): AddressParts {
  const pieces = value.split(",").map((piece) => piece.replace(/\s+/g, " ").trim());
  const [street = "", second = "", ...rest] = pieces;
  const tail = (...items: string[]) => items.filter(Boolean).join(", ");
  const number = STARTS_WITH_NUMBER.exec(second);
  if (number) return { street, number: number[1]!, complement: tail(number[2]!, ...rest) };
  const inside = STREET_THEN_NUMBER.exec(street);
  if (inside) return { street: inside[1]!, number: inside[2]!, complement: tail(inside[3]!, second, ...rest) };
  return { street, number: "", complement: tail(second, ...rest) };
}

export function joinAddress({ street, number, complement }: AddressParts): string {
  return cleanAddress([street.replace(/,/g, " "), number.replace(/,/g, " "), complement].map((part) => part.replace(/\s+/g, " ").trim()).filter(Boolean).join(", "));
}

/** O que falta nos campos. Em apartamento, o complemento também é preciso: sem ele, a diarista não passa da portaria. */
export function addressFormProblem(value: string, flat = false): string {
  const parts = splitAddress(value);
  if (!/[a-zà-ú]{2}/i.test(parts.street)) return "Escreva a rua.";
  if (!parts.number) return "Escreva o número. Se não tiver, toque em “Sem número”.";
  if (flat && !/[\da-zà-ú]/i.test(parts.complement.replace(/(^|\s)(apartamento|apto|apt|ap|bloco|bl)(?=[\s.]|$)\.?/gi, " "))) return "Escreva o apartamento e o bloco.";
  return addressProblem(value);
}
