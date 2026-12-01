
import html2canvas from "html2canvas-pro";
import { PDFDocument } from "pdf-lib";

type InvoiceAttachment = {
  file: File | null;
  fileName: string;
  fileType: string;
  previewUrl: string;
};

type GenerateEwrPdfOptions = {
  attachments: InvoiceAttachment[];
};

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;

const PRINT_WIDTH = 816;
const PRINT_HEIGHT = 1056;

export async function generateEwrPdf({
  attachments,
}: GenerateEwrPdfOptions): Promise<Uint8Array> {
  const reportElement =
    document.getElementById("ewr-preview");

  if (!reportElement) {
    throw new Error("EWR preview could not be found.");
  }

  await document.fonts.ready;

  await Promise.all(
    Array.from(reportElement.querySelectorAll("img")).map(
      (image) => image.decode()
    )
  );

  const pdf = await PDFDocument.create();

  // -----------------------------------------
  // 1. Capture EWR using print formatting
  // -----------------------------------------

  const canvas = await html2canvas(reportElement, {
    scale: 2,
    useCORS: true,
    backgroundColor: "#ffffff",
    logging: false,

    width: PRINT_WIDTH,
    height: PRINT_HEIGHT,

    onclone: async (clonedDocument) => {
      const preview =
        clonedDocument.getElementById("ewr-preview");

      if (!preview) {
        throw new Error("Unable to clone EWR preview.");
      }

      const printArea =
        clonedDocument.getElementById("ewr-print-area");

      const wrapper =
        clonedDocument.querySelector<HTMLElement>(
          ".ewr-preview-scroll"
        );

      // Remove screen preview constraints.

      if (wrapper) {
        wrapper.style.setProperty(
          "width", "816px", "important"
        );
        wrapper.style.setProperty(
          "max-height", "none", "important"
        );
        wrapper.style.setProperty(
          "height", "auto", "important"
        );
        wrapper.style.setProperty(
          "overflow", "visible", "important"
        );
        wrapper.style.setProperty(
          "padding", "0", "important"
        );
        wrapper.style.setProperty(
          "margin", "0", "important"
        );
      }

      if (printArea) {
        printArea.style.setProperty(
          "width", "816px", "important"
        );
        printArea.style.setProperty(
          "font-family",
          "Arial, Helvetica, sans-serif",
          "important"
        );
      }

      // Apply the same formatting as globals.css print rules.

      const printStyles =
        clonedDocument.createElement("style");

     printStyles.textContent = `
  #ewr-preview {
    box-sizing: border-box !important;

    width: 816px !important;
    min-width: 816px !important;
    max-width: 816px !important;

    height: 1056px !important;
    min-height: 1056px !important;
    max-height: 1056px !important;

    aspect-ratio: auto !important;

    margin: 0 !important;
    padding: 0 !important;

    border: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    outline: none !important;

    overflow: hidden !important;
    background: white !important;

    font-family: Arial, Helvetica, sans-serif !important;
    font-size: 13px !important;
  }

  /* Report title */
  #ewr-preview header h1 {
    font-size: 22px !important;
    line-height: 1.15 !important;
  }

  /* Recipient, address, job information and date */
  #ewr-preview header .grid-cols-2 {
    font-size: 13px !important;
    line-height: 1.25 !important;
  }

  /* Table column headers */
  #ewr-preview .ewr-report-section > :first-child {
    font-size: 12px !important;
    height: 22px !important;
    min-height: 22px !important;
    line-height: 1.1 !important;
    flex-shrink: 0 !important;
  }

  /* Labour, equipment, materials and invoice rows */
  #ewr-preview .ewr-data-row {
    font-size: 12px !important;
    height: 16px !important;
    min-height: 16px !important;
    line-height: 1.15 !important;
    flex-shrink: 0 !important;
  }

  /* Ensure cell text inherits the correct size */
  #ewr-preview .ewr-data-row span {
    font-size: inherit !important;
    line-height: inherit !important;
  }

  /* Individual section totals */
  #ewr-preview .ewr-report-section > :last-child {
    font-size: 13px !important;
    height: 22px !important;
    min-height: 22px !important;
    flex-shrink: 0 !important;
  }

  /* Grand total */
  #ewr-preview [class~="h-[5%]"] {
    font-size: 16px !important;
    line-height: 1.15 !important;
  }

  /* Description of work */
  #ewr-preview [class~="h-[8%]"] {
    font-size: 13px !important;
    line-height: 1.2 !important;
  }

  #ewr-preview [class~="h-[8%]"] p {
    font-size: 13px !important;
    line-height: 1.2 !important;
  }

  /* Preserve dynamic section layout */
  #ewr-preview .ewr-report-section {
    display: flex !important;
    flex-direction: column !important;
    flex-shrink: 0 !important;
    min-height: min-content !important;
  }

  #ewr-preview .ewr-section-rows {
    flex: 1 0 auto !important;
    min-height: min-content !important;
  }
`;

      clonedDocument.head.appendChild(printStyles);

      const applyFontSize = (
  selector: string,
  fontSize: number,
  lineHeight: string = "1.15"
) => {
  preview.querySelectorAll<HTMLElement>(selector).forEach((element) => {
    element.style.setProperty(
      "font-size",
      `${fontSize}px`,
      "important"
    );

    element.style.setProperty(
      "line-height",
      lineHeight,
      "important"
    );
  });
};

// Report title
applyFontSize("header h1", 22);

// Recipient and job information
applyFontSize("header .grid-cols-2, header .grid-cols-2 *", 14);

// Table headers
applyFontSize(
  ".ewr-report-section > :first-child, .ewr-report-section > :first-child *",
  13
);

// Table entries
applyFontSize(".ewr-data-row, .ewr-data-row *", 13);

// Section totals
applyFontSize(
  ".ewr-report-section > :last-child, .ewr-report-section > :last-child *",
  14
);

// Grand total
applyFontSize('[class~="h-[5%]"], [class~="h-[5%]"] *', 16);

// Description
applyFontSize('[class~="h-[8%]"], [class~="h-[8%]"] *', 14);

// Ensure larger text fits within each row
preview.querySelectorAll<HTMLElement>(".ewr-data-row").forEach((row) => {
  row.style.setProperty("height", "18px", "important");
  row.style.setProperty("min-height", "18px", "important");
  row.style.setProperty("flex-shrink", "0", "important");
});

console.log("EWR PDF: Updated font formatting applied");

const testRow = preview.querySelector(".ewr-data-row");

if (testRow) {
  console.log(
    "PDF table font size:",
    clonedDocument.defaultView?.getComputedStyle(testRow).fontSize
  );
}

console.log(
  "PDF document width:",
  preview.getBoundingClientRect().width
);

      await clonedDocument.fonts.ready;

      await Promise.all(
        Array.from(preview.querySelectorAll("img")).map(
          (image) => image.decode()
        )
      );

      // Force the browser to recalculate the layout.

      preview.getBoundingClientRect();
    },
  });

  // -----------------------------------------
  // 2. Create full-size EWR PDF page
  // -----------------------------------------

  const reportImage = await pdf.embedPng(
    canvas.toDataURL("image/png")
  );

  const reportPage = pdf.addPage([
    PAGE_WIDTH,
    PAGE_HEIGHT,
  ]);

  reportPage.drawImage(reportImage, {
    x: 0,
    y: 0,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
  });

  // -----------------------------------------
  // 3. Append invoice attachments
  // -----------------------------------------

  for (const attachment of attachments) {
    let bytes: ArrayBuffer;

    if (attachment.file) {
      bytes = await attachment.file.arrayBuffer();
    } else {
      const response = await fetch(
        attachment.previewUrl
      );

      if (!response.ok) {
        throw new Error(
          `Unable to load ${attachment.fileName}.`
        );
      }

      bytes = await response.arrayBuffer();
    }

    // Append PDF invoices as letter-sized pages.

    
if (attachment.fileType === "application/pdf") {
  const attachmentPdf =
    await PDFDocument.load(bytes);

  for (const pageIndex of attachmentPdf.getPageIndices()) {
    const sourcePage =
      attachmentPdf.getPage(pageIndex);

    const embeddedPage =
      await pdf.embedPage(sourcePage);

    const page = pdf.addPage([
      PAGE_WIDTH,
      PAGE_HEIGHT,
    ]);

    const scale = Math.min(
      PAGE_WIDTH / embeddedPage.width,
      PAGE_HEIGHT / embeddedPage.height
    );

    const dimensions = embeddedPage.scale(scale);

    page.drawPage(embeddedPage, {
      x: (PAGE_WIDTH - dimensions.width) / 2,
      y: (PAGE_HEIGHT - dimensions.height) / 2,
      width: dimensions.width,
      height: dimensions.height,
    });
  }

  continue;
}


    // Append image invoices.

    if (attachment.fileType.startsWith("image/")) {
      const blob = new Blob([bytes], {
        type: attachment.fileType,
      });

      const bitmap = await createImageBitmap(blob);

      const imageCanvas =
        document.createElement("canvas");

      const MAX_IMAGE_DIMENSION = 2200;

const imageScale = Math.min(
  1,
  MAX_IMAGE_DIMENSION /
    Math.max(bitmap.width, bitmap.height)
);

imageCanvas.width = Math.max(
  1,
  Math.round(bitmap.width * imageScale)
);

imageCanvas.height = Math.max(
  1,
  Math.round(bitmap.height * imageScale)
);

      const context =
        imageCanvas.getContext("2d");

      if (!context) {
        bitmap.close();

        throw new Error(
          "Unable to process invoice image."
        );
      }

      context.fillStyle = "#ffffff";

      context.fillRect(
        0,
        0,
        imageCanvas.width,
        imageCanvas.height
      );

      context.drawImage(
  bitmap,
  0,
  0,
  imageCanvas.width,
  imageCanvas.height
);

      bitmap.close();

      const image = await pdf.embedJpg(
       imageCanvas.toDataURL("image/jpeg", 0.8)
      );

      const page = pdf.addPage([
        PAGE_WIDTH,
        PAGE_HEIGHT,
      ]);

      const dimensions = image.scaleToFit(
        PAGE_WIDTH,
        PAGE_HEIGHT
      );

      page.drawImage(image, {
        x: (PAGE_WIDTH - dimensions.width) / 2,
        y: (PAGE_HEIGHT - dimensions.height) / 2,
        width: dimensions.width,
        height: dimensions.height,
      });

      continue;
    }

    throw new Error(
      `Unsupported attachment: ${attachment.fileName}`
    );
  }

  return pdf.save();
}
