import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LEGAL_UPDATED } from "@/lib/config";
import { BrandMark } from "./illustrations";
import { SiteFooter } from "./SiteFooter";
import { BrandName } from "./ui";

export function LegalPage({ title, updated = LEGAL_UPDATED, children }: { title: string; updated?: string | null; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="bg-linear-to-br from-primary to-brand-deep px-5 py-6 text-primary-foreground sm:px-8">
        <Link to="/" className="mx-auto flex max-w-3xl items-center gap-3">
          <BrandMark className="size-10" />
          <BrandName compact />
        </Link>
      </header>
      <main className="legal mx-auto max-w-3xl px-5 py-10 text-[17px] leading-7 sm:px-8">
        <h1 className="font-display text-[38px] font-extrabold leading-tight">{title}</h1>
        {updated ? <p className="mt-2 text-stone">Atualizado em {updated}.</p> : null}
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
