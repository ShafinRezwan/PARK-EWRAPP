"use client";

import Image from "next/image";
import type { EWRFormData } from "../../types/ewr.types";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { generateEwrPdf } from "@/lib/generateEwrPdf";
import SendEwrModal, { type EwrEmailData } from "./SendEwrModal";

type EWRPreviewProps = {
  formData: EWRFormData;
  reportId: string | null;
  ewrNumber: string;
  reportStatus: string | null;
  canUpdateStatus: boolean;
};

const statusConfig = {
  NOT_SAVED: {
    label: "Not Saved",
    textColor: "text-gray-500",
  },
  DRAFT: {
    label: "Draft",
    textColor: "text-gray-600",
  },
  SENT: {
    label: "Sent",
    textColor: "text-park-green",
  },
  PENDING_APPROVAL: {
    label: "Pending Approval",
    textColor: "text-amber-600",
  },
  NEEDS_REVISION: {
    label: "Needs Revision",
    textColor: "text-red-600",
  },
  APPROVED: {
    label: "Approved",
    textColor: "text-blue-600",
  },
};

const moneyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function calculateAmount(quantity: string, rate: string) {
  return (Number(quantity) || 0) * (Number(rate) || 0);
}

function formatDate(date: string) {
  if (!date) return "";

  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(`${date}T00:00:00`));
}

export default function EWRPreview({
  formData,
  reportId,
  ewrNumber,
  reportStatus,
  canUpdateStatus,
}: EWRPreviewProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [showSaveMessage, setShowSaveMessage] = useState(false);

  const [pageUsage, setPageUsage] = useState<number | null>(null);
  const [descriptionOverflow, setDescriptionOverflow] = useState(false);
  const reportContentRef = useRef<HTMLDivElement>(null);
  const descriptionRef = useRef<HTMLDivElement>(null);

  const router = useRouter();

  const [selectedStatus, setSelectedStatus] = useState(reportStatus);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState("");
  const statusUpdateRef = useRef(false);

  useEffect(() => {
    setSelectedStatus(reportStatus);
    setStatusError("");
  }, [reportId, reportStatus]);

  const currentStatus = selectedStatus ?? (reportId ? "UNKNOWN" : "NOT_SAVED");

  const status = statusConfig[currentStatus as keyof typeof statusConfig] ?? {
    label: "Unknown Status",
    textColor: "text-gray-500",
  };

  const savedReportIdRef = useRef<string | null>(reportId);

  const uploadedFilesRef = useRef<Map<string, File>>(new Map());

  const saveInProgressRef = useRef(false);
  const sendInProgressRef = useRef(false);
  const emailOutcomeUncertainRef = useRef(false);
  const createOutcomeUncertainRef = useRef(false);

  useEffect(() => {
    if (reportId && reportId !== savedReportIdRef.current) {
      savedReportIdRef.current = reportId;
      uploadedFilesRef.current.clear();
      emailOutcomeUncertainRef.current = false;
      createOutcomeUncertainRef.current = false;
    }
  }, [reportId]);

  const labourTotal = formData.labour.reduce(
    (total, row) => total + calculateAmount(row.hours, row.rate),
    0,
  );

  const equipmentTotal = formData.equipment.reduce(
    (total, row) => total + calculateAmount(row.hours, row.rate),
    0,
  );

  const materialTotal = formData.materials.reduce(
    (total, row) => total + calculateAmount(row.quantity, row.price),
    0,
  );

  const invoiceSubtotal = formData.invoices.reduce((total, row) => {
    return total + (Number(row.cost) || 0);
  }, 0);

  const hasInvoices = formData.invoices.some(
    (invoice) => invoice.name.trim() !== "" || invoice.cost.trim() !== "",
  );

  const filledInvoiceCount = formData.invoices.filter(
    (invoice) => invoice.name.trim() !== "" || invoice.cost.trim() !== "",
  ).length;

  const invoiceMarkupTotal = formData.invoiceMarkups.reduce((total, markup) => {
    const percentage = Number(markup.markup) || 0;

    return total + invoiceSubtotal * (percentage / 100);
  }, 0);

  const invoiceTotal = invoiceSubtotal + invoiceMarkupTotal;

  const grandTotal =
    labourTotal + equipmentTotal + materialTotal + invoiceTotal;

  const invoiceAttachments = formData.invoices
    .map((invoice) => invoice.invoiceAttachment)
    .filter(
      (attachment): attachment is NonNullable<typeof attachment> =>
        attachment !== null,
    );

  useEffect(() => {
    const container = reportContentRef.current;
    const description = descriptionRef.current;
    if (!container || !description) return;

    const measure = () => {
      const available = container.getBoundingClientRect().height;
      if (available <= 0) return;

      let fixedHeight = 0;
      let rowHeight = 0;
      container
        .querySelectorAll<HTMLElement>(".ewr-report-section")
        .forEach((section) => {
          fixedHeight +=
            section.firstElementChild?.getBoundingClientRect().height ?? 0;
          fixedHeight +=
            section.lastElementChild?.getBoundingClientRect().height ?? 0;
          section
            .querySelectorAll<HTMLElement>(".ewr-data-row")
            .forEach((row) => {
              rowHeight += row.getBoundingClientRect().height;
            });
          const area = section.querySelector<HTMLElement>(".ewr-section-rows");
          if (area) {
            const style = getComputedStyle(area);
            fixedHeight += parseFloat(style.borderTopWidth) || 0;
            fixedHeight += parseFloat(style.borderBottomWidth) || 0;
          }
        });

      const usableHeight = available - fixedHeight;
      setPageUsage(
        usableHeight > 0 ? Math.ceil((rowHeight / usableHeight) * 100) : 100,
      );
      setDescriptionOverflow(
        description.scrollHeight > description.clientHeight + 1,
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(description);
    container
      .querySelectorAll(".ewr-report-section, .ewr-data-row")
      .forEach((element) => observer.observe(element));
    description
      .querySelectorAll("p")
      .forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [formData]);

  const capacityColor =
    (pageUsage ?? 0) >= 95
      ? "bg-red-600"
      : (pageUsage ?? 0) >= 80
        ? "bg-amber-500"
        : "bg-green-600";

  const handleStatusChange = async (newStatus: string) => {
    if (
      !reportId ||
      !canUpdateStatus ||
      statusUpdateRef.current ||
      saveInProgressRef.current ||
      sendInProgressRef.current ||
      showSendModal ||
      newStatus === currentStatus
    )
      return;

    statusUpdateRef.current = true;
    setIsUpdatingStatus(true);
    setStatusError("");
    try {
      const response = await fetch(`/api/ewr/${reportId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || typeof result?.status !== "string") {
        throw new Error(
          result?.error ??
            "Unable to confirm status update. Refresh to verify.",
        );
      }
      setSelectedStatus(result.status);
      router.refresh();
    } catch (error) {
      setStatusError(
        error instanceof Error ? error.message : "Unable to update status.",
      );
    } finally {
      statusUpdateRef.current = false;
      setIsUpdatingStatus(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleSave = async (forEmail = false): Promise<string | null> => {
    if (
      statusUpdateRef.current ||
      saveInProgressRef.current ||
      (!forEmail && sendInProgressRef.current)
    ) {
      return null;
    }

    saveInProgressRef.current = true;

    try {
      setIsSaving(true);
      setSaveError("");
      setSaveMessage("");

      if (createOutcomeUncertainRef.current) {
        throw new Error(
          "The previous save could not be confirmed. " +
            "Check Work Reports before creating another report.",
        );
      }

      // 1. Determine whether this report already exists.

      const existingReportId = savedReportIdRef.current ?? reportId;

      // 2. Prepare report data.

      const payload = {
        jobId: formData.jobId,
        jobNumber: formData.jobNumber,
        recipient: formData.recipient,
        address: formData.address,
        date: formData.date,
        description: formData.description,
        ewrNumber: formData.ewrNumber,

        labour: formData.labour,
        equipment: formData.equipment,
        materials: formData.materials,

        invoices: formData.invoices.map((invoice) => ({
          id: invoice.id,
          name: invoice.name,
          cost: invoice.cost,
          amount: invoice.amount,

          hasAttachment: Boolean(
            invoice.invoiceAttachment?.file ||
            invoice.invoiceAttachment?.previewUrl,
          ),
        })),

        invoiceMarkups: formData.invoiceMarkups,
      };

      // Remove tracking for deleted or replaced files.

      for (const [invoiceId, file] of uploadedFilesRef.current) {
        const invoice = formData.invoices.find((item) => item.id === invoiceId);

        if (invoice?.invoiceAttachment?.file !== file) {
          uploadedFilesRef.current.delete(invoiceId);
        }
      }

      // 3. Save the report.

      let response: Response;

      try {
        response = await fetch(
          existingReportId ? `/api/ewr/${existingReportId}` : "/api/ewr",
          {
            method: existingReportId ? "PUT" : "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
          },
        );
      } catch {
        if (!existingReportId) {
          createOutcomeUncertainRef.current = true;
        }

        throw new Error(
          "The report save could not be confirmed. " +
            "Check Work Reports before retrying.",
        );
      }

      const result = await response.json().catch(() => null);

      if (!response.ok || !result) {
        if (!existingReportId && (response.status >= 500 || !result)) {
          createOutcomeUncertainRef.current = true;
        }

        throw new Error(result?.error ?? "Unable to save EWR.");
      }

      // 4. Remember the saved ID immediately.

      const savedReportId = result.report?.id;

      if (!savedReportId) {
        if (!existingReportId) {
          createOutcomeUncertainRef.current = true;
        }

        throw new Error("The report was saved but no report ID was returned.");
      }

      savedReportIdRef.current = savedReportId;

      // 5. Upload new or previously failed attachments.

      for (const invoice of formData.invoices) {
        const attachment = invoice.invoiceAttachment;

        if (!attachment?.file) {
          continue;
        }

        const previouslyUploadedFile = uploadedFilesRef.current.get(invoice.id);

        if (previouslyUploadedFile === attachment.file) {
          continue;
        }

        const attachmentFormData = new FormData();

        attachmentFormData.append("file", attachment.file);

        attachmentFormData.append("invoiceId", invoice.id);

        const uploadResponse = await fetch(
          `/api/ewr/${savedReportId}/attachments`,
          {
            method: "POST",
            body: attachmentFormData,
          },
        );

        const uploadResult = await uploadResponse.json().catch(() => null);

        if (!uploadResponse.ok) {
          throw new Error(
            uploadResult?.error ?? `Unable to upload ${attachment.fileName}.`,
          );
        }

        // Remember successful uploads.

        uploadedFilesRef.current.set(invoice.id, attachment.file);
      }

      // 6. Display success for normal saves.

      if (!forEmail) {
        setSaveMessage(
          `JOB: ${formData.jobNumber} - EWR #${result.report.ewrNumber} saved successfully`,
        );

        setShowSaveMessage(true);

        setTimeout(() => {
          setShowSaveMessage(false);
        }, 5000);

        if (!reportId) {
          router.replace(`/create-ewr?id=${savedReportId}`);
        } else {
          router.refresh();
        }
      }

      return savedReportId;
    } catch (error) {
      console.error("Save EWR error:", error);

      setSaveError(
        error instanceof Error ? error.message : "Unable to save EWR.",
      );

      if (forEmail) {
        throw error;
      }

      return null;
    } finally {
      saveInProgressRef.current = false;
      setIsSaving(false);
    }
  };

  const [showSendModal, setShowSendModal] = useState(false);

  const handleSend = () => {
    if (statusUpdateRef.current) return;
    setShowSendModal(true);
  };

  const handleSendEmail = async (data: EwrEmailData) => {
    if (
      statusUpdateRef.current ||
      sendInProgressRef.current ||
      saveInProgressRef.current
    ) {
      throw new Error("Another operation is already in progress.");
    }

    if (emailOutcomeUncertainRef.current && !data.confirmResend) {
      throw Object.assign(
        new Error(
          "A previous email submission may have been successful. " +
            "Check Outlook Sent Items before resending.",
        ),
        {
          requiresConfirmation: true,
        },
      );
    }

    sendInProgressRef.current = true;

    setSaveError("");
    setSaveMessage("");

    try {
      // 1. Generate the combined PDF.

      const pdfBytes = await generateEwrPdf({
        attachments: invoiceAttachments,
      });

      const pdfBlob = new Blob([new Uint8Array(pdfBytes)], {
        type: "application/pdf",
      });

      // 2. Validate attachment size.

      const MAX_PDF_SIZE = 2.5 * 1024 * 1024;

      if (pdfBlob.size > MAX_PDF_SIZE) {
        throw new Error(
          `The combined PDF is ${(pdfBlob.size / 1024 / 1024).toFixed(
            2,
          )} MB. The current limit is 2.5 MB.`,
        );
      }

      // 3. Save the report and attachments.

      const savedReportId = await handleSave(true);

      if (!savedReportId) {
        throw new Error("Unable to save EWR before sending.");
      }

      // 4. Prepare email request.

      const attachmentName = `EWR-${formData.jobNumber}-${formData.ewrNumber}.pdf`;

      const emailFormData = new FormData();

      emailFormData.append("email", JSON.stringify(data));

      emailFormData.append("pdf", pdfBlob, attachmentName);

      // 5. Submit to Outlook API.

      let response: Response;

      try {
        response = await fetch(`/api/ewr/${savedReportId}/send`, {
          method: "POST",
          body: emailFormData,
        });
      } catch {
        emailOutcomeUncertainRef.current = true;

        throw new Error(
          "Email submission could not be confirmed. " +
            "Your EWR has been saved. " +
            "Check Outlook Sent Items before trying again.",
        );
      }

      const result = await response.json().catch(() => null);

      if (response.status === 409 && result?.requiresConfirmation === true) {
        throw Object.assign(
          new Error(result.error ?? "This EWR has previously been emailed."),
          {
            requiresConfirmation: true,
          },
        );
      }

      if (!response.ok || !result?.accepted) {
        const confirmedFailure =
          result?.outcome === "FAILED" &&
          result?.retryable === true &&
          result?.accepted === false;

        const blockedSubmission =
          result?.outcome === "UNKNOWN" || result?.outcome === "SENT";

        const uncertainResponse =
          response.status >= 500 ||
          response.status === 408 ||
          !result ||
          response.ok;

        if (blockedSubmission || (!confirmedFailure && uncertainResponse)) {
          emailOutcomeUncertainRef.current = true;
        }

        throw new Error(
          result?.error ?? "Email submission could not be confirmed.",
        );
      }

      // 6. Microsoft accepted the email.

      emailOutcomeUncertainRef.current = false;

      setSaveMessage(
        `JOB: ${formData.jobNumber} - EWR #${formData.ewrNumber} submitted through Outlook successfully.`,
      );

      setShowSaveMessage(true);

      setTimeout(() => {
        setShowSaveMessage(false);
      }, 5000);

      // 7. Close modal and refresh report.

      setShowSendModal(false);

      if (!reportId) {
        router.replace(`/create-ewr?id=${savedReportId}`);
      } else {
        router.refresh();
      }
    } finally {
      sendInProgressRef.current = false;
    }
  };

  const handleCancel = () => {
    router.push("/work-reports");
  };

  const splitAddressAtFirstComma = (address: string) => {
    const commaIndex = address.indexOf(",");

    if (commaIndex === -1) {
      return [address];
    }

    return [address.slice(0, commaIndex), address.slice(commaIndex + 1)];
  };

  return (
    <div className="mx-auto w-full max-w-[530px]">
      {/* Scrollable preview only */}
      <div className="ewr-preview-scroll max-h-[70vh] overflow-y-auto rounded-lg bg-zinc-200 p-4">
        <div id="ewr-print-area" style={{ containerType: "inline-size" }}>
          <article
            id="ewr-preview"
            className="ewr-print-document mx-auto aspect-8.5/11 w-full overflow-hidden border border-black bg-white text-black shadow-md"
          >
            <div className="flex h-full flex-col px-[4.5%] py-[4%]">
              {/* Main document border */}
              <div className="flex min-h-0 flex-1 flex-col border border-black">
                {/* Header */}
                <header className="relative shrink-0 px-[1.2%] py-[1.5%] pb-[0.980392cqw]">
                  <div className="grid grid-cols-[28%_44%_28%] items-start">
                    <div>
                      <Image
                        src="/images/ppl-logo.png"
                        alt="Park Paving Ltd."
                        width={160}
                        height={95}
                        className="h-auto w-[85%] object-contain"
                        priority
                      />
                    </div>

                    <div className="pt-[8%] text-center">
                      <h1 className=" whitespace-nowrap text-[length:2.696078cqw] font-bold uppercase tracking-tight">
                        Extra Work Report # {formData.jobNumber}{" "}
                        {formData.ewrNumber}
                      </h1>
                    </div>

                    <div />
                  </div>

                  <div className="grid grid-cols-2 text-[length:1.470588cqw] leading-tight">
                    {/* Left side */}
                    <div>
                      <div>
                        <span className="font-bold">To:</span>{" "}
                        {formData.recipient}
                      </div>

                      {formData.address && (
                        <div className="mt-[0.490196cqw] ml-[2.45098cqw] mb-[0.980392cqw]">
                          {splitAddressAtFirstComma(formData.address).map(
                            (line, index) => (
                              <div key={index}>{line.trim()}</div>
                            ),
                          )}
                        </div>
                      )}

                      <div className="mt-[0.490196cqw]">
                        <div className="mb-[0.490196cqw]">
                          <span className="font-bold ">Job #:</span>{" "}
                          {formData.jobNumber}
                        </div>

                        <div>
                          <span className="font-bold">Job Name:</span>{" "}
                          {formData.jobName}
                        </div>
                      </div>
                    </div>

                    {/* Right side */}
                    <div className="text-right">
                      <span className="font-bold">Date:</span>{" "}
                      {formatDate(formData.date)}
                    </div>
                  </div>
                </header>

                {/* 
                Dynamic section area.
                This is the portion that expands/shrinks,
                while the whole PDF stays one page.
              */}

                <div
                  ref={reportContentRef}
                  className="flex min-h-0 flex-1 flex-col overflow-hidden"
                >
                  {/* Labour */}

                  <ReportSection
                    columns="grid-cols-[62%_10%_10%_18%]"
                    headerBorder
                    headers={["Classification", "Hrs.", "Rate", "Amount"]}
                    rows={formData.labour.map((row) => {
                      const amount = calculateAmount(row.hours, row.rate);

                      return [
                        row.classification,
                        row.hours,
                        row.rate ? moneyFormatter.format(Number(row.rate)) : "",
                        amount !== 0 ? moneyFormatter.format(amount) : "",
                      ];
                    })}
                    totalLabel="Total Labour"
                    total={labourTotal}
                  />

                  {/* Equipment */}
                  <ReportSection
                    columns="grid-cols-[41%_16%_10%_15%_18%]"
                    headerBorder
                    headers={[
                      "Equipment & Rented Trucks Name",
                      "Unit No.",
                      "Hrs.",
                      "Rate",
                      "Amount",
                    ]}

                    rows={formData.equipment.map((row) => {
                      const amount = calculateAmount(row.hours, row.rate);

                      return [
                        row.name,
                        row.unitNumber,
                        row.hours,
                        row.rate ? moneyFormatter.format(Number(row.rate)) : "",
                        amount !== 0 ? moneyFormatter.format(amount) : "",
                      ];
                    })}
                    totalLabel="Total Equipment"
                    total={equipmentTotal}
                  />

                  {/* Materials */}
                  <ReportSection
                    columns="grid-cols-[41%_16%_10%_15%_18%]"
                    headerBorder
                    headers={["Materials", "Unit", "Qty.", "Price", "Amount"]}
                    rows={formData.materials.map((row) => {
                      const amount = calculateAmount(row.quantity, row.price);

                      return [
                        row.name,
                        row.unit,
                        row.quantity,
                        row.price
                          ? moneyFormatter.format(Number(row.price))
                          : "",
                        amount !== 0 ? moneyFormatter.format(amount) : "",
                      ];
                    })}
                    totalLabel="Total Materials"
                    total={materialTotal}
                  />

                  {/* Invoices */}
                  <ReportSection
                    columns="grid-cols-[62%_20%_18%]"
                    headerBorder
                    headers={["Invoices", "Cost", "Amount"]}
                    rows={[
                      // Invoices
                      ...formData.invoices.map((row) => {
                        const cost = Number(row.cost) || 0;

                        return [
                          row.name,
                          row.cost ? moneyFormatter.format(cost) : "",
                          cost !== 0 ? moneyFormatter.format(cost) : "",
                        ];
                      }),

                      // Subtotal + markups only when an invoice exists
                      // Subtotal only when there are 2+ filled invoices
                      ...(filledInvoiceCount >= 2
                        ? [
                            [
                              "Invoice Subtotal",
                              "",
                              moneyFormatter.format(invoiceSubtotal),
                            ],
                          ]
                        : []),

                      // Markups
                      ...(hasInvoices
                        ? formData.invoiceMarkups.map((markup) => {
                            const percentage = Number(markup.markup) || 0;

                            const markupAmount =
                              invoiceSubtotal * (percentage / 100);

                            return [
                              `${markup.name} (${percentage}%)`,
                              "",
                              markupAmount !== 0
                                ? moneyFormatter.format(markupAmount)
                                : "",
                            ];
                          })
                        : []),
                    ]}
                    totalLabel="Total Invoices"
                    total={invoiceTotal}
                  />
                </div>

                {/* Grand Total */}
                <div className="flex h-[5%] shrink-0 flex-col justify-center border-t border-black px-[2%] text-[length:1.470588cqw] font-bold uppercase">
                  <div className="flex justify-end">
                    <span className="w-[36%] text-right">Total</span>

                    <span className="w-[15%] text-right">
                      {moneyFormatter.format(grandTotal)}
                    </span>
                  </div>
                </div>

                {/* Description */}
                <div
                  ref={descriptionRef}
                  className="h-[8%] shrink-0 overflow-hidden border-t border-black px-[1%] py-[0.7%] text-[length:1.348039cqw]"
                >
                  <p className="font-bold underline">Description of work:</p>

                  <p className="mt-[0.8%] whitespace-pre-wrap leading-snug">
                    {formData.description}
                  </p>
                </div>
              </div>
            </div>
          </article>

          {/* Invoice Attachment Pages */}
          {invoiceAttachments.map((attachment) => {
            const isImage = attachment.fileType.startsWith("image/");

            const isPdf = attachment.fileType === "application/pdf";

            if (isImage) {
              return (
                <article
                  key={attachment.id}
                  className="invoice-print-page mx-auto mt-4 aspect-8.5/11 w-full bg-white"
                >
                  <img
                    src={attachment.previewUrl}
                    alt={attachment.fileName}
                    className="h-full w-full object-contain "
                  />
                </article>
              );
            }

            if (isPdf) {
              return (
                <PdfAttachmentPages
                  key={attachment.id}
                  file={attachment.file}
                  previewUrl={attachment.previewUrl}
                />
              );
            }

            return null;
          })}
        </div>
      </div>

      {/* Controls do not print */}
      {saveError && (
        <div
          role="alert"
          className="mt-4 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 print:hidden"
        >
          {saveError}
        </div>
      )}

      <div className="mt-5 space-y-2 print:hidden">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">EWR Status</h2>
          {canUpdateStatus && reportId ? (
            <select
              aria-label="EWR status"
              value={
                currentStatus in statusConfig && currentStatus !== "NOT_SAVED"
                  ? currentStatus
                  : "UNKNOWN"
              }
              onChange={(event) => void handleStatusChange(event.target.value)}
              disabled={isUpdatingStatus || isSaving || showSendModal}
              className={`cursor-pointer rounded-md border-2 border-zinc-300 bg-white px-3 py-1.5 text-sm font-bold outline-none focus:border-park-green disabled:cursor-not-allowed disabled:opacity-50 ${status.textColor}`}
            >
              <option value="UNKNOWN" disabled>
                Unknown Status
              </option>
              {Object.entries(statusConfig)
                .filter(([value]) => value !== "NOT_SAVED")
                .map(([value, config]) => (
                  <option key={value} value={value}>
                    {config.label}
                  </option>
                ))}
            </select>
          ) : (
            <span className={`font-bold ${status.textColor}`}>
              {status.label}
            </span>
          )}
        </div>
        {isUpdatingStatus && (
          <p role="status" className="text-xs text-zinc-500">
            Updating status...
          </p>
        )}
        {statusError && (
          <p role="alert" className="text-sm font-medium text-red-600">
            {statusError}
          </p>
        )}
        <div className="flex items-center justify-between text-sm font-semibold">
          <span>EWR Page Capacity</span>
          <span>
            {pageUsage === null ? "Measuring…" : `${pageUsage}% used`}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="EWR page capacity"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={
            pageUsage === null ? undefined : Math.min(pageUsage, 100)
          }
          className="h-6 overflow-hidden rounded-lg border border-gray-300 bg-gray-100"
        >
          <div
            className={`h-full rounded-md transition-all duration-300 ${capacityColor}`}
            style={{ width: `${Math.min(pageUsage ?? 0, 100)}%` }}
          />
        </div>
        <div className="flex justify-between text-xs text-zinc-500">
          <span>
            {pageUsage === null
              ? "Calculating space"
              : `${Math.max(0, 100 - pageUsage)}% table space remaining`}
          </span>
          <span>1 page limit</span>
        </div>
        {pageUsage !== null && pageUsage >= 100 && (
          <p role="alert" className="text-sm font-medium text-red-600">
            Page capacity reached. Additional rows may be cut off.
          </p>
        )}
        {descriptionOverflow && (
          <p role="alert" className="text-sm font-medium text-red-600">
            Description exceeds its available space. Shorten it to avoid
            clipping.
          </p>
        )}
      </div>

      <div className="mt-5 grid grid-cols-3 gap-4 print:hidden">
        <button
          type="button"
          onClick={handleCancel}
          disabled={isUpdatingStatus}
          className="rounded-md bg-red-600 px-3 py-2.5 text-lg font-semibold text-white transition hover:bg-red-700"
        >
          CANCEL
        </button>

        <button
          type="button"
          onClick={() => handleSave()}
          disabled={
            isUpdatingStatus ||
            isSaving ||
            !formData.jobNumber ||
            !formData.ewrNumber
          }
          className="rounded-md bg-sky-600 px-3 py-2.5 text-lg font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSaving ? "SAVING..." : "SAVE"}
        </button>

        <button
          type="button"
          onClick={handleSend}
          disabled={
            isUpdatingStatus ||
            isSaving ||
            !formData.jobNumber ||
            !formData.ewrNumber
          }
          className="rounded-md bg-green-600 px-3 py-2.5 text-lg font-semibold text-white transition hover:bg-green-700"
        >
          SEND
        </button>
      </div>

      <button
        type="button"
        onClick={handlePrint}
        className="mt-3 w-full rounded-md bg-amber-500 px-4 py-2.5 text-xl font-semibold text-white transition hover:bg-amber-600 print:hidden"
      >
        PRINT PDF
      </button>

      {saveMessage && (
        <div
          className={`
      fixed left-1/2 top-2 z-[9999]
      -translate-x-1/2
      rounded-lg
      bg-park-green
      px-6 py-3
      text-lg font-semibold text-white
      shadow-xl

      transition-all
      duration-500
      ease-in-out

      ${
        showSaveMessage
          ? "translate-y-0 opacity-100"
          : "-translate-y-6 opacity-0"
      }
    `}
        >
          ✓ {saveMessage}
        </div>
      )}
      {/* Email composition modal */}
      {showSendModal && (
        <SendEwrModal
          jobNumber={formData.jobNumber}
          jobName={formData.jobName}
          ewrNumber={formData.ewrNumber}
          onClose={() => setShowSendModal(false)}
          onSend={handleSendEmail}
        />
      )}
    </div>
  );
}

function PdfAttachmentPages({
  file,
  previewUrl,
}: {
  file: File | null;
  previewUrl: string;
}) {
  const [pages, setPages] = useState<string[]>([]);

  useEffect(() => {
    // A new attachment has `file`.
    // A saved attachment has `previewUrl`.
    if (!file && !previewUrl) return;

    let cancelled = false;

    async function renderPdf() {
      try {
        const pdfjsLib = await import("pdfjs-dist");

        pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

        let bytes: ArrayBuffer;

        if (file) {
          // Newly selected PDF
          bytes = await file.arrayBuffer();
        } else {
          // Previously saved PDF
          const response = await fetch(previewUrl);

          if (!response.ok) {
            throw new Error(
              `Unable to load saved PDF attachment. Status: ${response.status}`,
            );
          }

          bytes = await response.arrayBuffer();
        }

        const loadingTask = pdfjsLib.getDocument({
          data: bytes,
        });

        const pdf = await loadingTask.promise;

        const renderedPages: string[] = [];

        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
          const page = await pdf.getPage(pageNumber);

          const viewport = page.getViewport({
            scale: 2,
          });

          const canvas = document.createElement("canvas");

          const context = canvas.getContext("2d");

          if (!context) continue;

          canvas.width = viewport.width;
          canvas.height = viewport.height;

          await page.render({
            canvas,
            canvasContext: context,
            viewport,
          }).promise;

          renderedPages.push(canvas.toDataURL("image/png"));
        }

        if (!cancelled) {
          setPages(renderedPages);
        }
      } catch (error) {
        console.error("PDF ATTACHMENT RENDER ERROR:", error);
      }
    }

    renderPdf();

    return () => {
      cancelled = true;
    };
  }, [file, previewUrl]);

  return (
    <>
      {pages.map((page, index) => (
        <article key={index} className="invoice-print-page">
          <img
            src={page}
            alt={`Invoice page ${index + 1}`}
            className="h-full w-full object-contain"
          />
        </article>
      ))}
    </>
  );
}

type ReportSectionProps = {
  columns: string;
  headers: string[];
  rows: string[][];
  totalLabel: string;
  total: number;
  headerBorder: boolean;
};

function ReportSection({
  columns,
  headers,
  headerBorder = false,
  rows,
  totalLabel,
  total,
}: ReportSectionProps) {
  /*
    At least one row is always rendered so an empty section
    still receives some space.
  */
  const filledRows = rows.filter((row) =>
    row.some((value) => String(value ?? "").trim() !== ""),
  );

  const displayRows =
    filledRows.length > 0 ? filledRows : [Array(headers.length).fill("")];

  const amountColumnIndex = headers.indexOf("Amount");

  const firstAmountRowIndex = displayRows.findIndex(
    (row) => (row[amountColumnIndex] ?? "").trim() !== "",
  );

  // Reserve intrinsic content height before distributing spare space.
  const sectionWeight = Math.max(displayRows.length + 1, 2);

  return (
    <section
      className="ewr-report-section flex flex-col"
      style={{
        flexGrow: sectionWeight,
        flexBasis: "auto",
        flexShrink: 0,
      }}
    >
      {/* Column headers */}
      <div
        className={`grid h-[2.45098cqw] shrink-0 bg-zinc-300 text-[length:1.348039cqw] font-bold ${columns} ${
          headerBorder ? "border-y border-black" : ""
        }`}
      >
        {headers.map((header, index) => (
          <div
            key={`${header}-${index}`}
            className={`flex min-w-0 items-center px-[2px] ${
              index < headers.length - 1 ? "border-r border-black" : ""
            } ${index === 0 ? "justify-start" : "justify-center"}`}
          >
            <span className="truncate">{header}</span>
          </div>
        ))}
      </div>

      {/* Row area */}
      <div
        className="ewr-section-rows flex flex-col border-b border-black"
        style={{ flex: "1 0 auto" }}
      >
        {displayRows.map((row, rowIndex) => (
          <div
            key={rowIndex}
            className={`ewr-data-row grid h-[1.960784cqw] shrink-0 text-[length:1.348039cqw] leading-tight ${columns}`}
          >
            {headers.map((_, columnIndex) => (
              <div
                key={columnIndex}
                className={`flex min-w-0 items-center overflow-hidden px-[2px] ${
                  columnIndex < headers.length - 1
                    ? "border-r border-black"
                    : ""
                } ${
                  columnIndex === 0
                    ? "justify-start text-left"
                    : "justify-center text-center"
                } ${
                  row[0] === "Invoice Subtotal" &&
                  columnIndex === headers.length - 1
                    ? "border-b-2 border-black"
                    : ""
                }`}
              >
                <span
                  className={`truncate ${
                    row[0] === "Invoice Subtotal" ? "font-bold" : ""
                  }`}
                >
                  {columnIndex === amountColumnIndex &&
                  rowIndex !== firstAmountRowIndex &&
                  row[0] !== "Invoice Subtotal"
                    ? (row[columnIndex] ?? "").replace("$", "")
                    : (row[columnIndex] ?? "")}
                </span>
              </div>
            ))}
          </div>
        ))}

        {/* Empty space keeps column borders running down */}
        <div className={`grid min-h-0 flex-1 ${columns}`}>
          {headers.map((_, columnIndex) => (
            <div
              key={columnIndex}
              className={
                columnIndex < headers.length - 1 ? "border-r border-black" : ""
              }
            />
          ))}
        </div>
      </div>

      {/* Section total */}
      <div
        className={`grid h-[2.45098cqw] shrink-0 text-[length:1.470588cqw] font-bold uppercase ${columns}`}
      >
        <div className="col-[1/-2] flex items-center justify-end px-2">
          {totalLabel}
        </div>

        <div className="col-[-2/-1] flex items-center justify-end px-2">
          {moneyFormatter.format(total)}
        </div>
      </div>
    </section>
  );
}
