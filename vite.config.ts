import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { fileURLToPath, URL } from "node:url";
import { HOOD_PAGES, hoodHtml } from "./src/lib/hoodPages";

/** Um HTML pronto para cada bairro, com título, descrição e texto próprios: é o que o Google lê primeiro. */
function hoodPages(): Plugin {
  let out = "";
  return {
    name: "lustrei-paginas-de-bairro",
    apply: "build",
    configResolved(config) {
      out = join(config.root, config.build.outDir);
    },
    writeBundle: {
      order: "post",
      sequential: true,
      handler() {
        const index = readFileSync(join(out, "index.html"), "utf8");
        for (const page of HOOD_PAGES) {
          mkdirSync(join(out, "faxina", page.slug), { recursive: true });
          writeFileSync(join(out, "faxina", page.slug, "index.html"), hoodHtml(index, page, "https://lustrei.com.br"));
        }
      },
    },
  };
}

export default defineConfig({
  plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwindcss(), hoodPages()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
