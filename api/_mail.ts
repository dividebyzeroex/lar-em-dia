// Envio de e-mail pelo contato@lustrei.com.br (SMTP da Hostinger) e o visual comum dos e-mails.
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import { env } from "./_lib.js";

export const SMTP_USER = process.env.SMTP_USER ?? "contato@lustrei.com.br";
export const SMTP_PASSWORD = process.env.SMTP_PASSWORD ?? "";
export const SITE = (env.siteUrl || "https://lustrei.com.br").replace(/\/$/, "");
export const SUPPORT_WHATSAPP = "https://wa.me/5511926774981";

export function mailTransport() {
  return nodemailer.createTransport({
    host: "smtp.hostinger.com",
    port: 465,
    secure: true,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  });
}

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
}

/**
 * Envia pelo SMTP e guarda uma cópia na pasta Enviados da caixa (IMAP), para a equipe ver
 * no webmail tudo o que saiu. Se a cópia falhar, o e-mail já foi entregue: só fica o aviso no log.
 */
export class Mailer {
  private smtp = mailTransport();
  private builder = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });
  private imap: ImapFlow | null = null;
  private sentPath: string | null = null;
  private copyBroken = false;

  async send(mail: OutgoingMail): Promise<void> {
    const built = await this.builder.sendMail({ from: { name: "Lustrei", address: SMTP_USER }, date: new Date(), headers: { "Auto-Submitted": "auto-generated" }, ...mail });
    const raw = built.message as Buffer;
    await this.smtp.sendMail({ envelope: { from: SMTP_USER, to: [mail.to] }, raw });
    await this.keepCopy(raw).catch((error: Error) => {
      this.copyBroken = true;
      console.warn("[mail] cópia em Enviados", error.message);
    });
  }

  /** Só guarda em Enviados um e-mail que já tinha saído antes da cópia existir (não envia de novo). */
  async copyOnly(mail: OutgoingMail, date: Date): Promise<void> {
    const built = await this.builder.sendMail({ from: { name: "Lustrei", address: SMTP_USER }, date, ...mail });
    await this.keepCopy(built.message as Buffer, true);
  }

  private async keepCopy(raw: Buffer, strict = false): Promise<void> {
    if (this.copyBroken && !strict) return;
    if (this.copyBroken) return;
    if (!this.imap) {
      this.imap = new ImapFlow({ host: "imap.hostinger.com", port: 993, secure: true, auth: { user: SMTP_USER, pass: SMTP_PASSWORD }, logger: false });
      await this.imap.connect();
    }
    if (!this.sentPath) {
      const boxes = await this.imap.list();
      this.sentPath =
        boxes.find((box) => box.specialUse === "\\Sent")?.path ??
        boxes.find((box) => /^(inbox[./])?(sent|enviados|sent items|sent messages)$/i.test(box.path))?.path ??
        "Sent";
    }
    await this.imap.append(this.sentPath, raw, ["\\Seen"]);
  }

  async close(): Promise<void> {
    this.smtp.close();
    if (this.imap) await this.imap.logout().catch(() => undefined);
  }
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export interface MailContent {
  subject: string;
  /** Texto curto que aparece ao lado do assunto na caixa de entrada. */
  preview?: string;
  /** O assunto do e-mail em uma frase, em destaque. */
  title: string;
  /** "Olá, Maria!", antes do texto. */
  greeting?: string;
  paragraphs: string[];
  details?: [string, string][];
  quote?: string;
  button?: { label: string; url: string };
  after?: string[];
  /** Um parágrafo só com "Texto: https://…" vira botão (e-mail escrito no painel). */
  linkButtons?: boolean;
}

const LINK_LINE = /^([^:\n]{2,40}):\s*(https:\/\/[^\s"<>]+)$/;

// As cores do site (src/styles.css).
const TEAL = "#0b7f78";
const TEAL_DEEP = "#0a5f5a";
const PALE = "#ddf4f1";
const FOAM = "#effaf7";
const INK = "#10302d";
const MUTED = "#4e6461";
const FONT = "'Nunito Sans','Segoe UI',Arial,Helvetica,sans-serif";
const TITLE_FONT = "'Baloo 2','Nunito Sans','Segoe UI',Arial,Helvetica,sans-serif";

export function renderMail(content: MailContent, footer: string): { html: string; text: string } {
  const p = (text: string) => `<p style="margin:0 0 16px;font-size:17px;line-height:1.6;color:${INK}">${escapeHtml(text)}</p>`;
  const button = (label: string, url: string) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td align="center" bgcolor="${TEAL}" style="border-radius:999px;background:${TEAL}"><a href="${escapeHtml(url)}" style="display:block;padding:16px 24px;font-family:${FONT};font-size:18px;line-height:1.3;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:999px">${escapeHtml(label)}</a></td></tr></table>`;
  const block = (text: string) => {
    const link = content.linkButtons ? LINK_LINE.exec(text) : null;
    return link ? button(link[1]!.trim(), link[2]!) : p(text);
  };
  const details = content.details?.filter(([, value]) => value.trim()) ?? [];
  const detailsHtml = details.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;background:${FOAM};border:1px solid ${PALE};border-radius:14px">${details
        .map(
          ([label, value], index) =>
            `<tr><td style="padding:11px 12px 11px 16px;font-size:15px;line-height:1.4;color:${MUTED};vertical-align:top;width:${label.length <= 2 ? "24px" : "32%"}${index ? `;border-top:1px solid ${PALE}` : ""}">${escapeHtml(label)}</td><td style="padding:11px 16px 11px 0;font-size:16px;line-height:1.4;font-weight:bold;color:${INK};word-break:break-word${index ? `;border-top:1px solid ${PALE}` : ""}">${escapeHtml(value)}</td></tr>`,
        )
        .join("")}</table>`
    : "";
  const quoteHtml = content.quote
    ? `<p style="margin:0 0 18px;padding:14px 18px;border-left:4px solid ${TEAL};background:${FOAM};border-radius:0 12px 12px 0;font-size:17px;line-height:1.5;font-style:italic;color:${INK}">“${escapeHtml(content.quote)}”</p>`
    : "";
  const buttonHtml = content.button ? button(content.button.label, content.button.url) : "";
  const preview = content.preview ?? content.paragraphs[0] ?? "";
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(content.subject)}</title></head>
<body style="margin:0;padding:0;background:${FOAM};font-family:${FONT};color:${INK}">
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${FOAM}">${escapeHtml(preview)}${"&#847;&zwnj;&nbsp;".repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FOAM}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden" cellpadding="0" cellspacing="0">
<tr><td bgcolor="${TEAL}" style="background:${TEAL};padding:14px 24px;border-radius:20px 20px 0 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:10px"><img src="${SITE}/icon-192.png" width="44" height="44" alt="" style="display:block;border:0"></td><td style="font-family:${TITLE_FONT};font-size:26px;line-height:1;font-weight:bold;color:#ffffff">Lustrei</td></tr></table></td></tr>
<tr><td style="padding:30px 28px 10px">
<h1 style="margin:0 0 16px;font-family:${TITLE_FONT};font-size:25px;line-height:1.25;font-weight:bold;color:${INK}">${escapeHtml(content.title)}</h1>
${content.greeting ? p(content.greeting) : ""}${content.paragraphs.map(block).join("")}${detailsHtml}${quoteHtml}${buttonHtml}${(content.after ?? []).map(p).join("")}
</td></tr>
<tr><td style="padding:18px 28px 26px;border-top:1px solid ${PALE};font-size:15px;line-height:1.6;color:${MUTED}"><b style="color:${INK}">Equipe Lustrei</b><br>Precisa de ajuda? <a href="${SUPPORT_WHATSAPP}" style="color:${TEAL_DEEP};font-weight:bold">Fale com o suporte</a></td></tr>
</table>
<p style="max-width:520px;margin:18px auto 0;font-size:13px;line-height:1.6;color:${MUTED};text-align:center">${footer}<br><a href="${SITE}" style="color:${MUTED}">lustrei.com.br</a> · <a href="${SITE}/privacidade" style="color:${MUTED}">Privacidade</a> · <a href="${SITE}/termos" style="color:${MUTED}">Termos de uso</a></p>
</td></tr></table></body></html>`;

  const text = [
    content.title,
    "",
    ...(content.greeting ? [content.greeting, ""] : []),
    ...content.paragraphs.flatMap((line) => [line, ""]),
    ...details.map(([label, value]) => `${label}: ${value}`),
    details.length ? "" : null,
    content.quote ? `“${content.quote}”\n` : null,
    content.button ? `${content.button.label}: ${content.button.url}\n` : null,
    ...(content.after ?? []).flatMap((line) => [line, ""]),
    "Equipe Lustrei",
    `Precisa de ajuda? ${SUPPORT_WHATSAPP}`,
    SITE,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
  return { html, text };
}
