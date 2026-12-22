// Envia os modelos de e-mail (modelos.mjs) para o Supabase Auth do projeto.
// uso: SUPABASE_ACCESS_TOKEN=... node supabase/templates/aplicar.mjs <project-ref>
import { modelos } from "./modelos.mjs";

const ref = process.argv[2];
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!ref || !token) {
  console.error("uso: SUPABASE_ACCESS_TOKEN=... node supabase/templates/aplicar.mjs <project-ref>");
  process.exit(1);
}
const body = {};
for (const [tipo, { assunto, html }] of Object.entries(modelos)) {
  body[`mailer_subjects_${tipo}`] = assunto;
  body[`mailer_templates_${tipo}_content`] = html;
}
const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: "PATCH",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
console.log(res.status, res.ok ? "modelos aplicados" : await res.text());
process.exit(res.ok ? 0 : 1);
