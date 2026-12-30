// Bairro escrito do jeito dela: abreviado, com erro de digitação ou pela metade. Aqui ele vira os bairros da lista que podem ser.
import type { Hood } from "./places";

export const placeKey = (value: string): string =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

const SHORT: Record<string, string> = { jd: "jardim", jdm: "jardim", jard: "jardim", vl: "vila", v: "vila", vla: "vila", pq: "parque", pque: "parque", prq: "parque", cid: "cidade", ch: "chacara", s: "sao", sto: "santo", sta: "santa", freg: "freguesia" };
const GENERIC = /^(bairro|jardim|vila|parque|cidade|chacara|conjunto|alto|sao|santo|santa)( d[aeo]s?)? /;

/** "Jd. Ângela - SP" vira "jardim angela". */
export function fullKey(text: string): string {
  return placeKey(text.split(/[,(/]| - /)[0] ?? "")
    .replace(/[.'’]/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => SHORT[word] ?? word)
    .join(" ")
    .replace(/^bairro (d[aeo] )?/, "")
    // "Moema SP" é Moema, mas Jardim São Paulo é um bairro.
    .replace(/^(?!jardim sao paulo$)(.+) (sao paulo|sp)$/, "$1");
}

const namesOf = (hood: Hood): string[] => [hood.name, ...hood.aliases].map(fullKey);

/** Trocas, faltas e sobras de letra. Vizinhas invertidas contam uma só. */
function distance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, rows[i - 2]![j - 2]! + 1);
      rows[i]![j] = best;
    }
  }
  return rows[a.length]![b.length]!;
}

function ranked(list: Hood[], limit: number, score: (hood: Hood) => number): Hood[] {
  return list
    .map((hood) => ({ hood, rank: score(hood) }))
    .filter((item) => item.rank < 9)
    .sort((a, b) => a.rank - b.rank || a.hood.name.localeCompare(b.hood.name, "pt-BR"))
    .slice(0, limit)
    .map((item) => item.hood);
}

/** Os bairros que podem ser, do mais provável ao menos. Vazio: nada parecido. */
export function guessHoods(list: Hood[], text: string, limit = 6): Hood[] {
  const key = fullKey(text);
  if (key.length < 2) return [];
  const inside = (part: string) => ranked(list, limit, (hood) => {
    const [name = "", ...others] = namesOf(hood);
    if (name === part || others.includes(part)) return 0;
    if (name.startsWith(part)) return 1;
    if (name.includes(` ${part}`)) return 2;
    if (others.some((alias) => alias.startsWith(part) || alias.includes(` ${part}`))) return 3;
    return part.length >= 4 && namesOf(hood).some((item) => item.includes(part)) ? 4 : 9;
  });
  const direct = inside(key);
  if (direct.length > 0) return direct;
  const core = key.replace(GENERIC, "");
  if (core !== key && core.length >= 4) {
    const byCore = inside(core);
    if (byCore.length > 0) return byCore;
  }
  if (key.length < 4) return [];
  return ranked(list, limit, (hood) => {
    const best = Math.min(...namesOf(hood).map((name) => distance(key, name)));
    return best <= (key.length <= 5 ? 1 : key.length <= 9 ? 2 : 3) ? best : 9;
  });
}

/** Só quando não há dúvida: o nome, um apelido ou o começo de um único bairro. */
export function sureHood(list: Hood[], text: string): Hood | null {
  const key = fullKey(text);
  if (key.length < 2) return null;
  const same = list.filter((hood) => namesOf(hood).includes(key));
  if (same.length > 0) return same.length === 1 ? same[0]! : null;
  const starts = list.filter((hood) => namesOf(hood).some((name) => name.startsWith(key)));
  return key.length >= 4 && starts.length === 1 ? starts[0]! : null;
}

/** O apelido que combinou, para mostrar por que este bairro apareceu. */
export function matchedAlias(hood: Hood, text: string): string {
  const key = fullKey(text);
  if (key.length < 2 || fullKey(hood.name).includes(key)) return "";
  return hood.aliases.find((alias) => fullKey(alias).includes(key)) ?? "";
}
