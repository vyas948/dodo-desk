import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * Shared export utilities for CSV, XLSX, and branded PDF.
 *
 * @param {Object} opts
 * @param {string[]} opts.headers - column headers
 * @param {Array<Array<string|number>>} opts.rows - row data, each row an array matching headers
 * @param {string} opts.filename - filename without extension
 * @param {string} [opts.title] - title shown in PDF header
 * @param {Object} [opts.branding] - { logo_url, primary_color, name } for PDF branding
 */

export function exportToCSV({ headers, rows, filename }) {
  const csv = [headers, ...rows]
    .map(row => row.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${filename}.csv`);
}

export async function exportToXLSX({ headers, rows, filename, sheetName = 'Sheet1' }) {
  // exceljs is loaded on demand so it stays out of the main bundle
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(String(sheetName).slice(0, 31));
  sheet.addRow(headers);
  rows.forEach(r => sheet.addRow(r.map(v => v ?? '')));
  // Auto-size columns roughly based on content length
  headers.forEach((h, i) => {
    const maxLen = Math.max(
      String(h).length,
      ...rows.map(r => String(r[i] ?? '').length)
    );
    sheet.getColumn(i + 1).width = Math.min(Math.max(maxLen + 2, 10), 50);
  });
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, `${filename}.xlsx`);
}

export async function exportToPDF({ headers, rows, filename, title, branding, orientation = 'landscape' }) {
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const primaryColor = branding?.primary_color || '#4f46e5';
  const rgb = hexToRgb(primaryColor);

  let startY = 40;

  // Header bar
  doc.setFillColor(rgb.r, rgb.g, rgb.b);
  doc.rect(0, 0, pageWidth, 60, 'F');

  // Logo (if available and loadable)
  let textX = 40;
  if (branding?.logo_url) {
    try {
      const imgData = await loadImageAsDataURL(branding.logo_url);
      if (imgData) {
        doc.addImage(imgData, 'PNG', 40, 12, 36, 36);
        textX = 88;
      }
    } catch {
      // ignore logo load errors, fall back to text-only header
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont(undefined, 'bold');
  doc.text(branding?.company_name || 'DodoDesk', textX, 30);

  doc.setFontSize(10);
  doc.setFont(undefined, 'normal');
  doc.text(title || filename, textX, 46);

  // Date generated
  doc.setFontSize(8);
  doc.text(`Generated: ${new Date().toLocaleString()}`, pageWidth - 40, 20, { align: 'right' });

  startY = 80;

  autoTable(doc, {
    head: [headers],
    body: rows.map(row => row.map(v => String(v ?? ''))),
    startY,
    theme: 'striped',
    headStyles: { fillColor: [rgb.r, rgb.g, rgb.b], textColor: 255, fontStyle: 'bold' },
    styles: { fontSize: 8, cellPadding: 4 },
    margin: { top: 80, left: 30, right: 30 },
  });

  doc.save(`${filename}.pdf`);
}

/**
 * Download a file from an authenticated API endpoint.
 * window.open() cannot send the Authorization header, so fetch the file with the
 * token and save the response as a download instead.
 */
export async function downloadFromApi(url, token, fallbackName) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    let msg = 'Export failed';
    try { msg = (await res.json()).detail || msg; } catch { /* not JSON */ }
    throw new Error(msg);
  }
  const cd = res.headers.get('Content-Disposition') || '';
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
  downloadBlob(await res.blob(), m ? decodeURIComponent(m[1]) : fallbackName);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function hexToRgb(hex) {
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const num = parseInt(hex, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function loadImageAsDataURL(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
