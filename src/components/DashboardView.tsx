import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  BookUser,
  Boxes,
  Check,
  ChevronDown,
  ClipboardCheck,
  Coins,
  FileSpreadsheet,
  FileText,
  Layers,
  PackagePlus,
  Plus,
  Receipt,
  Scale,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Truck,
  WalletCards,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BRANCH_LABELS } from '../data/seedData';
import {
  computeCashSummaryByCurrency,
  computePartyBalancesByCurrency,
  formatMoney,
  getIsoDateKey,
  getProductBranchStock,
} from '../utils/accounting';
import { ReportTabType } from './ReportsView';

export type NavTab =
  | 'dashboard'
  | 'pos'
  | 'inventory'
  | 'invoices'
  | 'returns'
  | 'transfers'
  | 'parties'
  | 'cashbox'
  | 'reports'
  | 'analytics'
  | 'settings';

export interface NavIntent {
  invoiceMode?: 'sale' | 'purchase';
  isReturn?: boolean;
  invoiceTab?: 'sales' | 'purchases';
  partyType?: 'customer' | 'supplier';
  openVoucher?: 'receipt' | 'payment';
  openExpense?: boolean;
  inventoryLowStock?: boolean;
  inventoryOpenAdd?: boolean;
  reportTab?: ReportTabType;
}

interface DashboardViewProps {
  onNavigate: (tab: NavTab, intent?: NavIntent) => void;
}

type AccordionKey = 'stock_ops' | 'entries' | 'items' | 'currencies' | 'reports';

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { state, activePermissions, updateSettings, notify } = useStore();
  const branch = state.settings.activeBranch;
  const todayKey = getIsoDateKey(new Date().toISOString());

  const [openAccordion, setOpenAccordion] = useState<AccordionKey | null>('stock_ops');
  const [rateDraft, setRateDraft] = useState<string>(
    String(state.settings.defaultExchangeRate || 535),
  );

  React.useEffect(() => {
    setRateDraft(String(state.settings.defaultExchangeRate || 535));
  }, [state.settings.defaultExchangeRate]);

  const branchSales = state.sales.filter((s) => branch === 'all' || s.branchId === branch);
  const todaySales = branchSales.filter((s) => getIsoDateKey(s.date) === todayKey);

  const todaySalesYer = todaySales
    .filter((s) => (s.currency || 'YER') === 'YER')
    .reduce((sum, s) => sum + s.total, 0);
  const todaySalesUsd = todaySales
    .filter((s) => s.currency === 'USD')
    .reduce((sum, s) => sum + s.total, 0);

  const todayGrossProfitYer = todaySales
    .filter((s) => (s.currency || 'YER') === 'YER')
    .reduce((sum, s) => sum + s.netProfit, 0);
  const todayExpensesYer = state.expenses
    .filter(
      (e) =>
        (e.currency || 'YER') === 'YER' &&
        (branch === 'all' || e.branchId === branch) &&
        getIsoDateKey(e.date) === todayKey,
    )
    .reduce((sum, e) => sum + e.amount, 0);
  const todayNetProfitYer = todayGrossProfitYer - todayExpensesYer;

  const branchPurchases = state.purchases.filter((p) => branch === 'all' || p.branchId === branch);
  const cashDual = computeCashSummaryByCurrency(state, branch);

  const receivables = state.parties
    .filter((p) => p.type === 'customer' && (branch === 'all' || p.branchId === branch))
    .reduce(
      (acc, party) => {
        const dual = computePartyBalancesByCurrency(
          party,
          state.sales,
          state.purchases,
          state.vouchers,
          state.returns,
        );
        return {
          YER: acc.YER + Math.max(0, dual.YER.currentBalance),
          USD: acc.USD + Math.max(0, dual.USD.currentBalance),
        };
      },
      { YER: 0, USD: 0 },
    );

  const lowStockCount = state.products.filter(
    (p) => getProductBranchStock(p, branch) <= p.minStock,
  ).length;

  const toggleAccordion = (key: AccordionKey) => {
    setOpenAccordion((prev) => (prev === key ? null : key));
  };

  const handleQuickRateSave = () => {
    const parsed = Math.max(1, Number(rateDraft) || 535);
    updateSettings({ defaultExchangeRate: parsed });
    notify(`تم تحديث سعر الصرف اليومي إلى ${parsed} ر.ي/$.`);
  };

  return (
    <div className="space-y-5">
      {/* 2. 2x2 Quick Action Cards Grid (Exact Requested Order) */}
      <section aria-label="الوصول السريع" className="grid grid-cols-2 gap-3 sm:gap-4">
        {/* Row 1, Right: المبيعات + Circular (+) New Sale Invoice */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between gap-3 fintech-card hover:border-teal-500/70 transition-colors">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => onNavigate('invoices', { invoiceTab: 'sales' })}
              className="text-right min-w-0 flex-1 group"
            >
              <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center mb-2.5">
                <ShoppingCart className="w-5 h-5" />
              </div>
              <div className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors">
                المبيعات
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                اليوم: {formatMoney(todaySalesYer, 'YER')}
                {todaySalesUsd > 0 ? ` · ${formatMoney(todaySalesUsd, 'USD')}` : ''}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('pos', { invoiceMode: 'sale', isReturn: false })}
              aria-label="فاتورة مبيعات جديدة"
              title="فتح فاتورة مبيعات جديدة"
              className="w-11 h-11 rounded-full bg-teal-700 hover:bg-teal-800 active:scale-95 text-white flex items-center justify-center shrink-0 shadow-sm transition-all"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>{todaySales.length} فواتير اليوم</span>
            <button
              type="button"
              onClick={() => onNavigate('invoices', { invoiceTab: 'sales' })}
              className="font-bold text-teal-700 dark:text-teal-400 hover:underline"
            >
              السجل ({branchSales.length})
            </button>
          </div>
        </div>

        {/* Row 1, Left: قبض / صرف */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between gap-3 fintech-card hover:border-teal-500/70 transition-colors">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => onNavigate('parties', { partyType: 'customer', openVoucher: 'receipt' })}
              className="text-right min-w-0 flex-1 group"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mb-2.5">
                <WalletCards className="w-5 h-5" />
              </div>
              <div className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors">
                قبض / صرف
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                {activePermissions.viewCashBox
                  ? `الصندوق: ${formatMoney(cashDual.YER.netCashInDrawer, 'YER')}`
                  : `${state.vouchers.length} سند مسجل`}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('cashbox')}
              aria-label="الصناديق والمصروفات"
              className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors"
            >
              <Receipt className="w-5 h-5" />
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => onNavigate('parties', { partyType: 'customer', openVoucher: 'receipt' })}
              className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              + سند قبض
            </button>
            <button
              type="button"
              onClick={() => onNavigate('parties', { partyType: 'supplier', openVoucher: 'payment' })}
              className="font-bold text-amber-700 dark:text-amber-400 hover:underline"
            >
              - سند صرف
            </button>
          </div>
        </div>

        {/* Row 2, Right: المشتريات + Circular (+) New Purchase Invoice */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between gap-3 fintech-card hover:border-teal-500/70 transition-colors">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => onNavigate('invoices', { invoiceTab: 'purchases' })}
              className="text-right min-w-0 flex-1 group"
            >
              <div className="w-10 h-10 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center mb-2.5">
                <Truck className="w-5 h-5" />
              </div>
              <div className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors">
                المشتريات
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                {branchPurchases.length} فواتير توريد · {BRANCH_LABELS[branch]}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('pos', { invoiceMode: 'purchase', isReturn: false })}
              aria-label="فاتورة مشتريات جديدة"
              title="فتح فاتورة مشتريات جديدة"
              className="w-11 h-11 rounded-full bg-slate-900 dark:bg-teal-600 hover:bg-teal-700 active:scale-95 text-white flex items-center justify-center shrink-0 shadow-sm transition-all"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className={lowStockCount > 0 ? 'text-amber-700 dark:text-amber-400 font-semibold' : ''}>
              {lowStockCount} نواقص مخزون
            </span>
            <button
              type="button"
              onClick={() => onNavigate('invoices', { invoiceTab: 'purchases' })}
              className="font-bold text-teal-700 dark:text-teal-400 hover:underline"
            >
              فواتير الشراء
            </button>
          </div>
        </div>

        {/* Row 2, Left: الحسابات */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between gap-3 fintech-card hover:border-teal-500/70 transition-colors">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => onNavigate('parties', { partyType: 'customer' })}
              className="text-right min-w-0 flex-1 group"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center mb-2.5">
                <BookUser className="w-5 h-5" />
              </div>
              <div className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors">
                الحسابات
              </div>
              <div className="text-[11px] sm:text-xs text-amber-700 dark:text-amber-400 font-bold mt-0.5 tabular-nums truncate">
                ديون العملاء: {formatMoney(receivables.YER, 'YER')}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('parties', { partyType: 'customer' })}
              aria-label="دليل الحسابات"
              className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-amber-600 hover:text-white text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors"
            >
              <ArrowDownLeft className="w-5 h-5" />
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate('parties', { partyType: 'customer' })}
              className="hover:text-teal-700 dark:hover:text-teal-400 font-semibold"
            >
              العملاء ({state.parties.filter((p) => p.type === 'customer').length})
            </button>
            <button
              type="button"
              onClick={() => onNavigate('parties', { partyType: 'supplier' })}
              className="hover:text-teal-700 dark:hover:text-teal-400 font-semibold"
            >
              الموردون ({state.parties.filter((p) => p.type === 'supplier').length})
            </button>
          </div>
        </div>
      </section>

      {/* 3. Expandable Accordion Bars (Middle Section) */}
      <section aria-label="القوائم التشغيلية" className="space-y-2.5">
        {/* Accordion 1: عمليات مخزنية */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden fintech-card">
          <button
            type="button"
            onClick={() => toggleAccordion('stock_ops')}
            className="w-full min-h-[54px] px-4 sm:px-5 flex items-center justify-between gap-3 text-right hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center">
                <ArrowLeftRight className="w-4 h-4" />
              </div>
              <div>
                <div className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                  عمليات مخزنية
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  توريد مخزني · صرف مخزني · تسوية وجرد · تحويل بين الفروع
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-5 h-5 text-slate-400 transition-transform duration-200 ${
                openAccordion === 'stock_ops' ? 'rotate-180 text-teal-600' : ''
              }`}
            />
          </button>

          {openAccordion === 'stock_ops' && (
            <div className="px-4 pb-4 pt-1 grid grid-cols-2 sm:grid-cols-4 gap-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onNavigate('pos', { invoiceMode: 'purchase', isReturn: false })}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
              >
                <PackagePlus className="w-4 h-4 text-teal-600 shrink-0" />
                <span>توريد مخزني</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('pos', { invoiceMode: 'sale', isReturn: false })}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
              >
                <ArrowUpRight className="w-4 h-4 text-teal-600 shrink-0" />
                <span>صرف مخزني</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
              >
                <ClipboardCheck className="w-4 h-4 text-teal-600 shrink-0" />
                <span>تسوية وجرد</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('transfers')}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
              >
                <ArrowLeftRight className="w-4 h-4 text-teal-600 shrink-0" />
                <span>تحويل بين الفروع</span>
              </button>
            </div>
          )}
        </div>

        {/* Accordion 2: قيود وحسابات */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden fintech-card">
          <button
            type="button"
            onClick={() => toggleAccordion('entries')}
            className="w-full min-h-[54px] px-4 sm:px-5 flex items-center justify-between gap-3 text-right hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <div className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                  قيود وحسابات
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  سند قبض · سند صرف · المصروفات اليومية · الأرصدة الافتتاحية
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-5 h-5 text-slate-400 transition-transform duration-200 ${
                openAccordion === 'entries' ? 'rotate-180 text-teal-600' : ''
              }`}
            />
          </button>

          {openAccordion === 'entries' && (
            <div className="px-4 pb-4 pt-1 grid grid-cols-2 sm:grid-cols-4 gap-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onNavigate('parties', { partyType: 'customer', openVoucher: 'receipt' })}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-emerald-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
              >
                <ArrowDownLeft className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>سند قبض</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('parties', { partyType: 'supplier', openVoucher: 'payment' })}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-amber-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
              >
                <ArrowUpRight className="w-4 h-4 text-amber-600 shrink-0" />
                <span>سند صرف</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('cashbox', { openExpense: true })}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
              >
                <Banknote className="w-4 h-4 text-teal-600 shrink-0" />
                <span>المصروفات اليومية</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
              >
                <SlidersHorizontal className="w-4 h-4 text-teal-600 shrink-0" />
                <span>الأرصدة الافتتاحية</span>
              </button>
            </div>
          )}
        </div>

        {/* Accordion 3: أصناف */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden fintech-card">
          <button
            type="button"
            onClick={() => toggleAccordion('items')}
            className="w-full min-h-[54px] px-4 sm:px-5 flex items-center justify-between gap-3 text-right hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center">
                <Boxes className="w-4 h-4" />
              </div>
              <div>
                <div className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                  أصناف ({state.products.length})
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  قائمة الأصناف والأسعار · إضافة صنف · الوحدات والمجموعات · تنبيهات النواقص
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-5 h-5 text-slate-400 transition-transform duration-200 ${
                openAccordion === 'items' ? 'rotate-180 text-teal-600' : ''
              }`}
            />
          </button>

          {openAccordion === 'items' && (
            <div className="px-4 pb-4 pt-1 grid grid-cols-2 sm:grid-cols-4 gap-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onNavigate('inventory', { inventoryLowStock: false })}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
              >
                <Boxes className="w-4 h-4 text-teal-600 shrink-0" />
                <span>قائمة الأصناف والأسعار</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('inventory', { inventoryOpenAdd: true })}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
              >
                <Plus className="w-4 h-4 text-teal-600 shrink-0" />
                <span>إضافة صنف</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('inventory', { inventoryLowStock: false })}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
              >
                <Layers className="w-4 h-4 text-teal-600 shrink-0" />
                <span>الوحدات والمجموعات</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('inventory', { inventoryLowStock: true })}
                className="min-h-[46px] px-3 py-2.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900 hover:border-amber-500 text-xs font-bold flex items-center gap-2 text-right text-amber-800 dark:text-amber-300 transition-colors"
              >
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>تنبيهات النواقص ({lowStockCount})</span>
              </button>
            </div>
          )}
        </div>

        {/* Accordion 4: العملات */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden fintech-card">
          <button
            type="button"
            onClick={() => toggleAccordion('currencies')}
            className="w-full min-h-[54px] px-4 sm:px-5 flex items-center justify-between gap-3 text-right hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                <Coins className="w-4 h-4" />
              </div>
              <div>
                <div className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                  العملات وأسعار الصرف
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  إدارة الريال اليمني YER والدولار USD · سعر الصرف: {state.settings.defaultExchangeRate} ر.ي/$
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-5 h-5 text-slate-400 transition-transform duration-200 ${
                openAccordion === 'currencies' ? 'rotate-180 text-teal-600' : ''
              }`}
            />
          </button>

          {openAccordion === 'currencies' && (
            <div className="px-4 pb-4 pt-2 space-y-3 border-t border-slate-100 dark:border-slate-800">
              {activePermissions.viewCashBox && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      صندوق الريال اليمني (YER)
                    </span>
                    <span className="font-extrabold text-sm text-teal-700 dark:text-teal-400 tabular-nums">
                      {formatMoney(cashDual.YER.netCashInDrawer, 'YER')}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      صندوق الدولار الأمريكي (USD)
                    </span>
                    <span className="font-extrabold text-sm text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatMoney(cashDual.USD.netCashInDrawer, 'USD')}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    سعر صرف الدولار (ر.ي/$):
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={rateDraft}
                    onChange={(e) => setRateDraft(e.target.value)}
                    className="w-24 min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-extrabold text-center tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleQuickRateSave}
                    className="min-h-[38px] px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>تحديث</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('cashbox')}
                  className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  فتح شاشة الصناديق وفروق الصرف
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Accordion 5: التقارير والتحليل الذكي */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden fintech-card">
          <button
            type="button"
            onClick={() => toggleAccordion('reports')}
            className="w-full min-h-[54px] px-4 sm:px-5 flex items-center justify-between gap-3 text-right hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <div className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                  التقارير والتحليل الذكي
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  حركة الأصناف · كشف الحساب · الأرباح والخسائر · ميزان المراجعة · المركز المالي
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-5 h-5 text-slate-400 transition-transform duration-200 ${
                openAccordion === 'reports' ? 'rotate-180 text-teal-600' : ''
              }`}
            />
          </button>

          {openAccordion === 'reports' && (
            <div className="px-4 pb-4 pt-2 space-y-2.5 border-t border-slate-100 dark:border-slate-800">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('reports', { reportTab: 'movement' })}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
                >
                  <Boxes className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>حركة الأصناف</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('parties')}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
                >
                  <BookUser className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>كشف حساب عميل/مورد</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('reports', { reportTab: 'pnl' })}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
                >
                  <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>الأرباح والخسائر</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('reports', { reportTab: 'trial' })}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
                >
                  <Scale className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>ميزان المراجعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('reports', { reportTab: 'balance_sheet' })}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-2 text-right transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>المركز المالي</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                {activePermissions.showCostAndProfit && (
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    صافي ربح اليوم التقديري:{' '}
                    <span
                      className={`font-extrabold tabular-nums ${
                        todayNetProfitYer >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {formatMoney(todayNetProfitYer, 'YER')}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onNavigate('analytics')}
                  className="sm:mr-auto min-h-[46px] px-5 rounded-xl bg-gradient-to-l from-teal-700 to-emerald-600 hover:from-teal-800 hover:to-emerald-700 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>المحلل الذكي Gemini AI</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
