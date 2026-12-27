import { gzipSync } from "node:zlib";
import { defineConfig } from "vite";
import { driveMiddleware } from "./server/drivetime.ts";
import { affairsMiddleware } from "./server/affairs.ts";
import { briefMiddleware } from "./server/brief.ts";
import { middleware } from "./server/nim.ts";
export default defineConfig({
  base: "./",
  server: { host: "127.0.0.1", cors: false },
  preview: { host: "127.0.0.1", cors: false },
  plugins: [
    {
      name: "local-analyst",
      async generateBundle() {
        for (const file of [
          "streets",
          "places",
          "helsinki/streets",
          "helsinki/places",
        ]) {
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
        server.middlewares.use(affairsMiddleware());
        server.middlewares.use(briefMiddleware());
        server.middlewares.use(driveMiddleware());
        server.middlewares.use(middleware());
      },
      configurePreviewServer(server) {
        server.middlewares.use(affairsMiddleware());
        server.middlewares.use(briefMiddleware());
        server.middlewares.use(driveMiddleware());
        server.middlewares.use(middleware());
      },
    },
  ],
});
