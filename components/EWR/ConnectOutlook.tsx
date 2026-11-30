"use client";

import { useEffect, useState } from "react";
import { Mail, CheckCircle2, Loader2, Unlink } from "lucide-react";

type OutlookStatus = {
  connected: boolean;
  email: string | null;
  connectedAt: string | null;
};

export default function ConnectOutlook() {
  const [status, setStatus] = useState<OutlookStatus | null>(null);

  const [loading, setLoading] = useState(true);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState("");

  async function fetchStatus() {
    try {
      setError("");

      const response = await fetch("/api/auth/microsoft/status", {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Unable to retrieve Outlook status");
      }

      const data = await response.json();

      setStatus(data);
    } catch {
      setError("Unable to check Outlook connection.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchStatus();
  }, []);

  function handleConnect() {
    window.location.href = "/api/auth/microsoft/connect";
  }

  async function handleDisconnect() {
    const confirmed = window.confirm(
      "Are you sure you want to disconnect your Outlook account?",
    );

    if (!confirmed) return;

    setDisconnecting(true);
    setError("");

    try {
      const response = await fetch("/api/auth/microsoft/disconnect", {
        method: "POST",
      });

      if (!response.ok) {
        throw new Error("Unable to disconnect Outlook");
      }

      setStatus({
        connected: false,
        email: null,
        connectedAt: null,
      });
    } catch {
      setError("Unable to disconnect Outlook.");
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-3">
      <div className="flex items-center gap-2">
        <Mail className="h-5 w-5 text-blue-600" />

        <span className="text-sm font-semibold text-zinc-900">
          Microsoft Outlook
        </span>
      </div>

      {loading ? (
        <div className="mt-3 flex items-center gap-2 text-xs text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Checking connection...
        </div>
      ) : status?.connected ? (
        <>
          <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-green-600">
            <CheckCircle2 className="h-4 w-4" />
            Connected
          </div>

          <p
            className="mt-1 truncate text-xs text-zinc-500"
            title={status.email ?? ""}
          >
            {status.email}
          </p>

          <button
            type="button"
            onClick={handleDisconnect}
            disabled={disconnecting}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-zinc-200 px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50"
          >
            {disconnecting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Unlink className="h-4 w-4" />
            )}
            Disconnect Outlook
          </button>
        </>
      ) : status ? (
        <>
          <p className="mt-2 text-xs text-zinc-500">
            Connect your company email to send Extra Work Reports directly from
            Outlook.
          </p>

          <button
            type="button"
            onClick={handleConnect}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-blue-700"
          >
            <Mail className="h-4 w-4" />
            Connect Outlook
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void fetchStatus();
          }}
          className="mt-3 text-xs text-blue-600 hover:underline"
        >
          Retry connection check
        </button>
      )}

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
