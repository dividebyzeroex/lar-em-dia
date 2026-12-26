import { inStoreApp } from "@/lib/storeApp";
import { Link } from "@tanstack/react-router";
import { COMPANY_ADDRESS, COMPANY_DOC, COMPANY_NAME, SUPPORT_EMAIL, SUPPORT_WHATSAPP } from "@/lib/config";
import { whatsappLink } from "@/lib/model";
import { BrandMark } from "./illustrations";

export function SiteFooter() {
  return (
    <footer className="bg-night px-5 py-10 text-primary-foreground sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-center gap-3">
          <BrandMark className="size-10" />
          <div>
            <p className="font-display text-[22px] font-extrabold">Lustrei</p>
            <p className="text-[14px] text-brand-soft">
              {COMPANY_NAME}
              {COMPANY_DOC ? ` · ${COMPANY_DOC}` : ""}
            </p>
            {COMPANY_ADDRESS ? <p className="max-w-xs text-[14px] text-brand-soft">{COMPANY_ADDRESS}</p> : null}
          </div>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-3 text-[16px] font-bold" aria-label="Rodapé">
          {inStoreApp ? null : <><Link to="/negocios" className="underline-offset-4 hover:underline">Para empresas</Link>
          <Link to="/empresas" className="underline-offset-4 hover:underline">Parceria para condomínios</Link></>}
          <Link to="/termos" className="underline-offset-4 hover:underline">Termos de uso</Link>
          <Link to="/privacidade" className="underline-offset-4 hover:underline">Privacidade</Link>
          <Link to="/codigo-de-conduta" className="underline-offset-4 hover:underline">Código de conduta</Link>
          <Link to="/excluir-conta" className="underline-offset-4 hover:underline">Excluir minha conta</Link>
          <a href={`mailto:${SUPPORT_EMAIL}`} className="underline-offset-4 hover:underline">{SUPPORT_EMAIL}</a>
          {SUPPORT_WHATSAPP ? (
            <a href={whatsappLink(SUPPORT_WHATSAPP, "Oi! Preciso de ajuda com o Lustrei.")} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
              Suporte no WhatsApp
            </a>
          ) : null}
        </nav>
      </div>
    </footer>
  );
}
