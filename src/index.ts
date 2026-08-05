import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { analyzeRouter } from "./routes/analyze.js";
import { simulateRouter } from "./routes/simulate.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json({ limit: "2mb" }));

app.use("/api", analyzeRouter);
app.use("/api", simulateRouter);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, primaryModel: config.primaryModel, verifierModel: config.verifierModel });
});

app.use(express.static(path.join(__dirname, "..", "public")));

app.listen(config.port, () => {
  console.log(`Ballast conflict pipeline listening on http://localhost:${config.port}`);
});
