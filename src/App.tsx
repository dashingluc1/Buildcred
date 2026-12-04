import { useEffect, useMemo, useState } from "react";
import WalletConnect from "./components/WalletConnect";
import {
  Activity, ArrowUpRight, BadgeCheck, Github, ShieldCheck, Sparkles,
  LockKeyhole, RefreshCw, CircleAlert, CheckCircle2, Copy, ExternalLink,
  Download, Trash2, FileJson, Database, Eye, Wallet
} from "lucide-react";

type Profile = {
  login: string; name: string | null; avatarUrl: string; bio: string | null;
  profileUrl: string; publicRepos: number; followers: number; following: number;
  createdAt: string; fetchedAt: string;
};
type ProofRecord = {
  username: string; minimumRepos: number; taskId: string; transaction: string;
  taskTxHash: string; createdAt: string; onChainResultFound: true;
};

const navItems = ["Overview", "Credentials", "Proof centre", "Privacy"];
const HISTORY_KEY = "buildcred-proof-history";
const PROFILE_KEY = "buildcred-cached-profile";
const THRESHOLD_KEY = "buildcred-threshold";

function readHistory(): ProofRecord[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is ProofRecord =>
      item && typeof item === "object" &&
      typeof item.username === "string" &&
      Number.isInteger(item.minimumRepos) &&
      typeof item.taskId === "string" &&
      typeof item.transaction === "string" &&
      typeof item.createdAt === "string" &&
      item.onChainResultFound === true
    ).slice(0, 10);
  } catch { return []; }
}

function readProfile(): Profile | null {
  try {
    const value = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? "null") as Profile | null;
    if (!value || typeof value.login !== "string" || !Number.isInteger(value.publicRepos)) return null;
    return value;
  } catch { return null; }
}

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function App() {
  const [active, setActive] = useState("Overview");
  const [username, setUsername] = useState(() => readProfile()?.login ?? "");
  const [profile, setProfile] = useState<Profile | null>(() => readProfile());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [threshold, setThreshold] = useState(() => { const saved = localStorage.getItem(THRESHOLD_KEY); return saved && Number(saved) <= 5 ? saved : "5"; });
  const [copied, setCopied] = useState(false);
  const [proofBusy, setProofBusy] = useState(false);
  const [proofResult, setProofResult] = useState<ProofRecord | null>(() => readHistory()[0] ?? null);
  const [proofError, setProofError] = useState("");
  const [proofHistory, setProofHistory] = useState<ProofRecord[]>(() => readHistory());
  const claim = profile
    ? `GitHub profile has at least ${threshold || "—"} public repositories`
    : "Connect a GitHub profile to define a repository-count claim.";
  const validThreshold = /^\\d+$/.test(threshold) && Number(threshold) >= 1 && Number(threshold) <= 500;
  const thresholdMet = Boolean(profile && validThreshold && Number(threshold) <= profile.publicRepos);
  const latest = proofHistory[0] ?? null;

  useEffect(() => {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(proofHistory)); } catch { /* Storage may be disabled by the browser. */ }
  }, [proofHistory]);
  useEffect(() => {
    try {
      if (profile) localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
      else localStorage.removeItem(PROFILE_KEY);
    } catch { /* Public profile caching is optional. */ }
  }, [profile]);
  useEffect(() => {
    try { localStorage.setItem(THRESHOLD_KEY, threshold); } catch { /* Threshold caching is optional. */ }
  }, [threshold]);

  const joined = useMemo(
    () => profile ? new Date(profile.createdAt).toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "",
    [profile]
  );

  async function lookup(event?: React.FormEvent) {
    event?.preventDefault();
    if (!username.trim()) return;
    setLoading(true); setError(""); setProofError("");
    try {
      const response = await fetch(`/api/github/${encodeURIComponent(username.trim())}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Profile lookup failed.");
      const nextProfile = { ...data.profile, fetchedAt: data.fetchedAt } as Profile;
      setProfile(nextProfile);
      setUsername(nextProfile.login);
      const suggestedThreshold = Math.min(25, Math.max(1, nextProfile.publicRepos));
      setThreshold(String(suggestedThreshold));
    } catch (err) {
      setProfile(null);
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally { setLoading(false); }
  }

  async function generateProof() {
    if (!profile) { setProofError("Connect a public GitHub profile first."); setActive("Overview"); return; }
    if (!validThreshold) { setProofError("Choose a whole-number threshold from 1 to 500."); return; }
    if (!thresholdMet) { setProofError(`This account has ${profile.publicRepos} public repositories. Lower the threshold before submitting; no proof task has been sent.`); return; }
    setProofBusy(true); setProofError(""); setProofResult(null);
    try {
      const response = await fetch("/api/primus/github-proof", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: profile.login, minimumRepos: Number(threshold) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Primus proof request failed.");
      const result = data.result as Record<string, unknown>;
      if (result.onChainResultFound !== true || typeof result.taskId !== "string" || typeof result.reportTxHash !== "string") {
        throw new Error("Primus did not return a complete matching on-chain result. No credential was saved.");
      }
      const record: ProofRecord = {
        username: profile.login,
        minimumRepos: Number(threshold),
        taskId: result.taskId,
        transaction: result.reportTxHash,
        taskTxHash: typeof result.taskTxHash === "string" ? result.taskTxHash : "",
        createdAt: new Date().toISOString(),
        onChainResultFound: true
      };
      setProofResult(record);
      setProofHistory(current => [record, ...current.filter(item => item.taskId !== record.taskId)].slice(0, 10));
      setActive("Proof centre");
    } catch (err) {
      setProofError(err instanceof Error ? err.message : "Proof generation failed.");
    } finally { setProofBusy(false); }
  }

  async function copyText(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { setError("Clipboard access is unavailable in this browser. You can still export the JSON record."); }
  }

  function credentialSummary(record: ProofRecord) {
    return [
      "BUILDCRED — VERIFIED TESTNET CREDENTIAL",
      `GitHub account: @${record.username}`,
      `Claim: at least ${record.minimumRepos} public repositories`,
      "Verification: matching Primus result found on Base Sepolia",
      `Task ID: ${record.taskId}`,
      `Report transaction: ${record.transaction}`,
      `Verified at: ${new Date(record.createdAt).toISOString()}`,
      "Scope: public repository count only; not code quality, private contributions, or identity ownership."
    ].join("\\n");
  }

  function exportRecord(record: ProofRecord) {
    downloadJson(`buildcred-${record.username}-credential.json`, {
      application: "BuildCred", network: "Base Sepolia", credentialType: "GitHub public repository count",
      ...record, scope: "Public repository count only. Does not prove code quality, private contribution history, or identity ownership."
    });
  }

  function exportHistory() {
    downloadJson("buildcred-proof-history.json", {
      application: "BuildCred", network: "Base Sepolia", exportedAt: new Date().toISOString(), records: proofHistory
    });
  }

  function clearLocalData() {
    if (!window.confirm("Clear the saved GitHub profile, threshold and all proof history from this device? This cannot be undone.")) return;
    setProofHistory([]); setProofResult(null); setProfile(null); setUsername(""); setThreshold("5");
    localStorage.removeItem(HISTORY_KEY);
    localStorage.removeItem(PROFILE_KEY);
    localStorage.removeItem(THRESHOLD_KEY);
    setError(""); setProofError(""); setActive("Overview");
  }

  const renderHistory = () => proofHistory.length ? (
    <div className="history-list">
      {proofHistory.map(item => (
        <article className="history-item" key={item.taskId}>
          <div className="history-status"><CheckCircle2 size={16}/><div><b>@{item.username}</b><small>At least {item.minimumRepos} public repositories · {new Date(item.createdAt).toLocaleString()}</small></div></div>
          <span className="history-task">Task: {item.taskId}</span>
          <a href={`https://base-sepolia.blockscout.com/tx/${item.transaction}`} target="_blank" rel="noreferrer">View confirmed report transaction <ExternalLink size={13}/></a>
        </article>
      ))}
    </div>
  ) : <div className="history-empty">No successful proofs saved on this device yet. A record appears here only after Primus returns a matching Base Sepolia result.</div>;

  const renderCredential = (record: ProofRecord) => (
    <div className="credential-card">
      <div className="credential-card-top"><span><ShieldCheck size={18}/> BUILDCRED CREDENTIAL</span><b><CheckCircle2 size={15}/> VERIFIED ON TESTNET</b></div>
      <h3>@{record.username}</h3>
      <p>At least <strong>{record.minimumRepos}</strong> public GitHub repositories</p>
      <div className="credential-details">
        <span>NETWORK<strong>Base Sepolia</strong></span>
        <span>VERIFICATION<strong>Primus zkTLS result</strong></span>
        <span>DATE<strong>{new Date(record.createdAt).toLocaleString()}</strong></span>
      </div>
      <div className="credential-hash"><small>TASK ID</small><code>{record.taskId}</code></div>
      <div className="credential-hash"><small>REPORT TRANSACTION</small><code>{record.transaction}</code></div>
      <div className="credential-actions">
        <button className="secondary-button" onClick={() => void copyText(credentialSummary(record))}><Copy size={15}/>{copied ? "Copied" : "Copy credential"}</button>
        <button className="secondary-button" onClick={() => exportRecord(record)}><Download size={15}/>Download JSON</button>
        <a className="secondary-button link-button" href={`https://base-sepolia.blockscout.com/tx/${record.transaction}`} target="_blank" rel="noreferrer">View on explorer <ExternalLink size={13}/></a>
      </div>
      <small className="credential-disclaimer">This testnet credential verifies a public repository-count condition only. It does not establish code quality, private contributions, or ownership of the GitHub account.</small>
    </div>
  );

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#overview" onClick={() => setActive("Overview")}><span className="brand-mark"><ShieldCheck size={21}/></span><span>build<span className="brand-light">cred</span><small>PROOF OF YOUR WORK</small></span></a>
      <div className="workspace-label">WORKSPACE</div>
      <nav>{navItems.map((item, i) => <button key={item} className={active === item ? "nav-link active" : "nav-link"} onClick={() => setActive(item)}>{[<Activity size={17}/>,<BadgeCheck size={17}/>,<ShieldCheck size={17}/>,<LockKeyhole size={17}/>][i]}<span>{item}</span>{item === "Proof centre" && <i className="nav-dot"/>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="secure-note"><LockKeyhole size={16}/><span><b>Privacy first</b><small>Public evidence. Minimal storage.</small></span></div><div className="version">BUILD 1.0 · TESTNET</div></div>
    </aside>
    <main className="main">
      <header className="topbar">
        <div className="mobile-brand"><ShieldCheck size={20}/> buildcred</div>
        <div className="breadcrumb">Workspace <span>/</span> {active}</div>
        <div className="top-actions"><WalletConnect/><span className="status-pill"><i/> Base Sepolia testnet</span><div className="avatar-mini">BC</div></div>
      </header>
      <nav className="mobile-nav" aria-label="Main navigation">{navItems.map(item => <button key={item} className={active === item ? "active" : ""} onClick={() => setActive(item)}>{item}</button>)}</nav>
      <div className="content">
        {active === "Overview" && <>
          <section className="welcome"><div><div className="eyebrow"><Sparkles size={14}/> CREDENTIALS THAT CARRY PROOF</div><h1>Your work speaks.<br/><em>Now prove it.</em></h1><p>Build a reputation backed by real evidence. Share what matters, keep the rest private.</p></div><div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-shield"><ShieldCheck size={52}/></div><span className="orbit-tag tag-top">VERIFIABLE</span><span className="orbit-tag tag-bottom">PRIVATE BY DESIGN</span></div></section>
          <section className="stats-grid">
            <div className="stat-card"><span>CONNECTED IDENTITY</span><strong>{profile ? "01" : "00"}</strong><small>{profile ? "Public GitHub profile cached" : "No profile connected"}</small></div>
            <div className="stat-card"><span>PUBLIC REPOSITORIES</span><strong>{profile ? profile.publicRepos : "—"}</strong><small>Latest public GitHub lookup</small></div>
            <div className="stat-card"><span>PROOF RESULTS</span><strong>{String(proofHistory.length).padStart(2, "0")}</strong><small className="muted">Saved on this device</small></div>
          </section>
          <section className="work-grid">
            <div className="panel identity-panel"><div className="panel-heading"><div><div className="eyebrow">01 / SOURCE OF EVIDENCE</div><h2>Connect your work</h2></div><span className="source-icon"><Github size={19}/></span></div><p className="panel-copy">Enter a public GitHub username. BuildCred reads public profile details directly from GitHub — no password or private repository access.</p>
              <form className="connect-form" onSubmit={lookup}><label htmlFor="github">GITHUB USERNAME</label><div className="input-wrap"><Github size={17}/><input id="github" value={username} onChange={e => setUsername(e.target.value)} placeholder="e.g. octocat" autoCapitalize="none" autoCorrect="off"/><button type="submit" disabled={loading || !username.trim()}>{loading ? <RefreshCw className="spin" size={16}/> : "Check profile"}<ArrowUpRight size={15}/></button></div></form>
              {error && <div className="error-line"><CircleAlert size={15}/>{error}</div>}
              {profile && <div className="profile-result"><img src={profile.avatarUrl} alt=""/><div className="profile-info"><b>{profile.name || profile.login}</b><span>@{profile.login} · Joined {joined}</span><small>{profile.bio || "No public bio"} · {profile.publicRepos} public repositories</small></div><a href={profile.profileUrl} target="_blank" rel="noreferrer" aria-label="Open GitHub profile"><ExternalLink size={16}/></a></div>}
              <div className="trust-line"><CheckCircle2 size={14}/> Read-only public data <span>·</span> No GitHub password</div>
            </div>
            <div className="panel claim-panel"><div className="panel-heading"><div><div className="eyebrow">02 / SHAPE YOUR REPUTATION</div><h2>Build a credential</h2></div><span className="step-number">02</span></div><p className="panel-copy">Choose a public-repository threshold your GitHub account actually meets.</p><label>ATTESTED CLAIM</label><div className="claim-statement">{claim}</div><label htmlFor="threshold">MINIMUM PUBLIC REPOSITORIES</label><div className="threshold-control"><input id="threshold" type="number" min="1" max="500" value={threshold} onChange={e => setThreshold(e.target.value)}/><span>repositories</span></div>{profile && validThreshold && Number(threshold) > profile.publicRepos && <div className="threshold-warning">Your account currently has {profile.publicRepos}. Lower the threshold to avoid submitting an impossible claim.</div>}<div className="claim-preview"><span>DISCLOSURE PREVIEW</span><p>{claim}</p><small>Only this public-data condition is attested.</small></div><button className="secondary-button" onClick={() => void copyText(`BuildCred claim: ${claim}. GitHub: ${profile?.profileUrl ?? "not connected"}.`)} disabled={!profile}>{<Copy size={15}/>}{copied ? "Copied" : "Copy claim summary"}</button><button className="proof-button" onClick={generateProof} disabled={!profile || proofBusy || !validThreshold || !thresholdMet}>{proofBusy ? <><RefreshCw className="spin" size={15}/> Generating Primus proof…</> : <><ShieldCheck size={15}/> Generate real Primus proof</>}</button>{proofError && <div className="error-line"><CircleAlert size={15}/>{proofError}</div>}{proofResult && <div className="proof-result"><b><CheckCircle2 size={15}/> Matching Primus result confirmed</b><span>Task ID: {proofResult.taskId}</span><a href={`https://base-sepolia.blockscout.com/tx/${proofResult.transaction}`} target="_blank" rel="noreferrer">View report transaction <ExternalLink size={13}/></a></div>}</div>
          </section>
          <section className="proof-banner"><div className="proof-icon"><ShieldCheck size={24}/></div><div><div className="eyebrow">03 / CRYPTOGRAPHIC VERIFICATION</div><h2>Proof, not promises.</h2><p>BuildCred submits a Primus task, generates a zkTLS attestation, and checks for its matching result on the Base Sepolia task contract.</p></div><span className="pending-pill">PRIMUS · TESTNET</span></section>
          {latest && <section className="panel latest-panel"><div className="panel-heading"><div><div className="eyebrow">LATEST SUCCESSFUL RESULT</div><h2>You're already verified on testnet</h2></div><CheckCircle2 color="#a9df8b" size={22}/></div><p className="panel-copy">@{latest.username} met the threshold of {latest.minimumRepos} public repositories. Your task record is saved on this device.</p><button className="secondary-button" onClick={() => setActive("Credentials")}>Open credential <ArrowUpRight size={14}/></button></section>}
          <footer><span>© 2026 BUILDCRED</span><span>Verifiable reputation <b>·</b> Privacy by design</span></footer>
        </>}

        {active === "Credentials" && <>
          <section className="page-intro"><div className="eyebrow">YOUR VERIFIABLE RECORD</div><h1>Credentials</h1><p>A shareable record of a successful Primus result. Export it as JSON or open its Base Sepolia transaction.</p></section>
          {latest ? renderCredential(latest) : <section className="panel empty-panel"><ShieldCheck size={30}/><h2>No credential generated yet</h2><p>Connect your public GitHub profile on Overview, choose a repository threshold, then generate a real Primus proof.</p><button className="proof-button" onClick={() => setActive("Overview")}>Go to Overview <ArrowUpRight size={14}/></button></section>}
          <footer><span>© 2026 BUILDCRED</span><span>Base Sepolia testnet credential</span></footer>
        </>}

        {active === "Proof centre" && <>
          <section className="page-intro"><div className="eyebrow">PRIMUS ATTESTATION RECORDS</div><h1>Proof centre</h1><p>Review verified results, task IDs and Base Sepolia report transactions saved by this browser.</p></section>
          {latest && renderCredential(latest)}
          <section className="panel history-panel"><div className="panel-heading"><div><div className="eyebrow">RECENT VERIFICATION ACTIVITY</div><h2>Proof history</h2></div><span className="step-number">{proofHistory.length}</span></div><p className="panel-copy">Up to 10 successful results are saved locally on this device. They remain after refresh but are not synced to other devices.</p>{renderHistory()}<div className="history-actions"><button className="secondary-button" onClick={exportHistory} disabled={!proofHistory.length}><Download size={15}/>Export history JSON</button></div></section>
          {profile && <section className="panel"><h2>Ready for another proof?</h2><p className="panel-copy">Current profile: @{profile.login} · {profile.publicRepos} public repositories. The backend checks the selected threshold again before submitting a Primus task.</p><button className="proof-button" onClick={() => setActive("Overview")}>Review claim on Overview <ArrowUpRight size={14}/></button></section>}
          <footer><span>© 2026 BUILDCRED</span><span>Matching on-chain result required</span></footer>
        </>}

        {active === "Privacy" && <>
          <section className="page-intro"><div className="eyebrow">YOUR DATA, YOUR CHOICE</div><h1>Privacy & data</h1><p>BuildCred uses public GitHub evidence to request a specific repository-count attestation. Here is what the current version does and does not store.</p></section>
          <div className="privacy-grid">
            <section className="panel privacy-card"><Database size={22}/><h2>What BuildCred uses</h2><p>Public GitHub username, public repository count and the threshold you select. When you request a proof, the GitHub username and repository threshold are sent to the BuildCred backend; operational logs may include that username and threshold. The backend then requests public data from GitHub and uses Primus to attest to the selected condition.</p></section>
            <section className="panel privacy-card"><LockKeyhole size={22}/><h2>What stays private</h2><p>BuildCred does not ask for your GitHub password or access private repositories. The Primus signing wallet key stays in the server environment and is never placed in the browser.</p></section>
            <section className="panel privacy-card"><Wallet size={22}/><h2>Wallet connection</h2><p>Connecting TokenPocket is optional and currently displays your Base Sepolia address and balance. Primus task submission is signed by BuildCred’s server wallet, not by your personal wallet.</p></section>
            <section className="panel privacy-card"><Eye size={22}/><h2>Device storage</h2><p>This browser saves your public profile, selected threshold and up to 10 successful proof records in local storage. They are not cloud-synced and may be removed by clearing browser data.</p></section>
          </div>
          <section className="panel privacy-controls"><div><div className="eyebrow">LOCAL DATA CONTROL</div><h2>Export or clear your records</h2><p className="panel-copy">Export your proof history before clearing it. Clearing removes the cached profile, threshold and local proof records from this device; it cannot reverse an on-chain transaction.</p></div><div className="privacy-actions"><button className="secondary-button" onClick={exportHistory} disabled={!proofHistory.length}><FileJson size={15}/>Export proof history</button><button className="danger-button" onClick={clearLocalData}><Trash2 size={15}/>Clear this device's data</button></div></section>
          <footer><span>© 2026 BUILDCRED</span><span>Privacy details reflect the current testnet build</span></footer>
        </>}
      </div>
    </main>
  </div>;
}

export default App;
