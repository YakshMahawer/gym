import * as XLSX from "xlsx-js-style";

export interface ExcelColumnMapping<T> {
  header: string;
  accessor: (item: T, index: number) => string | number | boolean | null | undefined;
  width?: number;
}

export interface CALedgerExportItem {
  receiptNo: string;
  paymentDate: string | Date;
  amount: number;
  paymentMethod: string;
  paymentType?: string;
  notes?: string | null;
  planName: string;
  member: {
    fullName: string;
  };
}

function getIstDateParts(dateInput: string | Date): { sortKey: string; display: string } {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (!d || isNaN(d.getTime())) {
    return { sortKey: "0000-00-00", display: "-" };
  }
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);

  const day = parts.find((p) => p.type === "day")?.value || "01";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  const year = parts.find((p) => p.type === "year")?.value || "2026";
  return {
    sortKey: `${year}-${month}-${day}`,
    display: `${day}.${month}.${year.slice(-2)}`,
  };
}

function extractShortMonthTag(label: string): string | null {
  const mMatch = label.match(/(\d+)\s*months?/i) || label.match(/(\d+)\s*m\b/i);
  if (mMatch) return `${parseInt(mMatch[1], 10)}M`;
  const yMatch = label.match(/(\d+)\s*years?/i);
  if (yMatch) return `${parseInt(yMatch[1], 10) * 12}M`;
  if (/annual/i.test(label)) return "12M";
  if (/half\s*year/i.test(label)) return "6M";
  if (/quarter/i.test(label)) return "3M";
  if (/monthly/i.test(label)) return "1M";
  return null;
}

function formatCADuration(item: CALedgerExportItem): string {
  const notes = (item.notes || "").trim();
  const plan = (item.planName || "").trim();

  const upgradeTagMatch = notes.match(/Upgrade\s*\(([^)]+)\)/i);
  if (upgradeTagMatch) {
    return upgradeTagMatch[1].trim().toUpperCase();
  }

  const changeMatch = notes.match(/Plan Changed(?::|\s*\()\s*([^\n)]+?)\s*->\s*([^\n)]+?)(?:\)|$|\s*\()/i);
  if (changeMatch) {
    const fromTag = extractShortMonthTag(changeMatch[1]);
    const toTag = extractShortMonthTag(changeMatch[2]);
    if (fromTag && toTag) {
      return `UP ${fromTag}-${toTag}`;
    }
  }

  if (/1\s*day/i.test(plan) || /1\s*day/i.test(notes)) {
    return "1 DAY";
  }

  const isHH = /happy\s*hours|\bhh\b/i.test(plan) || /happy\s*hours|\(hh\)/i.test(notes);

  let months: number | null = null;
  const monthMatch = plan.match(/(\d+)\s*months?/i) || plan.match(/\((\d+)m\)/i);
  const yearMatch = plan.match(/(\d+)\s*years?/i);
  if (monthMatch) {
    months = parseInt(monthMatch[1], 10);
  } else if (yearMatch) {
    months = parseInt(yearMatch[1], 10) * 12;
  } else if (/annual/i.test(plan)) {
    months = 12;
  } else if (/half\s*year/i.test(plan)) {
    months = 6;
  } else if (/quarter/i.test(plan)) {
    months = 3;
  } else if (/monthly/i.test(plan)) {
    months = 1;
  }

  if (months && months > 0) {
    const base = months === 1 ? "1 MONTH" : `${months} MONTHS`;
    return isHH ? `${base} HH` : base;
  }

  if (/^other:/i.test(plan)) {
    return plan.replace(/^other:\s*/i, "").trim().toUpperCase() || "OTHER";
  }

  return (plan || item.paymentType || "").replace(/_/g, " ").toUpperCase();
}

function formatCAMode(method: string): string {
  const m = (method || "").trim().toUpperCase();
  if (m === "UPI") return "G PAY";
  if (m === "BANK_TRANSFER") return "BANK TRANSFER";
  return m || "-";
}

function formatCAReceiptNo(receiptNo: string): string | number {
  const cleaned = (receiptNo || "").trim().replace(/^#/, "");
  if (/^\d+$/.test(cleaned)) {
    return parseInt(cleaned, 10);
  }
  return cleaned;
}

/**
 * Export Collections Ledger in CA Excel format:
 * Columns: REC NO | DATE | NAME | DURATION | MODE | AMT
 * Green header row (#92D050), 1 blank row after header, and 2 blank rows whenever date changes.
 */
export function exportCALedgerExcel({
  data,
  sheetName = "Collections",
  fileName = "Concept1Gym_Collections_Ledger",
}: {
  data: CALedgerExportItem[];
  sheetName?: string;
  fileName?: string;
}) {
  if (!data || data.length === 0) {
    alert("No data available to export with current filters.");
    return;
  }

  const enriched = data.map((item) => {
    const { sortKey, display } = getIstDateParts(item.paymentDate);
    const recVal = formatCAReceiptNo(item.receiptNo);
    return { item, sortKey, display, recVal };
  });

  enriched.sort((a, b) => {
    if (a.sortKey !== b.sortKey) return a.sortKey.localeCompare(b.sortKey);
    if (typeof a.recVal === "number" && typeof b.recVal === "number") {
      return a.recVal - b.recVal;
    }
    return String(a.recVal).localeCompare(String(b.recVal));
  });

  const headers = ["REC NO", "DATE", "NAME", "DURATION", "MODE", "AMT"];
  const aoa: Array<Array<string | number>> = [headers, ["", "", "", "", "", ""]];

  let prevDateKey = "";
  let maxNameLen = 20;
  let maxDurationLen = 12;
  let totalAmount = 0;

  enriched.forEach((entry, idx) => {
    if (idx > 0 && entry.sortKey !== prevDateKey) {
      aoa.push(["", "", "", "", "", ""]);
      aoa.push(["", "", "", "", "", ""]);
    }
    prevDateKey = entry.sortKey;

    const name = (entry.item.member?.fullName || "").trim().toUpperCase();
    const duration = formatCADuration(entry.item);
    const mode = formatCAMode(entry.item.paymentMethod);
    const amt = Number(entry.item.amount) || 0;
    totalAmount += amt;

    if (name.length > maxNameLen) maxNameLen = Math.min(40, name.length);
    if (duration.length > maxDurationLen) maxDurationLen = Math.min(30, duration.length);

    aoa.push([entry.recVal, entry.display, name, duration, mode, amt]);
  });

  // Add 2 blank rows followed by final TOTAL row
  aoa.push(["", "", "", "", "", ""]);
  aoa.push(["", "", "", "", "", ""]);
  const totalRowIdx = aoa.length;
  aoa.push(["", "", "TOTAL", "", "", totalAmount]);

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);

  const thinBorder = {
    top: { style: "thin", color: { rgb: "000000" } },
    bottom: { style: "thin", color: { rgb: "000000" } },
    left: { style: "thin", color: { rgb: "000000" } },
    right: { style: "thin", color: { rgb: "000000" } },
  };

  const headerStyle = {
    fill: { patternType: "solid", fgColor: { rgb: "92D050" } },
    font: { name: "Cambria", sz: 11, bold: true, color: { rgb: "000000" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: thinBorder,
  };

  const cellStyle = {
    font: { name: "Cambria", sz: 11, color: { rgb: "000000" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: thinBorder,
  };

  const totalStyle = {
    font: { name: "Cambria", sz: 11, bold: true, color: { rgb: "000000" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: thinBorder,
  };

  for (let r = 0; r < aoa.length; r++) {
    for (let c = 0; c < headers.length; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (!worksheet[addr]) {
        worksheet[addr] = { t: "s", v: "" };
      }
      if (r === 0) {
        worksheet[addr].s = headerStyle;
      } else if (r === totalRowIdx) {
        worksheet[addr].s = c === 5 ? { ...totalStyle, numFmt: "#,##0" } : totalStyle;
      } else {
        worksheet[addr].s = cellStyle;
      }
    }
  }

  worksheet["!cols"] = [
    { wch: 11 },
    { wch: 13 },
    { wch: Math.max(26, maxNameLen + 4) },
    { wch: Math.max(16, maxDurationLen + 4) },
    { wch: 14 },
    { wch: 13 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));

  const dateStr = new Date().toISOString().split("T")[0];
  const safeFileName = `${fileName.replace(/[^a-zA-Z0-9_-]/g, "_")}_${dateStr}.xlsx`;
  XLSX.writeFile(workbook, safeFileName);
}

/**
 * Export tabular data directly to an Excel (.xlsx) file with native AutoFilter enabled on the header row
 */
export function exportToExcel<T>({
  data,
  columns,
  sheetName = "Sheet1",
  fileName = "Export",
}: {
  data: T[];
  columns: ExcelColumnMapping<T>[];
  sheetName?: string;
  fileName?: string;
}) {
  if (!data || data.length === 0) {
    alert("No data available to export with current filters.");
    return;
  }

  // 1. Build row objects with header names as keys
  const rows = data.map((item, index) => {
    const rowObj: Record<string, any> = {};
    columns.forEach((col) => {
      const val = col.accessor(item, index);
      rowObj[col.header] = val !== null && val !== undefined ? val : "";
    });
    return rowObj;
  });

  // 2. Convert to worksheet
  const worksheet = XLSX.utils.json_to_sheet(rows);

  // 3. Enable Excel AutoFilter on the entire header row!
  if (worksheet["!ref"]) {
    worksheet["!autofilter"] = { ref: worksheet["!ref"] };
  }

  // 4. Set sensible column widths based on content length
  const colWidths = columns.map((col) => {
    if (col.width) return { wch: col.width };
    let maxLen = col.header.length;
    rows.forEach((r) => {
      const cellVal = String(r[col.header] || "");
      if (cellVal.length > maxLen) {
        maxLen = Math.min(45, cellVal.length);
      }
    });
    return { wch: Math.max(12, maxLen + 3) };
  });

  worksheet["!cols"] = colWidths;

  // 5. Create workbook and trigger download
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));

  const dateStr = new Date().toISOString().split("T")[0];
  const safeFileName = `${fileName.replace(/[^a-zA-Z0-9_-]/g, "_")}_${dateStr}.xlsx`;

  XLSX.writeFile(workbook, safeFileName);
}
