// Dados da empresa e do suporte. Preencha na Vercel (Settings → Environment Variables).
export const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined) ?? "https://lustrei.com.br";
export const SUPPORT_EMAIL = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined) ?? "contato@lustrei.com.br";
export const SUPPORT_WHATSAPP = (import.meta.env.VITE_SUPPORT_WHATSAPP as string | undefined) ?? "";
export const COMPANY_NAME = (import.meta.env.VITE_COMPANY_NAME as string | undefined) ?? "Lustrei";
export const COMPANY_DOC = (import.meta.env.VITE_COMPANY_CNPJ as string | undefined) ?? "";
export const LEGAL_UPDATED = "23 de dezembro de 2026";
/** Versão dos termos de uso. Mude junto com LEGAL_UPDATED: quem já usa precisa aceitar de novo. */
export const TERMS_VERSION = "2026-12-23";
