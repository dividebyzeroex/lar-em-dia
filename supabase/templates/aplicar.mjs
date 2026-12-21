// Envia o modelo de e-mail com código para o Supabase Auth do projeto.
import { readFileSync } from "node:fs";

const ref = process.argv[2];
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!ref || !token) {
  console.error("uso: SUPABASE_ACCESS_TOKEN=... node supabase/templates/aplicar.mjs <project-ref>");
  process.exit(1);
}
const html = readFileSync(new URL("./codigo.html", import.meta.url), "utf8");
const subject = "{{ .Token }} é seu código do Lustrei";
const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: "PATCH",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    mailer_subjects_magic_link: subject,
    mailer_templates_magic_link_content: html,
    mailer_subjects_confirmation: subject,
    mailer_templates_confirmation_content: html,
  }),
});
console.log(res.status, res.ok ? "modelos aplicados" : await res.text());
process.exit(res.ok ? 0 : 1);
