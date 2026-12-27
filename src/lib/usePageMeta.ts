import { useEffect } from "react";
import { SITE_URL } from "./config";

/** Título, descrição e endereço oficial da página para o Google. Ao sair, volta o que havia antes no site. */
export function usePageMeta({ title, description, path }: { title: string; description: string; path: string }) {
  useEffect(() => {
    document.title = title;
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const about = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    canonical?.setAttribute("href", `${SITE_URL}${path}`);
    about?.setAttribute("content", description);
    return () => {
      canonical?.setAttribute("href", `${SITE_URL}/`);
    };
  }, [title, description, path]);
}
