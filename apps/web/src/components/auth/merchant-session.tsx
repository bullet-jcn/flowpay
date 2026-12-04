"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Brand } from "@/components/ui/brand";

type MerchantCompany = {
  id: string;
  name: string;
  role: "OWNER" | "FINANCE";
};

type MerchantIdentity = {
  user: { id: string; name: string; email: string };
  companies: MerchantCompany[];
};

type MerchantState =
  | { status: "loading" | "error" }
  | { status: "ready"; identity: MerchantIdentity; companyId: string | null };

type MerchantSessionContextValue = {
  identity: MerchantIdentity;
  activeCompany: MerchantCompany | undefined;
  selectCompany: (companyId: string) => void;
  signOut: () => Promise<void>;
  signingOut: boolean;
  signOutFailed: boolean;
};

const MerchantSessionContext = createContext<MerchantSessionContextValue | null>(null);

function companyStorageKey(userId: string) {
  return `flowpay:company:${userId}`;
}

function initialCompanyId({ user, companies }: MerchantIdentity) {
  try {
    const savedId = sessionStorage.getItem(companyStorageKey(user.id));
    if (savedId && companies.some((company) => company.id === savedId)) return savedId;
  } catch {
    // Company selection still works when browser storage is disabled.
  }
  return companies[0]?.id ?? null;
}

function rememberCompany(userId: string, companyId: string | null) {
  try {
    const key = companyStorageKey(userId);
    if (companyId === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, companyId);
  } catch {
    // Browser storage is optional for the current selection.
  }
}

export function useMerchantSession() {
  const session = useContext(MerchantSessionContext);
  if (!session) throw new Error("MerchantSession is required");
  return session;
}

export function MerchantSession({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<MerchantState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadSession() {
      try {
        const response = await fetch("/api/v1/me", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        if (response.status === 401) {
          router.replace("/login");
          return;
        }

        if (!response.ok) throw new Error("Could not load the merchant session");

        const identity: MerchantIdentity = await response.json();
        if (!controller.signal.aborted) {
          setState({ status: "ready", identity, companyId: initialCompanyId(identity) });
        }
      } catch {
        if (!controller.signal.aborted) setState({ status: "error" });
      }
    }

    void loadSession();
    return () => controller.abort();
  }, [attempt, router]);

  if (state.status !== "ready") {
    return (
      <main className="mx-auto grid min-h-dvh max-w-sm content-center px-5 text-center">
        <Brand />
        {state.status === "error" ? (
          <div className="mt-5">
            <h1 className="font-semibold" role="alert">暂时无法加载商户工作空间</h1>
            <button
              type="button"
              className="action-link mt-4 cursor-pointer"
              onClick={() => {
                setState({ status: "loading" });
                setAttempt((previous) => previous + 1);
              }}
            >
              重试
            </button>
          </div>
        ) : (
          <p className="mt-5 text-muted" role="status">正在验证登录状态…</p>
        )}
      </main>
    );
  }

  const { identity, companyId } = state;
  const activeCompany = identity.companies.find((company) => company.id === companyId);

  function selectCompany(nextCompanyId: string) {
    if (!identity.companies.some((company) => company.id === nextCompanyId)) return;
    rememberCompany(identity.user.id, nextCompanyId);
    setState({ status: "ready", identity, companyId: nextCompanyId });
  }

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutFailed(false);

    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });

      if (response.ok || response.status === 401) {
        rememberCompany(identity.user.id, null);
        setState({ status: "loading" });
        router.replace("/login");
        return;
      }
    } catch {
      // Keep the current view available so logout can be retried.
    }

    setSignOutFailed(true);
    setSigningOut(false);
  }

  return (
    <MerchantSessionContext.Provider
      value={{ identity, activeCompany, selectCompany, signOut, signingOut, signOutFailed }}
    >
      {children}
    </MerchantSessionContext.Provider>
  );
}
