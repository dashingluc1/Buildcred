import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import { z } from "zod";
import { createGitHubReputationAttestation } from "./services/primusService.js";

const app = express();
const port = Number(process.env.PORT ?? 8787);
app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json({ limit: "32kb" }));

app.get("/api/health", (_req, res) => {
  const walletConfigured = Boolean(process.env.PRIVATE_KEY && process.env.ADDRESS);
  const rpcConfigured = Boolean(process.env.PRIMUS_RPC_URL);
  return res.json({
    ok: true,
    service: "buildcred-api",
    primus: {
      sdk: "@primuslabs/network-core-sdk",
      network: "Base Sepolia",
      chainId: Number(process.env.PRIMUS_CHAIN_ID ?? 84532),
      walletConfigured,
      rpcConfigured,
      status: walletConfigured && rpcConfigured ? "ready_for_wallet_check" : "wallet_setup_required"
    }
  });
});

const usernameSchema = z.string().min(1).max(39).regex(/^[a-zA-Z0-9-]+$/);
const proofSchema = z.object({ username: usernameSchema, minimumRepos: z.number().int().min(1).max(500) });
const proofAttempts = new Map<string, { count: number; resetAt: number }>();
app.get("/api/github/:username", async (req, res) => {
  const parsed = usernameSchema.safeParse(req.params.username);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid GitHub username." });
  try {
    const response = await fetch(`${process.env.GITHUB_API_BASE ?? "https://api.github.com"}/users/${encodeURIComponent(parsed.data)}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "BuildCred-App", ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) },
      signal: AbortSignal.timeout(10000)
    });
    if (response.status === 404) return res.status(404).json({ error: "That GitHub profile was not found." });
    if (!response.ok) {\n      const remaining = response.headers.get("x-ratelimit-remaining");\n      const reset = response.headers.get("x-ratelimit-reset");\n      console.error("[BuildCred] GitHub API response", { status: response.status, remaining, reset });\n      if (response.status === 403 || response.status === 429) return res.status(503).json({ error: "GitHub is temporarily rate-limiting profile lookups. Please try again shortly." });\n      return res.status(502).json({ error: `GitHub profile lookup failed (HTTP ${response.status}). Please try again shortly.` });\n    }
    const u = await response.json() as Record<string, unknown>;
    return res.json({
      source: "github",
      fetchedAt: new Date().toISOString(),
      profile: {
        login: u.login, name: u.name, avatarUrl: u.avatar_url, bio: u.bio,
        profileUrl: u.html_url, publicRepos: u.public_repos, followers: u.followers,
        following: u.following, createdAt: u.created_at
      }
    });
  } catch (error) {
    console.error("[BuildCred] GitHub profile lookup failed:", error);
    return res.status(502).json({ error: "Could not reach GitHub. Check your connection and try again." });
  }
});

app.post("/api/primus/github-proof", async (req, res) => {
  const parsed = proofSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Provide a valid GitHub username and repository threshold (1–500)." });

  const key = req.ip ?? "unknown";
  const now = Date.now();
  const attempt = proofAttempts.get(key);
  if (attempt && attempt.resetAt > now && attempt.count >= 2) {
    return res.status(429).json({ error: "Proof limit reached. Try again in one hour." });
  }
  if (!attempt || attempt.resetAt <= now) proofAttempts.set(key, { count: 1, resetAt: now + 60 * 60 * 1000 });
  else proofAttempts.set(key, { count: attempt.count + 1, resetAt: attempt.resetAt });

  try {
    console.log("[BuildCred] Starting Primus GitHub proof", { username: parsed.data.username, minimumRepos: parsed.data.minimumRepos });
    const result = await createGitHubReputationAttestation(parsed.data.username, parsed.data.minimumRepos);
    console.log("[BuildCred] Primus GitHub proof completed", { taskId: result.taskId, reportTxHash: result.reportTxHash });
    return res.json({ ok: true, result });
  } catch (error) {
    console.error("[BuildCred] Primus GitHub proof failed:", error);
    const candidate = error as { message?: unknown; code?: unknown; subCode?: unknown; name?: unknown };
    const message = typeof candidate?.message === "string" && candidate.message.trim()
      ? candidate.message
      : "Primus returned an unknown error. Check the server logs using the request timestamp.";
    const code = typeof candidate?.code === "string" || typeof candidate?.code === "number" ? String(candidate.code) : undefined;
    const subCode = typeof candidate?.subCode === "string" ? candidate.subCode : undefined;
    console.error("[BuildCred] Primus error details", { name: candidate?.name, code, subCode, message });
    return res.status(502).json({ error: message, ...(code ? { code } : {}), ...(subCode ? { subCode } : {}) });
  }
});

const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
const clientBuildDirectory = path.resolve(serverDirectory, "../dist");
app.use(express.static(clientBuildDirectory));
app.get("*", (_req, res) => {
  return res.sendFile(path.join(clientBuildDirectory, "index.html"));
});

app.listen(port, "0.0.0.0", () => console.log(`BuildCred API listening on ${port}`));
