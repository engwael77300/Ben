import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, MessageCircle, Printer, X } from 'lucide-react';
import { SaleInvoice } from '../types';
import { BRANCH_LABELS } from '../data/seedData';
import { computePartyBalancesByCurrency, formatDateTime, formatMoney } from '../utils/accounting';
import {
  buildInvoiceShareText,
  buildWhatsAppHref,
  generateInvoicePngBlob,
  triggerDownload,
} from '../utils/exportShare';
import { useStore } from '../context/StoreContext';
import { OFFICIAL_STORE_INFO, PbsHexCubeLogo } from './BrandLogo';

interface InvoiceReceiptModalProps {
  invoice: SaleInvoice;
  onClose: () => void;
}

export function InvoiceReceiptModal({ invoice, onClose }: InvoiceReceiptModalProps) {
  const { state, activePermissions, notify } = useStore();
  const [printSize, setPrintSize] = useState<'thermal' | 'a5' | 'a4'>('a5');
  const [copied, setCopied] = useState(false);
  const [exportingImage, setExportingImage] = useState(false);

  const invoiceCurrency = invoice.currency || 'YER';
  const customer = state.parties.find((p) => p.id === invoice.customerId);

  const previousPartyBalance = useMemo(() => {
    if (!customer) return undefined;
    const bal = computePartyBalancesByCurrency(
      customer,
      state.sales,
      state.purchases,
      state.vouchers,
      state.returns,
    );
    const current = bal[invoiceCurrency].currentBalance;
    return current - invoice.remainingAmount;
  }, [customer, invoice.remainingAmount, invoiceCurrency, state.purchases, state.returns, state.sales, state.vouchers]);

  const shareText = buildInvoiceShareText(
    invoice,
    OFFICIAL_STORE_INFO.fullName,
    invoiceCurrency,
    previousPartyBalance,
  );
  const waHref = buildWhatsAppHref(customer?.phone || '', shareText);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      notify('تم نسخ ملخص الفاتورة المنسق بنجاح.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('تعذر النسخ التلقائي، يمكنك النسخ من واتساب.', 'error');
    }
  };

  const handleDownloadImage = async () => {
    setExportingImage(true);
    try {
      const blob = await generateInvoicePngBlob(invoice, OFFICIAL_STORE_INFO.fullName, invoiceCurrency);
      if (!blob) {
        notify('تعذر توليد صورة الفاتورة.', 'error');
        return;
      }
      triggerDownload(blob, `${invoice.invoiceNumber}.png`);
      notify('تم حفظ صورة الفاتورة للمشاركة والطباعة.');
    } finally {
      setExportingImage(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const printContainerClass =
    printSize === 'thermal' ? 'print-thermal-80' : printSize === 'a5' ? 'print-a5' : 'print-a4';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
        {/* Top Action Toolbar (Hidden when printing) */}
        <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">
              معاينة {invoice.invoiceNumber}
            </h3>
            <div className="flex items-center rounded-lg bg-slate-200/70 dark:bg-slate-800 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPrintSize('thermal')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                  printSize === 'thermal'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                حرارية 80mm
              </button>
              <button
                type="button"
                onClick={() => setPrintSize('a5')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                  printSize === 'a5'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                حجم A5
              </button>
              <button
                type="button"
                onClick={() => setPrintSize('a4')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                  printSize === 'a4'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                حجم A4
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Invoice Body */}
        <div className={`p-4 sm:p-6 ${printContainerClass}`}>
          <div className="relative overflow-hidden border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 bg-white dark:bg-slate-950">
            {/* Subtle Centered Watermark */}
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.04]"
            >
              <PbsHexCubeLogo size={220} />
            </div>

            {/* Official Letterhead */}
            <div className="relative flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <PbsHexCubeLogo size={46} className="shrink-0" />
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-teal-700 dark:text-teal-400 leading-tight">
                    {OFFICIAL_STORE_INFO.fullName}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {invoice.branchId === 'ibb'
                      ? OFFICIAL_STORE_INFO.ibbAddress
                      : OFFICIAL_STORE_INFO.qaidaAddress}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                    {OFFICIAL_STORE_INFO.phones}
                  </p>
                </div>
              </div>
              <div className="text-right sm:text-left shrink-0">
                <div className="font-mono font-bold text-base text-slate-900 dark:text-slate-100 tabular-nums">
                  {invoice.invoiceNumber}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {formatDateTime(invoice.date)}
                </div>
                <div className="text-[11px] font-bold text-teal-700 dark:text-teal-400 mt-0.5">
                  العملة: {invoiceCurrency === 'USD' ? 'دولار USD' : 'ريال يمني YER'}
                </div>
              </div>
            </div>

            <div className="relative grid grid-cols-2 sm:grid-cols-3 gap-3 py-3 text-xs sm:text-sm border-b border-slate-100 dark:border-slate-800">
              <div>
                <span className="text-slate-500 dark:text-slate-400 text-xs block">العميل</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {invoice.customerName}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 text-xs block">الفرع والتسعير</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {BRANCH_LABELS[invoice.branchId]} · {invoice.priceTier === 'wholesale' ? 'جملة' : 'تجزئة'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 text-xs block">طريقة الدفع</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {invoice.paymentMethod === 'cash' ? 'نقدي' : 'آجل (على الحساب)'}
                </span>
              </div>
            </div>

            <div className="relative overflow-x-auto mt-3">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-y border-slate-200 dark:border-slate-800">
                    <th className="py-2 px-2.5 text-right font-semibold">الصنف</th>
                    <th className="py-2 px-2 text-center font-semibold">الكمية</th>
                    <th className="py-2 px-2 text-center font-semibold">السعر</th>
                    <th className="py-2 px-2.5 text-left font-semibold">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {invoice.items.map((item, idx) => (
                    <tr key={`${item.productId}-${idx}`}>
                      <td className="py-2 px-2.5 font-medium text-slate-900 dark:text-slate-100">
                        {item.productName}
                      </td>
                      <td className="py-2 px-2 text-center text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="py-2 px-2 text-center text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {item.unitPrice.toLocaleString('en-US')}
                      </td>
                      <td className="py-2 px-2.5 text-left font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                        {item.total.toLocaleString('en-US')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="relative mt-4 pt-3.5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs sm:text-sm">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">الخصم المسموح به</span>
                <span className="font-semibold tabular-nums">
                  {formatMoney(invoice.discount, invoiceCurrency)}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">المدفوع</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatMoney(invoice.paidAmount, invoiceCurrency)}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">المتبقي</span>
                <span className="font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                  {formatMoney(invoice.remainingAmount, invoiceCurrency)}
                </span>
              </div>
              <div className="text-left">
                <span className="text-xs text-slate-500 dark:text-slate-400 block">صافي الفاتورة</span>
                <span className="text-base sm:text-lg font-extrabold text-teal-700 dark:text-teal-400 tabular-nums">
                  {formatMoney(invoice.total, invoiceCurrency)}
                </span>
              </div>
            </div>

            {previousPartyBalance !== undefined && customer && (
              <div className="relative mt-3 pt-2.5 border-t border-dashed border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                <span>الرصيد السابق: {formatMoney(previousPartyBalance, invoiceCurrency)}</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  إجمالي الرصيد المتبقي بعد الفاتورة:{' '}
                  {formatMoney(previousPartyBalance + invoice.remainingAmount, invoiceCurrency)}
                </span>
              </div>
            )}

            {activePermissions.showCostAndProfit && (
              <div className="no-print relative mt-2.5 pt-2.5 border-t border-dashed border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>التكلفة الإجمالية: {formatMoney(invoice.totalCost, invoiceCurrency)}</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  صافي ربح الفاتورة: {formatMoney(invoice.netProfit, invoiceCurrency)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Share & Export Footer */}
        <div className="no-print grid grid-cols-2 sm:grid-cols-4 gap-2.5 px-5 pb-5">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-3 py-2.5 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>واتساب</span>
          </a>
          <button
            type="button"
            onClick={handleCopyText}
            className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold px-3 py-2.5 transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'تم النسخ' : 'نسخ نص'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadImage}
            disabled={exportingImage}
            className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold px-3 py-2.5 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{exportingImage ? 'جاري الحفظ...' : 'حفظ كصورة'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold px-3 py-2.5 transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة</span>
          </button>
        </div>
      </div>
    </div>
  );
}
