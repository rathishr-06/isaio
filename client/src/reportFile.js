// Turns a report table into a file that opens in Excel or Google Sheets.
const quote = (text) => (/[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);

function cell(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  const text = String(value);
  // A name that starts like a formula must stay text when the file is opened.
  return quote(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);
}

const unit = { money: " (₹)", percent: " (%)" };

export function tableToCsv({ columns, rows, total }) {
  const lines = [columns.map((column) => cell(column.label + (unit[column.type] || "")))];
  for (const row of rows) lines.push(columns.map((column) => cell(row[column.key])));
  if (total) lines.push(columns.map((column, i) => (i === 0 ? "Total" : cell(total[column.key]))));
  return lines.map((line) => line.join(",")).join("\r\n");
}

export function downloadCsv(name, table) {
  // The first character tells Excel the file is UTF-8, so Tamil names and ₹ read correctly.
  const url = URL.createObjectURL(new Blob(["\uFEFF", tableToCsv(table)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
