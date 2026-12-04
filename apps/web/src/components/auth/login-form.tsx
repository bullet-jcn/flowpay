"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

const inputClassName =
  "mt-2 min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-base outline-brand focus-visible:outline-2";

export function LoginForm() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setSubmitting(true);
    setMessage("");

    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (response.ok) {
        router.replace("/dashboard");
        return;
      }

      if (response.status === 401) {
        setMessage("邮箱或密码不正确。");
      } else if (response.status === 429) {
        setMessage("登录尝试次数过多，请稍后再试。");
      } else {
        setMessage("暂时无法登录，请稍后重试。");
      }
    } catch {
      setMessage("暂时无法连接登录服务，请稍后重试。");
    }

    setSubmitting(false);
  }

  return (
    <form method="post" className="grid gap-5" onSubmit={signIn}>
      <label className="block font-medium">
        企业邮箱
        <input
          className={inputClassName}
          name="email"
          type="email"
          autoComplete="username"
          required
        />
      </label>
      <label className="block font-medium">
        密码
        <input
          className={inputClassName}
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      {message && <p className="text-sm text-red-800" role="alert">{message}</p>}
      <button
        type="submit"
        className="action-link w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
        disabled={submitting}
      >
        {submitting ? "正在登录…" : "登录"}
      </button>
    </form>
  );
}
