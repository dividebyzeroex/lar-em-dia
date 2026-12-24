// PDF simples feito no próprio celular: texto em Helvetica, linhas e retângulos. Nada vai para fora.

const REGULAR = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

export type Rgb = [number, number, number];
export interface TextStyle {
  size?: number;
  bold?: boolean;
  color?: Rgb;
  align?: "left" | "right" | "center";
}

export const PAGE = { width: 595, height: 842 };

/** Só letras que a fonte do PDF tem (acentos do português entram; emoji sai). */
const clean = (text: string): string =>
  [...text.normalize("NFC").replace(/[\u2013\u2014]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s/g, " ")]
    .filter((char) => {
      const code = char.codePointAt(0)!;
      return (code >= 32 && code <= 126) || (code >= 160 && code <= 255);
    })
    .join("");

export function textWidth(text: string, size: number, bold = false): number {
  const table = bold ? BOLD : REGULAR;
  let total = 0;
  for (const char of clean(text)) {
    const base = char.normalize("NFD").charCodeAt(0);
    total += table[base - 32] ?? (char === "\u00b7" ? 278 : 556);
  }
  return (total * size) / 1000;
}

export function wrap(text: string, width: number, size: number, bold = false): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of clean(text).split(" ").filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, size, bold) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Corta com reticências o que não cabe na coluna. */
export function fit(text: string, width: number, size: number, bold = false): string {
  let value = clean(text);
  if (textWidth(value, size, bold) <= width) return value;
  while (value && textWidth(`${value}...`, size, bold) > width) value = value.slice(0, -1);
  return `${value.trimEnd()}...`;
}

const n = (value: number): string => String(Math.round(value * 100) / 100);
const fill = ([r, g, b]: Rgb): string => `${n(r / 255)} ${n(g / 255)} ${n(b / 255)} rg`;
const literal = (text: string): string => `(${clean(text).replace(/([\\()])/g, "\\$1")})`;

/** Medidas a partir do alto da página, como numa tela. */
export class Pdf {
  private pages: string[][] = [[]];

  get page(): number {
    return this.pages.length;
  }
  addPage(): void {
    this.pages.push([]);
  }
  /** Escreve em todas as páginas prontas (rodapé). */
  eachPage(draw: (page: number, total: number) => void): void {
    const all = this.pages;
    all.forEach((_, index) => {
      this.pages = all.slice(0, index + 1);
      draw(index + 1, all.length);
    });
    this.pages = all;
  }
  rect(x: number, y: number, width: number, height: number, color: Rgb): void {
    this.pages.at(-1)!.push(`${fill(color)} ${n(x)} ${n(PAGE.height - y - height)} ${n(width)} ${n(height)} re f`);
  }
  text(value: string, x: number, y: number, { size = 10, bold = false, color = [20, 45, 45], align = "left" }: TextStyle = {}): void {
    const width = align === "left" ? 0 : textWidth(value, size, bold);
    const left = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
    this.pages.at(-1)!.push(`${fill(color)} BT /${bold ? "B" : "R"} ${n(size)} Tf ${n(left)} ${n(PAGE.height - y)} Td ${literal(value)} Tj ET`);
  }

  build(title: string): Blob {
    const objects: string[] = [];
    const add = (body: string): number => objects.push(body);
    add("<< /Type /Catalog /Pages 2 0 R /Lang (pt-BR) >>");
    add("");
    const regular = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const bold = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const info = add(`<< /Title ${literal(title)} /Producer (Lustrei) >>`);
    const kids = this.pages.map((commands) => {
      const stream = commands.join("\n");
      const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /R ${regular} 0 R /B ${bold} 0 R >> >> /Contents ${content} 0 R >>`);
    });
    objects[1] = `<< /Type /Pages /Kids [${kids.map((id) => `${id} 0 R`).join(" ")}] /Count ${kids.length} >>`;

    let file = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n";
    const offsets = objects.map((body, index) => {
      const at = file.length;
      file += `${index + 1} 0 obj\n${body}\nendobj\n`;
      return at;
    });
    const start = file.length;
    file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`;
    file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${start}\n%%EOF`;
    // Um caractere, um byte: tudo aqui já é Latin-1.
    return new Blob([Uint8Array.from(file, (char) => char.charCodeAt(0))], { type: "application/pdf" });
  }
}
