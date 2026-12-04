import { ethers } from "ethers";
import { PrimusNetwork } from "@primuslabs/network-core-sdk";

const GITHUB_API = process.env.GITHUB_API_BASE ?? "https://api.github.com";

export class ProofValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProofValidationError";
  }
}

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
  if (chainId !== 84532) {
    throw new Error("BuildCred is configured for Base Sepolia (chain ID 84532). Check PRIMUS_CHAIN_ID.");
  }

  const response = await fetch(`${GITHUB_API}/users/${encodeURIComponent(username)}`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "BuildCred-Primus", ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) },
    signal: AbortSignal.timeout(15000)
  });
  if (response.status === 404) throw new ProofValidationError("GitHub profile not found.");
  if (!response.ok) throw new Error(`GitHub could not provide the public profile data (HTTP ${response.status}).`);
  const profile = await response.json() as { login: string; public_repos: number };

  if (!Number.isSafeInteger(profile.public_repos) || profile.public_repos < 0) {
    throw new Error("GitHub returned an invalid public repository count.");
  }
  if (profile.public_repos < minimumRepos) {
    throw new ProofValidationError(
      `This GitHub account has ${profile.public_repos} public repositories, below the selected threshold of ${minimumRepos}. Lower the threshold or use an account that meets it. No Primus task was submitted.`
    );
  }

  const provider = new ethers.providers.JsonRpcProvider(rpcUrl);
  const wallet = new ethers.Wallet(privateKey, provider);
  if (wallet.address.toLowerCase() !== configuredAddress.toLowerCase()) {
    throw new Error("ADDRESS does not match the server wallet derived from PRIVATE_KEY.");
  }

  const primus = new PrimusNetwork();
  // Match Primus' official Base Sepolia integration example: native backend mode.
  await primus.init(wallet, chainId, "native", "BuildCred");

  const submitTaskParams = { address: configuredAddress };
  const task = await primus.submitTask(submitTaskParams);
  if (!task?.taskId || !task.taskTxHash || !Array.isArray(task.taskAttestors) || task.taskAttestors.length === 0) {
    throw new Error("Primus task submission did not return a valid task ID, transaction hash and attestor list.");
  }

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

  // Primus' official Base Sepolia example verifies using the taskId and reportTxHash
  // returned inside the attestation record, not the original submitTask object.
  const settled = await primus.verifyAndPollTaskResult({
    taskId: attestation.taskId,
    reportTxHash: attestation.reportTxHash,
    timeoutMs: 120000
  });

  const matchingOnChainResult = settled.find(
    (result) => result.taskId === attestation.taskId && Boolean(result.attestation)
  );
  if (!matchingOnChainResult) {
    throw new Error("Primus completed attestation but no matching result was found on the Base Sepolia task contract.");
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
