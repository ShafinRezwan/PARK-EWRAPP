"use client";

import { useEffect, useState } from "react";
import { X, Send, FileText, Loader2, AlertTriangle } from "lucide-react";

export type EwrEmailData = {
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  confirmResend?: boolean;
};

type SendEwrModalProps = {
  jobNumber: string;
  jobName: string;
  ewrNumber: string;
  onClose: () => void;
  onSend: (data: EwrEmailData) => Promise<void>;
};

function parseEmails(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[;,\n]+/)
        .map((email) => email.trim())
        .filter(Boolean),
    ),
  ];
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export default function SendEwrModal({
  jobNumber,
  jobName,
  ewrNumber,
  onClose,
  onSend,
}: SendEwrModalProps) {
  const [senderEmail, setSenderEmail] = useState("");
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const [requiresConfirmation, setRequiresConfirmation] = useState(false);

  const [confirmResend, setConfirmResend] = useState(false);

  const [resendWarning, setResendWarning] = useState("");

  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");

  const [subject, setSubject] = useState(
    `Job ${jobNumber} - ${jobName} - EWR #${ewrNumber}`,
  );

  const [body, setBody] = useState(
    `Hello,\n\nPlease find attached the Extra Work Report for the above-mentioned project.\n\nPlease let me know if you have any questions.\n\nThank you.`,
  );

  const attachmentName = `EWR-${jobNumber}-${ewrNumber}.pdf`;

  useEffect(() => {
    async function loadOutlookStatus() {
      try {
        const response = await fetch("/api/auth/microsoft/status", {
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Unable to check Outlook connection.");
        }

        const data = await response.json();

        setConnected(data.connected);
        setSenderEmail(data.email ?? "");
      } catch (error) {
        setError(
          error instanceof Error
            ? error.message
            : "Unable to check Outlook connection.",
        );
      } finally {
        setLoading(false);
      }
    }

    loadOutlookStatus();
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (sending || !connected) return;

    setError("");

    if (requiresConfirmation && !confirmResend) {
      setError("Please confirm that you want to resend this EWR.");
      return;
    }

    const recipients = parseEmails(to);
    const ccRecipients = parseEmails(cc);

    if (!recipients.length) {
      setError("Please enter at least one recipient.");
      return;
    }

    if (
      [...recipients, ...ccRecipients].some((email) => !isValidEmail(email))
    ) {
      setError("Please enter valid email addresses.");
      return;
    }

    if (!subject.trim()) {
      setError("Please enter an email subject.");
      return;
    }

    setSending(true);

    try {
      await onSend({
        to: recipients,
        cc: ccRecipients,
        subject: subject.trim(),
        body: body.trim(),
        confirmResend,
      });

      onClose();
    } catch (error) {
      const sendError = error as Error & {
        requiresConfirmation?: boolean;
      };

      if (sendError.requiresConfirmation === true) {
        setRequiresConfirmation(true);
        setConfirmResend(false);
        setResendWarning(sendError.message);
      } else {
        setError(
          error instanceof Error ? error.message : "Unable to send the email.",
        );

        setConfirmResend(false);
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="send-ewr-title"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white shadow-2xl"
      >
        {/* Header */}

        <div className="flex items-center justify-between border-b border-gray-200 px-6 py-5">
          <div>
            <h2 id="send-ewr-title" className="text-xl font-bold text-gray-900">
              Send Extra Work Report
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              Job {jobNumber} | EWR #{ewrNumber}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            aria-label="Close email window"
            className="rounded-md p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
          >
            <X size={22} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <fieldset disabled={sending}>
            <div className="space-y-5 px-6 py-5">
              {/* Outlook connection */}

              <div>
                <label className="mb-1 block text-sm font-semibold text-gray-700">
                  From
                </label>

                <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-3 text-sm">
                  {loading ? (
                    <span className="text-gray-500">
                      Checking Outlook connection...
                    </span>
                  ) : connected ? (
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-green-600" />
                      <span>{senderEmail}</span>
                    </div>
                  ) : (
                    <span className="text-red-600">
                      Outlook account is not connected.
                    </span>
                  )}
                </div>

                {!loading && !connected && (
                  <p className="mt-2 text-sm text-gray-500">
                    Connect your Outlook account from the sidebar before sending
                    an EWR.
                  </p>
                )}
              </div>

              {/* Recipients */}

              <div>
                <label
                  htmlFor="ewr-email-to"
                  className="mb-1 block text-sm font-semibold text-gray-700"
                >
                  To
                </label>

                <input
                  id="ewr-email-to"
                  type="text"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  placeholder="recipient@example.com"
                  className="w-full rounded-md border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-park-green"
                />

                <p className="mt-1 text-xs text-gray-500">
                  Separate multiple addresses with commas or semicolons.
                </p>
              </div>

              {/* CC */}

              <div>
                <label
                  htmlFor="ewr-email-cc"
                  className="mb-1 block text-sm font-semibold text-gray-700"
                >
                  CC (Optional)
                </label>

                <input
                  id="ewr-email-cc"
                  type="text"
                  value={cc}
                  onChange={(e) => setCc(e.target.value)}
                  placeholder="Enter email addresses"
                  className="w-full rounded-md border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-park-green"
                />
              </div>

              {/* Subject */}

              <div>
                <label
                  htmlFor="ewr-email-subject"
                  className="mb-1 block text-sm font-semibold text-gray-700"
                >
                  Subject
                </label>

                <input
                  id="ewr-email-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-park-green"
                />
              </div>

              {/* Message */}

              <div>
                <label
                  htmlFor="ewr-email-body"
                  className="mb-1 block text-sm font-semibold text-gray-700"
                >
                  Message
                </label>

                <textarea
                  id="ewr-email-body"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={7}
                  className="w-full resize-y rounded-md border border-gray-300 px-3 py-3 text-sm outline-none focus:border-park-green"
                />
              </div>

              {/* Attachment */}

              <div>
                <label className="mb-2 block text-sm font-semibold text-gray-700">
                  Attachment
                </label>

                <div className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <FileText size={30} className="shrink-0 text-red-600" />

                  <div className="min-w-0">
                    <p className="break-all text-sm font-semibold">
                      {attachmentName}
                    </p>

                    <p className="text-xs text-gray-500">
                      EWR and associated invoice attachments
                    </p>
                  </div>
                </div>
              </div>

              {requiresConfirmation && (
                <div className="rounded-md border border-amber-300 bg-amber-50 p-4">
                  <div className="flex items-center gap-2 font-semibold text-amber-800">
                    <AlertTriangle size={20} />
                    Previous email submission detected
                  </div>

                  <p className="mt-2 text-sm text-amber-800">{resendWarning}</p>

                  <p className="mt-2 text-sm text-amber-800">
                    Check Outlook Sent Items if the previous submission could
                    not be confirmed. Sending again may result in the recipient
                    receiving another copy.
                  </p>

                  <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm font-medium text-amber-900">
                    <input
                      type="checkbox"
                      checked={confirmResend}
                      onChange={(e) => setConfirmResend(e.target.checked)}
                      className="mt-1 h-4 w-4 accent-park-green"
                    />

                    <span>I understand and want to resend this EWR.</span>
                  </label>
                </div>
              )}
              {error && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                >
                  {error}
                </div>
              )}
            </div>
          </fieldset>

          {/* Footer */}

          <div className="flex items-center justify-end gap-3 border-t border-gray-200 px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              disabled={sending}
              className="rounded-md border border-gray-300 px-5 py-2.5 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={
                sending ||
                loading ||
                !connected ||
                (requiresConfirmation && !confirmResend)
              }
              className="flex items-center gap-2 rounded-md bg-park-green px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send size={16} />
                  {requiresConfirmation ? "Resend Email" : "Send Email"}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
