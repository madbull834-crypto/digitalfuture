import React, { useEffect, useState } from "react";
import { LogOut } from "lucide-react";

const signedOutKey = "digital-future:signed-out";

export function useWalletSession() {
  const [account, setAccount] = useState("");

  useEffect(() => {
    const wallet = window.ethereum;
    if (!wallet) return;
    let revision = 0;
    function changed(accounts) {
      revision++;
      setAccount(localStorage.getItem(signedOutKey) ? "" : accounts[0] ?? "");
    }
    async function sync() {
      const request = ++revision;
      if (localStorage.getItem(signedOutKey)) return setAccount("");
      const accounts = await wallet.request({ method: "eth_accounts" }).catch(() => []);
      if (request === revision) changed(accounts);
    }
    function storage(event) {
      if (event.key === signedOutKey) sync();
    }
    function restore(event) {
      if (event.persisted) sync();
    }
    sync();
    wallet.on?.("accountsChanged", changed);
    window.addEventListener("storage", storage);
    window.addEventListener("pageshow", restore);
    return () => {
      revision++;
      wallet.removeListener?.("accountsChanged", changed);
      window.removeEventListener("storage", storage);
      window.removeEventListener("pageshow", restore);
    };
  }, []);

  async function connectWallet() {
    if (!window.ethereum) throw new Error("Install an EVM wallet to connect.");
    const [address] = await window.ethereum.request({ method: "eth_requestAccounts" });
    if (!address) throw new Error("Select a wallet account to connect.");
    localStorage.removeItem(signedOutKey);
    setAccount(address);
  }

  function signOut() {
    localStorage.setItem(signedOutKey, "1");
    setAccount("");
  }

  return { account, connectWallet, signOut };
}

export function SignOut({ account, onClick, disabled }) {
  return <button type="button" className="wallet-button sign-out" onClick={onClick} disabled={disabled}
    title={account}><LogOut size={16} aria-hidden="true"/>Sign out</button>;
}
