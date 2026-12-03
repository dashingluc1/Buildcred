import express from "express";
import cors from "cors";
import { z } from "zod";
import { PrimusZKTLS } from "@primuslabs/zktls-js-sdk";

const app = express();
const port = Number(process.env.PORT ?? 8787);
app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json({ limit: "32kb" }));

app.get("/api/health", (_req, res) => {
  const configured = Boolean(process.env.PRIMUS_APP_ID && process.env.PRIMUS_APP_SECRET && process.env.PRIMUS_TEMPLATE_ID);
  return res.json({ ok: true, service: "buildcred-api", primus: { configured, status: configured ? "credentials_configured" : "setup_required" } });
});

const usernameSchema = z.string().min(1).max(39).regex(/^[a-zA-Z0-9-]+$/);
app.get("/api/github/:username", async (req, res) => {
  const parsed = usernameSchema.safeParse(req.params.username);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid GitHub username." });
  try {
    const response = await fetch(`${process.env.GITHUB_API_BASE ?? "https://api.github.com"}/users/${encodeURIComponent(parsed.data)}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "BuildCred-App" },
      signal: AbortSignal.timeout(10000)
    });
    if (response.status === 404) return res.status(404).json({ error: "That GitHub profile was not found." });
    if (!response.ok) return res.status(502).json({ error: "GitHub could not complete the request. Try again shortly." });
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
  } catch {
    return res.status(502).json({ error: "Could not reach GitHub. Check your connection and try again." });
  }
});

const signSchema = z.object({ requestStr: z.string().min(2).max(24000) });
app.post("/api/primus/sign", async (req, res) => {
  const parsed = signSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "A valid Primus request string is required." });
  const appId = process.env.PRIMUS_APP_ID;
  const appSecret = process.env.PRIMUS_APP_SECRET;
  if (!appId || !appSecret) return res.status(503).json({ error: "Primus server credentials are not configured." });
  try {
    const primus = new PrimusZKTLS();
    await primus.init(appId, appSecret);
    const signResult = await primus.sign(parsed.data.requestStr);
    return res.json({ signResult });
  } catch (error) {
    console.error("Primus signing failed:", error instanceof Error ? error.message : "Unknown error");
    return res.status(502).json({ error: "Primus could not sign this request. Check server configuration and try again." });
  }
});

app.listen(port, "0.0.0.0", () => console.log(`BuildCred API listening on ${port}`));
