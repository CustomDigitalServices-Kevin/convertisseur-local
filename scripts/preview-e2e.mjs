import { access } from "node:fs/promises";
import { preview } from "vite";

// Serve the production build without CLI hooks or build-time plugins.
await access("dist/index.html");
const { hostname, port } = new URL(process.argv[2]);
const server = await preview({
  configFile: false,
  preview: { host: hostname, port: Number(port), strictPort: true },
});
server.printUrls();
