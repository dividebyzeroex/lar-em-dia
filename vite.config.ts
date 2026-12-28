import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { fileURLToPath, URL } from "node:url";
import { HOOD_PAGES, hoodHtml } from "./src/lib/hoodPages";
import { SERVICE_PAGES, serviceHtml, servicePath, type Prices } from "./src/lib/servicePages";
import { adminHtml, readyHtml, SITE_PAGES } from "./src/lib/sitePages";
import { homeHtml, pageBody } from "./src/lib/siteText";

const SITE = "https://lustrei.com.br";

/** Preço mínimo e duração de cada faxina, como estão no painel agora. Se o banco não responder, as páginas saem sem preço. */
async function readPrices(url?: string, key?: string): Promise<Prices> {
  const prices: Prices = new Map();
  if (!url || !key) return prices;
  try {
    const answer = await fetch(`${url}/rest/v1/rpc/public_service_types`, { method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(10_000) });
    const rows = (await answer.json()) as { id: string; min_price: number | string; hours: number; active?: boolean }[];
    for (const row of rows) if (row.active !== false && Number(row.min_price) > 0) prices.set(row.id, { price: Number(row.min_price), hours: Number(row.hours) });
  } catch (error) {
    console.warn("[páginas] sem preços:", error instanceof Error ? error.message : error);
  }
  return prices;
}

/** Um HTML pronto por página, com título, descrição e endereço próprios: é o que o Google lê primeiro. Bairro leva também o texto. */
function readyPages(): Plugin {
  let out = "";
  let env: Record<string, string> = {};
  return {
    name: "lustrei-paginas-prontas",
    apply: "build",
    configResolved(config) {
      out = join(config.root, config.build.outDir);
      env = loadEnv(config.mode, config.root, "VITE_");
    },
    writeBundle: {
      order: "post",
      sequential: true,
      async handler() {
        const index = readFileSync(join(out, "index.html"), "utf8");
        const save = (path: string, html: string) => {
          mkdirSync(join(out, path), { recursive: true });
          writeFileSync(join(out, path, "index.html"), html);
        };
        // Só o endereço do painel usa este arquivo (vercel.json).
        writeFileSync(join(out, "painel-app.html"), adminHtml(index));
        for (const page of HOOD_PAGES) save(join("faxina", page.slug), hoodHtml(index, page, SITE));
        const prices = await readPrices(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_ANON_KEY);
        console.log(`[páginas] ${prices.size} preços`);
        for (const page of SERVICE_PAGES) save(servicePath(page), serviceHtml(index, page, SITE, prices));
        for (const key of Object.keys(SITE_PAGES) as (keyof typeof SITE_PAGES)[]) if (key !== "home") save(SITE_PAGES[key].path, readyHtml(index, SITE_PAGES[key], SITE, pageBody(key, prices)));
        // As telas do app (pedido, agenda, entrar) abrem pelo app.html, sem o texto da página inicial (vercel.json).
        writeFileSync(join(out, "app.html"), index);
        writeFileSync(join(out, "index.html"), homeHtml(index, SITE, prices));
      },
    },
  };
}

export default defineConfig({
  plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwindcss(), readyPages()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
