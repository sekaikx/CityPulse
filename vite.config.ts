import { gzipSync } from "node:zlib";
import { defineConfig } from "vite";
import { middleware } from "./server/nim.ts";
export default defineConfig({
  base: "./",
  server: { host: "127.0.0.1", cors: false },
  preview: { host: "127.0.0.1", cors: false },
  plugins: [
    {
      name: "local-analyst",
      async generateBundle() {
        for (const file of ["streets", "places"]) {
          const { readFile } = await import("node:fs/promises");
          this.emitFile({
            type: "asset",
            fileName: file + ".bin",
            source: gzipSync(await readFile("./public/" + file + ".json"), {
              level: 9,
            }),
          });
        }
      },
      configureServer(server) {
        server.middlewares.use(middleware());
      },
      configurePreviewServer(server) {
        server.middlewares.use(middleware());
      },
    },
  ],
});
