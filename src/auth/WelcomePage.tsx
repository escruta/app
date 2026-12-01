import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { DitherHalftoneBackground } from "@/components";
import { Alert, Button, Divider, Spinner, TextField } from "@/components/ui";
import { BACKEND_BASE_URL } from "@/config";
import { useAuth, useShortcut } from "@/hooks";
import { appFetch } from "@/lib/http";

type Step = "email" | "code" | "name";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_COOLDOWN_SECONDS = 30;

async function parseError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.message === "string" && data.message) return data.message;
    if (typeof data?.detail === "string" && data.detail) return data.detail;
  } catch {}
  return "";
}

export function WelcomePage() {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const { setSessionToken } = useAuth();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const finishWithSession = async (token: string, expiresIn?: number) => {
    await setSessionToken(token, expiresIn);
    navigate("/", { replace: true });
  };

  const requestCode = async (targetEmail: string) => {
    setPending(true);
    setError("");
    try {
      const response = await appFetch(new URL("/auth/request-code", BACKEND_BASE_URL), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail }),
      });
      if (!response.ok) {
        const detail = await parseError(response);
        setError(detail || "Could not send the verification code. Please try again.");
        return false;
      }
      setCooldown(RESEND_COOLDOWN_SECONDS);
      return true;
    } catch {
      setError("Could not reach the server. Please check your connection and try again.");
      return false;
    } finally {
      setPending(false);
    }
  };

  const handleEmailSubmit = async () => {
    const trimmed = email.trim();
    if (!EMAIL_RE.test(trimmed)) {
      setError("Please enter a valid email address.");
      return;
    }
    setEmail(trimmed);
    const ok = await requestCode(trimmed);
    if (ok) {
      setCode("");
      setStep("code");
    }
  };

  const handleCodeSubmit = async () => {
    const trimmedCode = code.trim();
    if (!trimmedCode) {
      setError("Please enter the verification code.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const response = await appFetch(new URL("/auth/verify-code", BACKEND_BASE_URL), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: trimmedCode }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const detail =
          (data && (data.message || data.detail)) ||
          "The code is invalid or has expired. Please try again.";
        setError(typeof detail === "string" ? detail : "The code is invalid or has expired.");
        return;
      }
      if (data?.newUser) {
        setVerificationToken(data.verificationToken || "");
        setName("");
        setStep("name");
        return;
      }
      const token = data?.session?.token;
      if (!token) {
        setError("Something went wrong while signing in. Please try again.");
        return;
      }
      await finishWithSession(token, data.session.expiresIn);
    } catch {
      setError("Could not reach the server. Please check your connection and try again.");
    } finally {
      setPending(false);
    }
  };

  const handleNameSubmit = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Please enter your name.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const response = await appFetch(new URL("/auth/complete-registration", BACKEND_BASE_URL), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, verificationToken, name: trimmedName }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.token) {
        const detail =
          (data && (data.message || data.detail)) ||
          "Could not create your account. Please try again.";
        setError(typeof detail === "string" ? detail : "Could not create your account.");
        return;
      }
      await finishWithSession(data.token, data.expiresIn);
    } catch {
      setError("Could not reach the server. Please check your connection and try again.");
    } finally {
      setPending(false);
    }
  };

  const handleResend = async () => {
    await requestCode(email);
  };

  const handleEmailKeyDown = useShortcut(
    "dialog-confirm",
    () => {
      void handleEmailSubmit();
    },
    { enabled: !pending },
  );

  const handleCodeKeyDown = useShortcut(
    "dialog-confirm",
    () => {
      void handleCodeSubmit();
    },
    { enabled: !pending },
  );

  const handleNameKeyDown = useShortcut(
    "dialog-confirm",
    () => {
      void handleNameSubmit();
    },
    { enabled: !pending },
  );

  return (
    <div
      ref={containerRef}
      data-tauri-drag-region
      className="relative flex h-screen flex-col items-center justify-center gap-10 overflow-hidden bg-white px-6 app-region-drag select-none dark:bg-gray-950"
    >
      <title>Welcome - Escruta</title>
      <DitherHalftoneBackground variant="welcome" interactionTargetRef={containerRef} />

      <div className="relative z-10 w-full max-w-xs text-left app-region-no-drag">
        {step === "email" && (
          <div className="flex flex-col gap-2">
            <div className="mb-2 flex flex-col gap-1">
              <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                Welcome to <span className="font-semibold">Escruta</span>
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                We&apos;ll send a verification code to your email.
              </p>
            </div>
            <TextField
              id="email"
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={handleEmailKeyDown}
              placeholder="you@example.com"
              autoFocus
              autoComplete="email"
              disabled={pending}
            />
            <Button
              onClick={handleEmailSubmit}
              disabled={pending || !email.trim()}
              className="w-full"
              icon={pending ? <Spinner size={16} className="text-white" /> : null}
            >
              {pending ? "Sending code…" : "Continue with email"}
            </Button>
          </div>
        )}

        {step === "code" && (
          <div className="flex flex-col gap-2">
            <p className="mb-2 text-sm text-gray-500 dark:text-gray-400">
              Sent to <span className="font-semibold select-text">{email}</span>
            </p>
            <TextField
              id="code"
              label="Verification code"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={handleCodeKeyDown}
              placeholder="Enter the 6-digit code"
              autoFocus
              autoComplete="one-time-code"
              disabled={pending}
            />
            <Button
              onClick={handleCodeSubmit}
              disabled={
                pending || !code.trim() || code.trim().length < 6 || !/^\d+$/.test(code.trim())
              }
              icon={pending ? <Spinner size={16} className="text-white" /> : null}
            >
              {pending ? "Verifying…" : "Verify code"}
            </Button>
            <Button onClick={handleResend} disabled={pending || cooldown > 0} variant="secondary">
              {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
            </Button>
            <Divider className="mx-6 opacity-60" />
            <Button
              onClick={() => {
                setStep("email");
                setError("");
              }}
              disabled={pending}
              variant="secondary"
            >
              Use a different email
            </Button>
          </div>
        )}

        {step === "name" && (
          <div className="flex flex-col gap-2">
            <p className="mb-2 text-sm text-gray-500 dark:text-gray-400">
              Your email <span className="font-semibold select-text">{email}</span> is verified.
            </p>
            <TextField
              id="name"
              label="Your name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={handleNameKeyDown}
              placeholder="What should we call you?"
              autoFocus
              autoComplete="name"
              disabled={pending}
            />
            <Button
              onClick={handleNameSubmit}
              disabled={pending || !name.trim()}
              icon={pending ? <Spinner size={16} className="text-white" /> : null}
            >
              {pending ? "Creating account…" : "Create account"}
            </Button>
            <Button
              onClick={() => {
                setStep("email");
                setError("");
              }}
              variant="secondary"
            >
              Use a different email
            </Button>
          </div>
        )}

        {error && <Alert variant="danger" message={error} className="mt-3" />}
      </div>
    </div>
  );
}
