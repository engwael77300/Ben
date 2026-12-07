import { CurrencyCode, Party, SaleInvoice, StoreState } from '../types';
import { BRANCH_LABELS } from '../data/seedData';
import { OFFICIAL_STORE_INFO } from '../components/BrandLogo';
import { formatDateTime, formatMoney, LedgerEntry } from './accounting';

export function exportToCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvContent =
    '\uFEFF' + [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function exportJsonBackup(state: StoreState): void {
  const json = JSON.stringify(state, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const datePart = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `bin-saeed-backup-${datePart}.json`);
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildInvoiceShareText(
  invoice: SaleInvoice,
  _storeName?: string,
  _currency?: string,
  previousPartyBalance?: number,
): string {
  const branchName = BRANCH_LABELS[invoice.branchId];
  const curr: CurrencyCode = invoice.currency || 'YER';
  const lines: string[] = [
    `🏢 *${OFFICIAL_STORE_INFO.fullName}*`,
    `📍 ${branchName}`,
    `📞 ${OFFICIAL_STORE_INFO.phones}`,
    `━━━━━━━━━━━━━━━━━━`,
    `📄 *فاتورة مبيعات رقم:* ${invoice.invoiceNumber}`,
    `📅 *التاريخ:* ${formatDateTime(invoice.date)}`,
    `👤 *العميل:* ${invoice.customerName}`,
    `💳 *التسعير والدفع:* ${invoice.priceTier === 'wholesale' ? 'جملة' : 'تجزئة'} · ${invoice.paymentMethod === 'cash' ? 'نقدي' : 'آجل'} (${curr})`,
    `━━━━━━━━━━━━━━━━━━`,
    `📦 *تفاصيل الأصناف:*`,
  ];

  invoice.items.forEach((item, idx) => {
    lines.push(
      `${idx + 1}. ${item.productName}\n   ${item.quantity} ${item.unit} × ${formatMoney(item.unitPrice, curr)} = *${formatMoney(item.total, curr)}*`,
    );
  });

  lines.push(`━━━━━━━━━━━━━━━━━━`);
  if (invoice.discount > 0) {
    lines.push(`الإجمالي قبل الخصم: ${formatMoney(invoice.subtotal, curr)}`);
    lines.push(`الخصم المسموح به: ${formatMoney(invoice.discount, curr)}`);
  }
  lines.push(`💰 *صافي الفاتورة:* ${formatMoney(invoice.total, curr)}`);
  lines.push(`✅ *المدفوع:* ${formatMoney(invoice.paidAmount, curr)}`);
  if (invoice.remainingAmount > 0) {
    lines.push(`⏳ *المتبقي من الفاتورة:* ${formatMoney(invoice.remainingAmount, curr)}`);
  }
  if (previousPartyBalance !== undefined && invoice.customerId) {
    lines.push(`📊 *الرصيد السابق:* ${formatMoney(previousPartyBalance, curr)}`);
    const newBal = previousPartyBalance + invoice.remainingAmount;
    lines.push(`📌 *إجمالي الرصيد المتبقي:* ${formatMoney(newBal, curr)}`);
  }
  lines.push(`━━━━━━━━━━━━━━━━━━`);
  lines.push(`شكراً لتعاملكم مع بلاستيك بن سعيد.`);
  return lines.join('\n');
}

export function buildStatementShareText(
  party: Party,
  currentBalance: number,
  entries: LedgerEntry[],
  _storeName?: string,
  currency: CurrencyCode | string = 'YER',
): string {
  const recent = entries.slice(-6);
  const lines: string[] = [
    `🏢 *${OFFICIAL_STORE_INFO.fullName}*`,
    `📞 ${OFFICIAL_STORE_INFO.phones}`,
    `━━━━━━━━━━━━━━━━━━`,
    `📑 *كشف حساب ${party.type === 'customer' ? 'عميل' : 'مورد'} (${currency})*`,
    `👤 *الاسم:* ${party.name}`,
    `📍 *الفرع:* ${BRANCH_LABELS[party.branchId]}`,
    `━━━━━━━━━━━━━━━━━━`,
    ...recent.map(
      (e) =>
        `• ${e.reference}: ${e.description}\n  عليه: ${e.debit.toLocaleString('en-US')} | له: ${e.credit.toLocaleString('en-US')} | الرصيد: ${e.runningBalance.toLocaleString('en-US')}`,
    ),
    `━━━━━━━━━━━━━━━━━━`,
    `💰 *الرصيد الحالي المتبقي:* ${formatMoney(currentBalance, currency)}`,
  ];
  return lines.join('\n');
}

export function buildDebtReminderText(
  party: Party,
  balance: number,
  _storeName?: string,
  currency: CurrencyCode | string = 'YER',
): string {
  return [
    `🏢 *${OFFICIAL_STORE_INFO.fullName}*`,
    `الأخوة / *${party.name}* المحترمون،`,
    `تحية طيبة من ${BRANCH_LABELS[party.branchId]}.`,
    `نود تذكيركم بلطف أن رصيدكم المستحق حالياً هو: 💰 *${formatMoney(balance, currency)}*.`,
    `للتواصل والاستفسار: ${OFFICIAL_STORE_INFO.phones}`,
    `شاكرين حسن تعاونكم الدائم.`,
  ].join('\n');
}

export function buildWhatsAppHref(phone: string, text: string): string {
  const cleanPhone = phone.replace(/[^\d]/g, '');
  const encoded = encodeURIComponent(text);
  return cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export async function generateInvoicePngBlob(
  invoice: SaleInvoice,
  _storeName?: string,
  _currency?: string,
): Promise<Blob | null> {
  const curr: CurrencyCode = invoice.currency || 'YER';
  const width = 640;
  const rowHeight = 46;
  const headerHeight = 230;
  const footerHeight = 205;
  const height = headerHeight + invoice.items.length * rowHeight + footerHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.direction = 'rtl';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle PBS Watermark in center
  ctx.save();
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = '#0F766E';
  ctx.font = 'bold 92px "Cairo", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PBS', width / 2, height / 2 + 20);
  ctx.restore();

  // Official Header Band
  ctx.fillStyle = '#0F766E';
  ctx.fillRect(0, 0, width, 112);

  // Hexagon PBS mark on left
  ctx.fillStyle = '#14B8A6';
  ctx.beginPath();
  ctx.moveTo(64, 18);
  ctx.lineTo(96, 36);
  ctx.lineTo(96, 72);
  ctx.lineTo(64, 90);
  ctx.lineTo(32, 72);
  ctx.lineTo(32, 36);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 18px "Cairo", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PBS', 64, 60);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 21px "Cairo", "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(OFFICIAL_STORE_INFO.fullName, width - 24, 38);

  ctx.font = '13px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillStyle = '#CCFBF1';
  ctx.fillText(`${OFFICIAL_STORE_INFO.ibbAddress} | ${OFFICIAL_STORE_INFO.qaidaAddress}`, width - 24, 66);
  ctx.fillText(`هواتف التواصل: ${OFFICIAL_STORE_INFO.phones}`, width - 24, 90);

  // Invoice Meta
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 16px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(`رقم الفاتورة: ${invoice.invoiceNumber}`, width - 24, 146);
  ctx.fillText(`العميل: ${invoice.customerName}`, width - 24, 174);

  ctx.font = '13px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'left';
  ctx.fillText(formatDateTime(invoice.date), 24, 146);
  ctx.fillText(
    `${BRANCH_LABELS[invoice.branchId]} · ${invoice.priceTier === 'wholesale' ? 'جملة' : 'تجزئة'} · ${invoice.paymentMethod === 'cash' ? 'نقدي' : 'آجل'} (${curr})`,
    24,
    174,
  );

  // Table Header
  const tableTop = 198;
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(24, tableTop, width - 48, 34);
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 13px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('الصنف', width - 36, tableTop + 22);
  ctx.textAlign = 'center';
  ctx.fillText('الكمية والوحدة', 240, tableTop + 22);
  ctx.fillText('السعر', 145, tableTop + 22);
  ctx.textAlign = 'left';
  ctx.fillText('الإجمالي', 36, tableTop + 22);

  // Items
  let y = tableTop + 34;
  invoice.items.forEach((item, idx) => {
    if (idx % 2 === 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(24, y, width - 48, rowHeight);
    }
    ctx.fillStyle = '#0F172A';
    ctx.font = '13px "IBM Plex Sans Arabic", sans-serif';
    ctx.textAlign = 'right';
    const label = item.productName.length > 28 ? `${item.productName.slice(0, 27)}…` : item.productName;
    ctx.fillText(label, width - 36, y + 28);

    ctx.textAlign = 'center';
    ctx.fillText(`${item.quantity} ${item.unit}`, 240, y + 28);
    ctx.fillText(item.unitPrice.toLocaleString('en-US'), 145, y + 28);

    ctx.textAlign = 'left';
    ctx.font = 'bold 13px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(item.total.toLocaleString('en-US'), 36, y + 28);

    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(24, y + rowHeight);
    ctx.lineTo(width - 24, y + rowHeight);
    ctx.stroke();

    y += rowHeight;
  });

  // Totals
  const summaryTop = y + 18;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(24, summaryTop, width - 48, 120);
  ctx.strokeStyle = '#CBD5E1';
  ctx.strokeRect(24, summaryTop, width - 48, 120);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#334155';
  ctx.font = '14px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(`الخصم المسموح به: ${formatMoney(invoice.discount, curr)}`, width - 40, summaryTop + 32);
  ctx.fillText(`المدفوع: ${formatMoney(invoice.paidAmount, curr)}`, width - 40, summaryTop + 64);
  ctx.fillText(`المتبقي: ${formatMoney(invoice.remainingAmount, curr)}`, width - 40, summaryTop + 96);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0F766E';
  ctx.font = 'bold 21px "Cairo", "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(`الصافي: ${formatMoney(invoice.total, curr)}`, 40, summaryTop + 68);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = '12px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(`شكراً لتعاملكم مع ${OFFICIAL_STORE_INFO.fullName}`, width / 2, height - 18);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}
