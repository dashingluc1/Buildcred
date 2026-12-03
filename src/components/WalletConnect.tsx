import { useEffect, useState } from "react";
import { ethers } from "ethers";
import { Wallet, LogOut, RefreshCw } from "lucide-react";

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
      on?: (event: string, listener: (...args: unknown[]) => void) => void;
      removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
    };
  }
}

const BASE_SEPOLIA = {
  chainId: "0x14a34",
  chainName: "Base Sepolia",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: ["https://sepolia.base.org"],
  blockExplorerUrls: ["https://sepolia-explorer.base.org"]
};

export default function WalletConnect() {
  const [address, setAddress] = useState("");
  const [balance, setBalance] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function refreshWallet(account?: string) {
    if (!window.ethereum) return;
    const provider = new ethers.providers.Web3Provider(window.ethereum as ethers.providers.ExternalProvider, "any");
    const selected = account || (await provider.listAccounts())[0];
    if (!selected) { setAddress(""); setBalance(""); return; }
    const network = await provider.getNetwork();
    if (network.chainId !== 84532) {
      setMessage("Switch TokenPocket to Base Sepolia to continue.");
      setAddress(selected);
      setBalance("");
      return;
    }
    const amount = await provider.getBalance(selected);
    setAddress(selected);
    setBalance(Number(ethers.utils.formatEther(amount)).toFixed(4));
    setMessage("Connected to Base Sepolia");
  }

  async function connect() {
    if (!window.ethereum) {
      setMessage("Open BuildCred in TokenPocket's DApp browser to connect your wallet.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      await window.ethereum.request({ method: "eth_requestAccounts" });
      try {
        await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: BASE_SEPOLIA.chainId }] });
      } catch (switchError) {
        const code = (switchError as { code?: number }).code;
        if (code === 4902) {
          await window.ethereum.request({ method: "wallet_addEthereumChain", params: [BASE_SEPOLIA] });
        } else {
          throw switchError;
        }
      }
      await refreshWallet();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Wallet connection failed.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const onAccountsChanged = (accounts: unknown) => {
      const list = accounts as string[];
      if (list?.[0]) void refreshWallet(list[0]);
      else { setAddress(""); setBalance(""); setMessage("Wallet disconnected"); }
    };
    const onChainChanged = () => { void refreshWallet(); };
    window.ethereum?.on?.("accountsChanged", onAccountsChanged);
    window.ethereum?.on?.("chainChanged", onChainChanged);
    return () => {
      window.ethereum?.removeListener?.("accountsChanged", onAccountsChanged);
      window.ethereum?.removeListener?.("chainChanged", onChainChanged);
    };
  }, []);

  return <div className="wallet-connect">
    {address ? (
      <div className="wallet-connected">
        <span className="wallet-balance">{balance} ETH</span>
        <span className="wallet-address">{address.slice(0, 6)}…{address.slice(-4)}</span>
        <button type="button" className="wallet-action" onClick={() => { setAddress(""); setBalance(""); setMessage("Disconnected in BuildCred. TokenPocket remains connected."); }} aria-label="Disconnect wallet"><LogOut size={15}/></button>
      </div>
    ) : (
      <button type="button" className="wallet-button" onClick={connect} disabled={busy}>
        {busy ? <RefreshCw className="spin" size={15}/> : <Wallet size={15}/>}
        {busy ? "Connecting…" : "Connect wallet"}
      </button>
    )}
    {message && <span className="wallet-message">{message}</span>}
  </div>;
}
