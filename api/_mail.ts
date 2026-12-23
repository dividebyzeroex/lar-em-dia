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
    const built = await this.builder.sendMail({ from: { name: "Lustrei", address: SMTP_USER }, date: new Date(), ...mail });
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
  title: string;
  paragraphs: string[];
  details?: [string, string][];
  quote?: string;
  button?: { label: string; url: string };
  after?: string[];
}

const GREEN = "#1f6f5c";
const INK = "#2b2622";
const MUTED = "#8a8077";

export function renderMail(content: MailContent, footer: string): { html: string; text: string } {
  const p = (text: string) => `<p style="margin:0 0 14px;font-size:17px;line-height:1.55;color:${INK}">${escapeHtml(text)}</p>`;
  const details = content.details?.filter(([, value]) => value.trim()) ?? [];
  const detailsHtml = details.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px;background:#f6f1ea;border-radius:12px">${details
        .map(
          ([label, value]) =>
            `<tr><td style="padding:8px 14px;font-size:15px;color:${MUTED};white-space:nowrap;vertical-align:top">${escapeHtml(label)}</td><td style="padding:8px 14px 8px 0;font-size:16px;font-weight:bold;color:${INK}">${escapeHtml(value)}</td></tr>`,
        )
        .join("")}</table>`
    : "";
  const quoteHtml = content.quote
    ? `<p style="margin:0 0 16px;padding:12px 16px;border-left:4px solid ${GREEN};background:#f6f1ea;font-size:17px;font-style:italic;color:${INK}">“${escapeHtml(content.quote)}”</p>`
    : "";
  const buttonHtml = content.button
    ? `<p style="margin:22px 0"><a href="${escapeHtml(content.button.url)}" style="display:inline-block;background:${GREEN};color:#ffffff;text-decoration:none;font-weight:bold;font-size:18px;padding:14px 28px;border-radius:999px">${escapeHtml(content.button.label)}</a></p>`
    : "";
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(content.subject)}</title></head>
<body style="margin:0;background:#f6f1ea;padding:24px 12px;font-family:Arial,Helvetica,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(content.preview ?? content.paragraphs[0] ?? "")}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px" cellpadding="0" cellspacing="0">
<tr><td style="padding:24px 28px 4px;font-size:24px;font-weight:800;color:${GREEN}">Lustrei</td></tr>
<tr><td style="padding:8px 28px 8px">
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:${INK}">${escapeHtml(content.title)}</h1>
${content.paragraphs.map(p).join("")}${detailsHtml}${quoteHtml}${buttonHtml}${(content.after ?? []).map(p).join("")}
</td></tr>
<tr><td style="padding:4px 28px 24px;font-size:15px;line-height:1.5;color:#6b625a">Dúvidas? <a href="${SUPPORT_WHATSAPP}" style="color:${GREEN}">Fale com a gente no WhatsApp</a>.<br>Equipe Lustrei · <a href="${SITE}" style="color:${GREEN}">lustrei.com.br</a></td></tr>
</table>
<p style="max-width:560px;margin:16px auto 0;font-size:13px;line-height:1.5;color:${MUTED}">${footer}</p>
</td></tr></table></body></html>`;

  const text = [
    content.title,
    "",
    ...content.paragraphs.flatMap((line) => [line, ""]),
    ...details.map(([label, value]) => `${label}: ${value}`),
    details.length ? "" : null,
    content.quote ? `“${content.quote}”\n` : null,
    content.button ? `${content.button.label}: ${content.button.url}\n` : null,
    ...(content.after ?? []).flatMap((line) => [line, ""]),
    `Dúvidas? WhatsApp: ${SUPPORT_WHATSAPP}`,
    `Equipe Lustrei · ${SITE}`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
  return { html, text };
}
