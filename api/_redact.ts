// Tira telefone, e-mail, documento, CEP, endereço e nomes de um texto antes de ele ir para a inteligência artificial.
// Roda no aparelho (antes de enviar) e de novo na rota /api/pedido-ia. Sem importar nada.

export interface CleanText {
  /** O texto sem os dados pessoais, com marcas como [telefone] no lugar. */
  text: string;
  phone: string;
  email: string;
  cep: string;
  street: string;
  /** Quem escreve na conversa ou se apresentou, para preencher o nome no aparelho. */
  names: string[];
}

const LETTER = "A-Za-zÀ-ÖØ-öø-ÿ";
const UPPER = "A-ZÀ-ÖØ-Þ";
const PROPER = `[${UPPER}][${LETTER}'’-]+`;
const FULL_NAME = `${PROPER}(?:\\s+(?:d[aeo]s?\\s+)?${PROPER}){0,4}`;

// "[10:32, 24/12/2026] Maria: oi" e "24/12/2026 10:32 - Maria: oi", como o WhatsApp copia.
const CHAT_LINE = /^[\u200e\u200f\s]*\[?((?:\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)?,?\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp]\.?[Mm]\.?)?,?\s*(?:\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)?)\]?\s*[-–]?\s*([^:\n]{1,60}):\s?/;
const EMAIL = /[^\s@<>,;:()]+@[^\s@<>,;:()]+\.[^\s@<>,;:()]{2,}/g;
const CPF = /\b\d{3}\.?\d{3}\.?\d{3}[-\s]?\d{2}\b(?!\d)/g;
const CPF_MARK = /\b(?:cpf|rg|cnpj)\b[\s:nº°.]*[\d.\/-]{6,}[xX]?/gi;
const PHONE = /(?:\+?\s?55[\s.-]?)?\(?\b0?\d{2}\)?[\s.-]?(?:9[\s.-]?)?\d{4}[\s.-]?\d{4}\b/g;
const SHORT_PHONE = /\b9?\d{4}[\s.-]\d{4}\b/g;
const LONG_NUMBER = /\b\d{8,}\b/g;
const CEP = /\b\d{5}-?\d{3}\b/g;
const STREET = new RegExp(
  `\\b(?:(?:[Rr]ua|[Aa]venida|[Aa]v|[Aa]lameda|[Tt]ravessa|[Tt]v|[Pp]raça|[Ee]strada|[Rr]odovia|[Ll]argo|[Vv]iela)\\b\\.?|(?:R|Al)\\.)\\s+` +
    `(?!(?:é|está|muito|sem|bem)\\s)(?:(?!\\s(?:em|no|na|nos|nas|perto|e|com|para|pra|preciso|quero|queria|dia|tenho|moro|próximo|proximo)\\s)[^,\\n.;:\\d]){2,50}` +
    `(?:\\s*,?\\s*(?:n(?:úmero|umero|º|°|o)?\\.?\\s*)?\\d{1,6}\\b(?!\\s*(?:quarto|dorm|su[ií]te|banh|c[oô]mod|sala|h\\b|hora)))?`,
  "g",
);
const UNIT = /\b(?:apartamento|apto|ap|bloco|bl|torre)\b\.?\s*(?:n[º°.]?\s*)?(?:\d{1,5}[A-Za-z]?|[A-Z])\b(?!\s*(?:quarto|dorm|su[ií]te|banh|c[oô]mod|sala))/gi;
const SAYS_NAME_LOW = new RegExp(`((?:[Mm]e chamo|[Mm]eu nome [ée]|[Nn]ome\\s*:)\\s+)([${LETTER}]{2,20})`, "g");
const SAYS_NAME = new RegExp(`((?:[Mm]e chamo|[Mm]eu nome [ée]|[Aa]qui [ée](?: [ao])?|[Ss]ou [ao]|[Nn]ome\\s*:|[Ff]alar com(?: [ao])?)\\s+)(${FULL_NAME})`, "g");

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** known: nomes que o formulário já sabe (o da cliente, por exemplo). */
export function cleanText(source: string, known: string[] = []): CleanText {
  const found: CleanText = { text: "", phone: "", email: "", cep: "", street: "", names: [] };
  const people: string[] = [];
  let text = source
    .replace(/\r/g, "")
    .split("\n")
    .map((line) =>
      line.replace(CHAT_LINE, (_all, when: string, who: string) => {
        const name = who.trim();
        if (!people.includes(name)) people.push(name);
        // Contato sem nome salvo: o WhatsApp mostra o número.
        const digits = name.replace(/\D/g, "").replace(/^55(?=\d{11}$)/, "");
        if (digits.length === 11 && digits[2] === "9") found.phone ||= digits;
        const day = /\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/.exec(when)?.[0];
        return `${day ? `[${day}] ` : ""}Pessoa ${people.indexOf(name) + 1}: `;
      }),
    )
    .join("\n");

  text = text.replace(EMAIL, (value) => {
    found.email ||= value.replace(/[.,;]+$/, "").toLowerCase();
    return "[e-mail]";
  });
  text = text.replace(CPF_MARK, "[documento]");
  text = text.replace(PHONE, (value) => {
    const digits = value.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "").replace(/^0/, "");
    if (digits.length === 11 && digits[2] !== "9") return "[documento]";
    if (digits.length === 11) found.phone ||= digits;
    return "[telefone]";
  });
  text = text.replace(CPF, "[documento]");
  text = text.replace(CEP, (value) => {
    found.cep ||= value.replace(/\D/g, "");
    return "[CEP]";
  });
  text = text.replace(SHORT_PHONE, "[telefone]").replace(LONG_NUMBER, "[número]");
  let unit = "";
  text = text.replace(STREET, (value) => {
    found.street ||= value.trim();
    return "[endereço]";
  });
  text = text.replace(UNIT, (value) => {
    unit ||= value.trim();
    return "[endereço]";
  });
  if (found.street && unit) found.street = `${found.street}, ${unit}`;
  text = text.replace(SAYS_NAME, (_all, before: string, name: string) => {
    if (!found.names.includes(name)) found.names.push(name);
    return `${before}[nome]`;
  });
  text = text.replace(SAYS_NAME_LOW, (_all, before: string, name: string) => {
    const proper = name.charAt(0).toUpperCase() + name.slice(1);
    if (!found.names.includes(proper)) found.names.push(proper);
    return `${before}[nome]`;
  });
  // Quem escreve na conversa também é nome de gente (não número nem o próprio Lustrei).
  for (const person of people) if (!/lustrei/i.test(person) && new RegExp(`[${LETTER}]`).test(person) && !found.names.includes(person)) found.names.push(person);
  const parts = [...found.names, ...known]
    .flatMap((name) => name.split(/[\s~]+/))
    .map((part) => part.replace(new RegExp(`[^${LETTER}'’-]`, "g"), ""))
    .filter((part) => part.length >= 3 && new RegExp(`^[${UPPER}]`).test(part) && !/^(das|dos|santa|santo|são|casa|cliente|diarista)$/i.test(part));
  for (const part of new Set(parts)) text = text.replace(new RegExp(`(?<![${LETTER}])(?<!(?:Vila|Jardim|Parque|Santa|Santo|São|Alto|Cidade|Bairro) (?:da |do |de )?)${escape(part)}(?![${LETTER}])`, "gi"), "[nome]");
  found.text = text.replace(/(\[endereço\][\s,.-]*){2,}/g, "[endereço] ").trim();
  return found;
}
