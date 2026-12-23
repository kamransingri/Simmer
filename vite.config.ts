import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { handleLikes, type LikesStore } from "./src/server/likes.ts";

/** While developing, the shared likes are kept in a file, so two browsers on this computer see each other's likes. */
const LIKES_FILE = ".cache/likes.json";

const fileStore: LikesStore = {
  async get(recipeId) {
    const all = await readAll();
    return all[recipeId] ?? [];
  },
  async set(recipeId, devices) {
    const all = await readAll();
    all[recipeId] = devices;
    await mkdir(".cache", { recursive: true });
    await writeFile(LIKES_FILE, JSON.stringify(all));
  },
};

async function readAll(): Promise<Record<string, string[]>> {
  try {
    return JSON.parse(await readFile(LIKES_FILE, "utf8")) as Record<string, string[]>;
  } catch {
    return {};
  }
}

/** Answers /api/likes in `npm run dev` with the same code a hosted server function would use. */
function likesApi(): Plugin {
  return {
    name: "simmer-likes",
    configureServer(server) {
      server.middlewares.use("/api/likes", async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const body = req.method === "POST" ? Buffer.concat(chunks).toString("utf8") : undefined;
        const request = new Request(`http://localhost${req.originalUrl ?? req.url ?? ""}`, {
          method: req.method,
          headers: { "Content-Type": "application/json" },
          body,
        });
        const response = await handleLikes(request, fileStore);
        res.statusCode = response.status;
        res.setHeader("Content-Type", "application/json");
        res.end(await response.text());
      });
    },
  };
}

// base "./" lets the built site be hosted from any folder or sub-path.
export default defineConfig({
  base: "./",
  plugins: [likesApi()],
  test: { include: ["src/**/*.test.ts"] },
});
