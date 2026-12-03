import { useMemo, useState } from "react";
import WalletConnect from "./components/WalletConnect";
import { Activity, ArrowUpRight, BadgeCheck, Github, ShieldCheck, Sparkles, LockKeyhole, RefreshCw, CircleAlert, CheckCircle2, Copy, ExternalLink } from "lucide-react";

type Profile = {
  login: string; name: string | null; avatarUrl: string; bio: string | null;
  profileUrl: string; publicRepos: number; followers: number; following: number; createdAt: string;
};

const navItems = ["Overview", "Credentials", "Proof centre", "Privacy"];

function App() {
  const [active, setActive] = useState("Overview");
  const [username, setUsername] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const claim = profile ? `GitHub profile has at least ${threshold || "—"} public repositories` : "Connect a GitHub profile to define a repository-count claim.";
  const [threshold, setThreshold] = useState("25");
  const [copied, setCopied] = useState(false);
  const [proofBusy, setProofBusy] = useState(false);
  const [proofResult, setProofResult] = useState<Record<string, unknown> | null>(null);
  const [proofError, setProofError] = useState("");

  const joined = useMemo(() => profile ? new Date(profile.createdAt).toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "", [profile]);

  async function lookup(event: React.FormEvent) {
    event.preventDefault();
    if (!username.trim()) return;
    setLoading(true); setError(""); setProfile(null);
    try {
      const response = await fetch(`/api/github/${encodeURIComponent(username.trim())}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Profile lookup failed.");
      const nextProfile = data.profile as Profile;
      setProfile(nextProfile);
      // Keep the default threshold achievable so users do not pay to prove an impossible claim.
      const suggestedThreshold = Math.min(25, Math.max(1, nextProfile.publicRepos));
      setThreshold(String(suggestedThreshold));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally { setLoading(false); }
  }

  async function generateProof() {
    if (!profile) { setProofError("Connect a public GitHub profile first."); return; }
    setProofBusy(true); setProofError(""); setProofResult(null);
    try {
      const response = await fetch("/api/primus/github-proof", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: profile.login, minimumRepos: Number(threshold) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Primus proof request failed.");
      setProofResult(data.result as Record<string, unknown>);
    } catch (err) { setProofError(err instanceof Error ? err.message : "Proof generation failed."); }
    finally { setProofBusy(false); }
  }

  async function copyClaim() {
    const text = `BuildCred repository-count proof request: ${claim}. GitHub: ${profile?.profileUrl ?? "not connected"}. Public repositories at lookup: ${profile?.publicRepos ?? "not available"}. Primus task result: ${proofResult ? "returned on Base Sepolia" : "not yet generated"}.`;
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { setError("Clipboard access is unavailable in this browser."); }
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#" onClick={() => setActive("Overview")}><span className="brand-mark"><ShieldCheck size={21}/></span><span>build<span className="brand-light">cred</span><small>PROOF OF YOUR WORK</small></span></a>
      <div className="workspace-label">WORKSPACE</div>
      <nav>{navItems.map((item, i) => <button key={item} className={active === item ? "nav-link active" : "nav-link"} onClick={() => setActive(item)}>{[<Activity size={17}/>,<BadgeCheck size={17}/>,<ShieldCheck size={17}/>,<LockKeyhole size={17}/>][i]}<span>{item}</span>{item === "Proof centre" && <i className="nav-dot"/>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="secure-note"><LockKeyhole size={16}/><span><b>Privacy first</b><small>Your data stays yours.</small></span></div><div className="version">BUILD 0.1 · EARLY ACCESS</div></div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="mobile-brand"><ShieldCheck size={20}/> buildcred</div><div className="breadcrumb">Workspace <span>/</span> {active}</div><div className="top-actions"><WalletConnect/><span className="status-pill"><i/> System operational</span><div className="avatar-mini">BC</div></div></header>
      <div className="content">
        <section className="welcome"><div><div className="eyebrow"><Sparkles size={14}/> CREDENTIALS THAT CARRY PROOF</div><h1>Your work speaks.<br/><em>Now prove it.</em></h1><p>Build a reputation backed by real evidence. Share what matters, keep the rest private.</p></div><div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-shield"><ShieldCheck size={52}/></div><span className="orbit-tag tag-top">VERIFIABLE</span><span className="orbit-tag tag-bottom">PRIVATE BY DESIGN</span></div></section>
        <section className="stats-grid">
          <div className="stat-card"><span>CONNECTED IDENTITY</span><strong>{profile ? "01" : "00"}</strong><small>{profile ? "GitHub profile linked" : "No account connected"}</small></div>
          <div className="stat-card"><span>PUBLIC REPOSITORIES</span><strong>{profile ? profile.publicRepos : "—"}</strong><small>Fetched directly from GitHub</small></div>
          <div className="stat-card"><span>PROOF RESULTS</span><strong>{proofResult ? "01" : "00"}</strong><small className="muted">{proofResult ? "Matching Base Sepolia result returned" : "No proof result in this session"}</small></div>
        </section>
        <section className="work-grid">
          <div className="panel identity-panel"><div className="panel-heading"><div><div className="eyebrow">01 / SOURCE OF EVIDENCE</div><h2>Connect your work</h2></div><span className="source-icon"><Github size={19}/></span></div><p className="panel-copy">Start with a public GitHub profile. BuildCred reads public profile details directly from GitHub — no password or wallet required.</p>
            <form className="connect-form" onSubmit={lookup}><label htmlFor="github">GITHUB USERNAME</label><div className="input-wrap"><Github size={17}/><input id="github" value={username} onChange={e => setUsername(e.target.value)} placeholder="e.g. octocat" autoCapitalize="none"/><button type="submit" disabled={loading || !username.trim()}>{loading ? <RefreshCw className="spin" size={16}/> : "Connect"}<ArrowUpRight size={15}/></button></div></form>
            {error && <div className="error-line"><CircleAlert size={15}/>{error}</div>}
            {profile && <div className="profile-result"><img src={profile.avatarUrl} alt="" /><div className="profile-info"><b>{profile.name || profile.login}</b><span>@{profile.login} · Joined {joined}</span><small>{profile.bio || "No public bio"}</small></div><a href={profile.profileUrl} target="_blank" rel="noreferrer" aria-label="Open GitHub profile"><ExternalLink size={16}/></a></div>}
            <div className="trust-line"><CheckCircle2 size={14}/> Read-only public data <span>·</span> No private repository access</div>
          </div>
          <div className="panel claim-panel"><div className="panel-heading"><div><div className="eyebrow">02 / SHAPE YOUR REPUTATION</div><h2>Build a credential</h2></div><span className="step-number">02</span></div><p className="panel-copy">Describe the contribution you want to demonstrate. Keep the claim specific and evidence-led.</p><label>ATTESTED CLAIM</label><div className="claim-statement">{claim}</div><label htmlFor="threshold">MINIMUM PUBLIC REPOSITORIES</label><div className="threshold-control"><input id="threshold" type="number" min="1" max="500" value={threshold} onChange={e => setThreshold(e.target.value)}/><span>repositories</span></div><div className="claim-preview"><span>DISCLOSURE PREVIEW</span><p>{claim || "Your claim will appear here."}</p><small>Only the selected claim and evidence summary are intended for sharing.</small></div><button className="secondary-button" onClick={copyClaim} disabled={!claim.trim()}><Copy size={15}/>{copied ? "Copied" : "Copy claim summary"}</button><button className="proof-button" onClick={generateProof} disabled={!profile || proofBusy || !/^\d+$/.test(threshold) || Number(threshold)<1 || Number(threshold)>500}>{proofBusy ? <><RefreshCw className="spin" size={15}/> Generating Primus proof…</> : <><ShieldCheck size={15}/> Generate real Primus proof</>}</button>{proofError && <div className="error-line"><CircleAlert size={15}/>{proofError}</div>}{proofResult && <div className="proof-result"><b><CheckCircle2 size={15}/> Primus on-chain result returned</b><span>Task ID: {String(proofResult.taskId ?? "—")}</span><span>Transaction: {String(proofResult.reportTxHash ?? proofResult.taskTxHash ?? "—")}</span><a href={`https://base-sepolia.blockscout.com/tx/${String(proofResult.reportTxHash ?? proofResult.taskTxHash ?? "")}`} target="_blank" rel="noreferrer">View transaction on Base Sepolia <ExternalLink size={13}/></a><small>Matching result returned by the Primus backend. This proves the public repository-count condition, not code quality or private contribution history.</small></div>}</div>
        </section>
        <section className="proof-banner"><div className="proof-icon"><ShieldCheck size={24}/></div><div><div className="eyebrow">03 / CRYPTOGRAPHIC VERIFICATION</div><h2>Proof, not promises.</h2><p>BuildCred submits a Primus task, generates a zkTLS attestation, and checks for its matching result on the Base Sepolia task contract.</p></div><span className="pending-pill">PRIMUS SERVER FLOW · TESTNET</span></section>
        <footer><span>© 2026 BUILDcred</span><span>Built for verifiable reputation <b>·</b> Privacy by default</span></footer>
      </div>
    </main>
  </div>;
}

export default App;
