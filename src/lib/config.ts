// Dados da empresa e do suporte. Preencha na Vercel (Settings → Environment Variables).
export const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined) ?? "https://lustrei.com.br";
export const SUPPORT_EMAIL = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined) ?? "contato@lustrei.com.br";
export const SUPPORT_WHATSAPP = (import.meta.env.VITE_SUPPORT_WHATSAPP as string | undefined) ?? "";
export const COMPANY_NAME = (import.meta.env.VITE_COMPANY_NAME as string | undefined) ?? "Lustrei";
const doc = ((import.meta.env.VITE_COMPANY_CNPJ as string | undefined) ?? "").trim();
/** "CNPJ 00.000.000/0000-00" ou, para pessoa física, "CPF 000.000.000-00". Vazio se não configurado. */
export const COMPANY_DOC = doc ? `${doc.replace(/\D/g, "").length === 11 ? "CPF" : "CNPJ"} ${doc}` : "";
/** Endereço físico que a lei do comércio eletrônico pede (Decreto 7.962/2013). */
export const COMPANY_ADDRESS = ((import.meta.env.VITE_COMPANY_ADDRESS as string | undefined) ?? "").trim();
export const LEGAL_UPDATED = "25 de dezembro de 2026";
/** Versão dos termos de uso. Mude (em api/_guias.ts) junto com LEGAL_UPDATED: quem já usa precisa aceitar de novo. */
export { TERMS_VERSION } from "../../api/_guias";
