import { ethers } from "ethers";
import { PrimusNetwork } from "@primuslabs/network-core-sdk";

const GITHUB_API = process.env.GITHUB_API_BASE ?? "https://api.github.com";

export async function createGitHubReputationAttestation(username: string, minimumRepos: number) {
  const privateKey = process.env.PRIVATE_KEY;
  const configuredAddress = process.env.ADDRESS;
  const rpcUrl = process.env.PRIMUS_RPC_URL;
  const chainId = Number(process.env.PRIMUS_CHAIN_ID ?? 84532);

  if (!privateKey || !configuredAddress || !rpcUrl) {
    throw new Error("Primus backend wallet is not configured. Add PRIVATE_KEY, ADDRESS and PRIMUS_RPC_URL to the server environment.");
  }
  if (!ethers.utils.isAddress(configuredAddress)) {
    throw new Error("The configured backend wallet address is invalid.");
  }

  const response = await fetch(`${GITHUB_API}/users/${encodeURIComponent(username)}`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "BuildCred-Primus" },
    signal: AbortSignal.timeout(15000)
  });
  if (response.status === 404) throw new Error("GitHub profile not found.");
  if (!response.ok) throw new Error("GitHub could not provide the public profile data.");
  const profile = await response.json() as { login: string; public_repos: number };

  const provider = new ethers.providers.JsonRpcProvider(rpcUrl);
  const wallet = new ethers.Wallet(privateKey, provider);
  if (wallet.address.toLowerCase() !== configuredAddress.toLowerCase()) {
    throw new Error("ADDRESS does not match the server wallet derived from PRIVATE_KEY.");
  }

  const primus = new PrimusNetwork();
  await primus.init(wallet, chainId);
  const submitTaskParams = { address: configuredAddress };
  const task = await primus.submitTask(submitTaskParams);
  const attestations = await primus.attest({
    ...submitTaskParams,
    ...task,
    requests: [{
      url: `${GITHUB_API}/users/${encodeURIComponent(username)}`,
      method: "GET",
      header: { Accept: "application/vnd.github+json", "User-Agent": "BuildCred-Primus" },
      body: ""
    }],
    responseResolves: [[
      { keyName: "githubUsername", parseType: "json", parsePath: "$.login" },
      { keyName: "minimumPublicRepositoriesMet", parseType: "json", parsePath: "$.public_repos", op: ">=", value: String(minimumRepos) }
    ]],
    attMode: { algorithmType: "proxytls", resultType: "plain" }
  });

  const attestation = attestations?.[0];
  if (!attestation?.taskId || !attestation?.reportTxHash) {
    throw new Error("Primus did not return a complete attestation record.");
  }

  // Primus' official Base Sepolia example verifies with the taskId returned
  // inside the attestation record, alongside its report transaction hash.
  const settled = await primus.verifyAndPollTaskResult({
    taskId: attestation.taskId,
    reportTxHash: attestation.reportTxHash,
    timeoutMs: 120000
  });

  const matchingOnChainResult = settled.find(
    (result) => result.taskId === attestation.taskId && Boolean(result.attestation)
  );
  if (!matchingOnChainResult) {
    throw new Error("No matching attestation result was found on-chain.");
  }

  return {
    source: "github",
    username: profile.login,
    minimumRepositories: minimumRepos,
    taskId: attestation.taskId,
    taskTxHash: task.taskTxHash,
    reportTxHash: attestation.reportTxHash,
    onChainResultFound: true,
    onChainResultCount: settled.length
  };
}
