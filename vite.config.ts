import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { fileURLToPath, URL } from "node:url";
import { HOOD_PAGES, hoodHtml } from "./src/lib/hoodPages";
import { adminHtml, SITE_PAGES, pageHtml } from "./src/lib/sitePages";

const SITE = "https://lustrei.com.br";

/** Um HTML pronto por página, com título, descrição e endereço próprios: é o que o Google lê primeiro. Bairro leva também o texto. */
function readyPages(): Plugin {
  let out = "";
  return {
    name: "lustrei-paginas-prontas",
    apply: "build",
    configResolved(config) {
      out = join(config.root, config.build.outDir);
    },
    writeBundle: {
      order: "post",
      sequential: true,
      handler() {
        const index = readFileSync(join(out, "index.html"), "utf8");
        const save = (path: string, html: string) => {
          mkdirSync(join(out, path), { recursive: true });
          writeFileSync(join(out, path, "index.html"), html);
        };
        // Só o endereço do painel usa este arquivo (vercel.json).
        writeFileSync(join(out, "painel-app.html"), adminHtml(index));
        for (const page of HOOD_PAGES) save(join("faxina", page.slug), hoodHtml(index, page, SITE));
        for (const page of Object.values(SITE_PAGES)) save(page.path, pageHtml(index, page, SITE));
      },
    },
  };
}

export default defineConfig({
  plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwindcss(), readyPages()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
