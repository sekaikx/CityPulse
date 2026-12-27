import { defineConfig } from "vite";
import { middleware } from "./server/nim.ts";
export default defineConfig({
  server: { host: "127.0.0.1", cors: false },
  preview: { host: "127.0.0.1", cors: false },
  plugins: [
    {
      name: "local-analyst",
      configureServer(server) {
        server.middlewares.use(middleware());
      },
      configurePreviewServer(server) {
        server.middlewares.use(middleware());
      },
    },
  ],
});
