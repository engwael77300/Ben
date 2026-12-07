import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Boxes,
  Download,
  FileSpreadsheet,
  Printer,
  Scale,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BRANCH_LABELS } from '../data/seedData';
import {
  computeCashSummaryByCurrency,
  computePartyBalancesByCurrency,
  formatMoney,
  formatStockDualUnit,
  getProductBranchStock,
} from '../utils/accounting';
import { exportToCsv } from '../utils/exportShare';
import { OFFICIAL_STORE_INFO, PbsHexCubeLogo } from './BrandLogo';

export type ReportTabType = 'movement' | 'pnl' | 'trial' | 'balance_sheet';

interface ReportsViewProps {
  initialTab?: ReportTabType;
  onOpenAi: () => void;
  onOpenParties: () => void;
  onBack: () => void;
}

export function ReportsView({
  initialTab = 'pnl',
  onOpenAi,
  onOpenParties,
  onBack,
}: ReportsViewProps) {
  const { state, activePermissions, notify } = useStore();
  const branch = state.settings.activeBranch;
  const rate = state.settings.defaultExchangeRate || 535;
  const [activeTab, setActiveTab] = useState<ReportTabType>(initialTab);

  React.useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // 1. Item Movement Summary per product
  const itemMovements = useMemo(() => {
    const branchSales = state.sales.filter((s) => branch === 'all' || s.branchId === branch);
    const branchPurchases = state.purchases.filter((p) => branch === 'all' || p.branchId === branch);
    const branchReturns = (state.returns || []).filter(
      (r) => branch === 'all' || r.branchId === branch,
    );
    const branchTransfers = (state.transfers || []).filter(
      (t) => branch === 'all' || t.fromBranch === branch || t.toBranch === branch,
    );

    return state.products.map((prod) => {
      const soldBase = branchSales.reduce(
        (sum, s) =>
          sum +
          s.items
            .filter((it) => it.productId === prod.id)
            .reduce((isum, it) => isum + (it.baseQuantity ?? it.quantity * (it.conversionFactor || 1)), 0),
        0,
      );
      const purchasedBase = branchPurchases.reduce(
        (sum, p) =>
          sum +
          p.items
            .filter((it) => it.productId === prod.id)
            .reduce((isum, it) => isum + (it.baseQuantity ?? it.quantity * (it.conversionFactor || 1)), 0),
        0,
      );
      const salesReturnBase = branchReturns
        .filter((r) => r.type === 'sales_return')
        .reduce(
          (sum, r) =>
            sum +
            r.items
              .filter((it) => it.productId === prod.id)
              .reduce((isum, it) => isum + it.baseQuantity, 0),
          0,
        );
      const purchaseReturnBase = branchReturns
        .filter((r) => r.type === 'purchase_return')
        .reduce(
          (sum, r) =>
            sum +
            r.items
              .filter((it) => it.productId === prod.id)
              .reduce((isum, it) => isum + it.baseQuantity, 0),
          0,
        );
      const transfersCount = branchTransfers.filter((t) =>
        t.items.some((it) => it.productId === prod.id),
      ).length;

      return {
        product: prod,
        currentBase: getProductBranchStock(prod, branch),
        purchasedBase,
        soldBase,
        salesReturnBase,
        purchaseReturnBase,
        transfersCount,
      };
    });
  }, [branch, state.products, state.purchases, state.returns, state.sales, state.transfers]);

  // 2. Financial Aggregations (normalized to YER equivalent + separate native YER/USD where needed)
  const financial = useMemo(() => {
    const toYer = (val: number, curr?: string) => (curr === 'USD' ? val * rate : val);

    const branchSales = state.sales.filter((s) => branch === 'all' || s.branchId === branch);
    const branchPurchases = state.purchases.filter((p) => branch === 'all' || p.branchId === branch);
    const branchReturns = (state.returns || []).filter(
      (r) => branch === 'all' || r.branchId === branch,
    );
    const branchVouchers = state.vouchers.filter((v) => branch === 'all' || v.branchId === branch);
    const branchExpenses = state.expenses.filter((e) => branch === 'all' || e.branchId === branch);

    const grossSales = branchSales.reduce((s, x) => s + toYer(x.total, x.currency), 0);
    const totalSalesReturns = branchReturns
      .filter((r) => r.type === 'sales_return')
      .reduce((s, r) => s + toYer(r.total, r.currency), 0);
    const netSales = grossSales - totalSalesReturns;

    const totalPurchases = branchPurchases.reduce((s, x) => s + toYer(x.total, x.currency), 0);
    const totalPurchaseReturns = branchReturns
      .filter((r) => r.type === 'purchase_return')
      .reduce((s, r) => s + toYer(r.total, r.currency), 0);

    const cogsSold = branchSales.reduce((s, x) => s + toYer(x.totalCost, x.currency), 0);
    const cogsReturned = branchReturns
      .filter((r) => r.type === 'sales_return')
      .reduce((s, r) => s + toYer(r.totalCost, r.currency), 0);
    const netCogs = Math.max(0, cogsSold - cogsReturned);

    const allowedDiscount =
      branchSales.reduce((s, x) => s + toYer(x.discount || 0, x.currency), 0) +
      branchVouchers
        .filter((v) => v.type === 'receipt')
        .reduce((s, v) => s + toYer(v.discountAmount || 0, v.targetAccountCurrency || v.currency), 0);

    const earnedDiscount =
      branchPurchases.reduce((s, x) => s + toYer(x.discount || 0, x.currency), 0) +
      branchVouchers
        .filter((v) => v.type === 'payment')
        .reduce((s, v) => s + toYer(v.discountAmount || 0, v.targetAccountCurrency || v.currency), 0);

    const fxDiff = branchVouchers.reduce((s, v) => s + (v.exchangeDifference || 0), 0);
    const totalExpenses = branchExpenses.reduce((s, x) => s + toYer(x.amount, x.currency), 0);

    const grossProfit = netSales - netCogs;
    const netProfit = grossProfit - totalExpenses + earnedDiscount + fxDiff;

    const cashSummary = computeCashSummaryByCurrency(state, branch);
    const totalCashEquivYer =
      cashSummary.YER.netCashInDrawer + cashSummary.USD.netCashInDrawer * rate;

    const inventoryValue = state.products.reduce(
      (sum, p) => sum + getProductBranchStock(p, branch) * p.costPrice,
      0,
    );

    const receivables = state.parties
      .filter((p) => p.type === 'customer' && (branch === 'all' || p.branchId === branch))
      .reduce((sum, p) => {
        const b = computePartyBalancesByCurrency(
          p,
          state.sales,
          state.purchases,
          state.vouchers,
          state.returns,
        );
        return sum + Math.max(0, b.YER.currentBalance) + Math.max(0, b.USD.currentBalance) * rate;
      }, 0);

    const payables = state.parties
      .filter((p) => p.type === 'supplier' && (branch === 'all' || p.branchId === branch))
      .reduce((sum, p) => {
        const b = computePartyBalancesByCurrency(
          p,
          state.sales,
          state.purchases,
          state.vouchers,
          state.returns,
        );
        return sum + Math.max(0, b.YER.currentBalance) + Math.max(0, b.USD.currentBalance) * rate;
      }, 0);

    const totalAssets = totalCashEquivYer + inventoryValue + receivables;
    const impliedEquity = totalAssets - payables;

    return {
      grossSales,
      totalSalesReturns,
      netSales,
      totalPurchases,
      totalPurchaseReturns,
      netCogs,
      allowedDiscount,
      earnedDiscount,
      fxDiff,
      totalExpenses,
      grossProfit,
      netProfit,
      cashSummary,
      totalCashEquivYer,
      inventoryValue,
      receivables,
      payables,
      totalAssets,
      impliedEquity,
    };
  }, [branch, rate, state]);

  const handleExportMovementCsv = () => {
    const headers = ['الكود', 'الصنف', 'المشتريات', 'المبيعات', 'مردود مبيعات', 'مردود مشتريات', 'الرصيد الحالي'];
    const rows = itemMovements.map((m) => [
      m.product.code,
      m.product.name,
      m.purchasedBase,
      m.soldBase,
      m.salesReturnBase,
      m.purchaseReturnBase,
      formatStockDualUnit(m.currentBase, m.product),
    ]);
    exportToCsv(`item-movement-${branch}.csv`, headers, rows);
    notify('تم تصدير تقرير حركة الأصناف بصيغة Excel/CSV.');
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="no-print rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 fintech-card">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center"
            aria-label="رجوع"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display font-extrabold text-lg text-slate-900 dark:text-slate-100">
              التقارير المحاسبية والمخزنية ({BRANCH_LABELS[branch]})
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              تقارير فورية مبنية على بيانات الفروع المحلية بسعر صرف {rate} ر.ي/$
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenParties}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            كشوفات العملاء والموردين
          </button>
          <button
            type="button"
            onClick={onOpenAi}
            className="min-h-[40px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>المحلل الذكي Gemini AI</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة</span>
          </button>
        </div>
      </div>

      {/* Segmented Report Tabs */}
      <div className="no-print flex items-center gap-1.5 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-2xl overflow-x-auto">
        {(
          [
            { id: 'movement', label: 'حركة الأصناف', icon: Boxes },
            { id: 'pnl', label: 'الأرباح والخسائر', icon: TrendingUp },
            { id: 'trial', label: 'ميزان المراجعة', icon: Scale },
            { id: 'balance_sheet', label: 'المركز المالي', icon: BarChart3 },
          ] as Array<{ id: ReportTabType; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition-colors ${
                active
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Print Brand Header */}
      <div className="hidden print:flex items-center justify-between pb-3 border-b border-slate-300">
        <div className="flex items-center gap-2">
          <PbsHexCubeLogo size={38} />
          <div>
            <div className="font-bold text-base">{OFFICIAL_STORE_INFO.fullName}</div>
            <div className="text-xs text-slate-600">{BRANCH_LABELS[branch]}</div>
          </div>
        </div>
        <div className="text-xs text-slate-600">{OFFICIAL_STORE_INFO.phones}</div>
      </div>

      {/* Tab 1: Item Movement */}
      {activeTab === 'movement' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden fintech-card">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <h2 className="font-bold text-base">تقرير حركة الأصناف التفصيلي</h2>
            <button
              type="button"
              onClick={handleExportMovementCsv}
              className="no-print min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>تصدير Excel</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <th className="py-3 px-4 text-right font-semibold">الصنف</th>
                  <th className="py-3 px-3 text-center font-semibold">وارد (شراء)</th>
                  <th className="py-3 px-3 text-center font-semibold">منصرف (بيع)</th>
                  <th className="py-3 px-3 text-center font-semibold">مرتجع بيع</th>
                  <th className="py-3 px-3 text-center font-semibold">مرتجع شراء</th>
                  <th className="py-3 px-4 text-left font-semibold">الرصيد الحالي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {itemMovements.map((m) => (
                  <tr key={m.product.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {m.product.name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">{m.product.code}</div>
                    </td>
                    <td className="py-3 px-3 text-center tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                      +{m.purchasedBase} {m.product.unit}
                    </td>
                    <td className="py-3 px-3 text-center tabular-nums text-teal-700 dark:text-teal-400 font-semibold">
                      -{m.soldBase} {m.product.unit}
                    </td>
                    <td className="py-3 px-3 text-center tabular-nums">{m.salesReturnBase}</td>
                    <td className="py-3 px-3 text-center tabular-nums">{m.purchaseReturnBase}</td>
                    <td className="py-3 px-4 text-left font-bold tabular-nums">
                      {formatStockDualUnit(m.currentBase, m.product)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Profit & Loss */}
      {activeTab === 'pnl' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-4 fintech-card">
          {!activePermissions.showCostAndProfit ? (
            <div className="py-10 text-center text-sm text-slate-500">
              تقرير الأرباح والخسائر متاح لصلاحيات المالك والمدير فقط.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h2 className="font-bold text-base">قائمة الأرباح والخسائر (معادل YER)</h2>
                <FileSpreadsheet className="w-5 h-5 text-teal-600" />
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                <div className="py-3 flex items-center justify-between">
                  <span className="font-semibold">إجمالي المبيعات</span>
                  <span className="font-bold tabular-nums">{formatMoney(financial.grossSales, 'YER')}</span>
                </div>
                <div className="py-3 flex items-center justify-between text-rose-600 dark:text-rose-400">
                  <span>(-) مردودات المبيعات</span>
                  <span className="font-bold tabular-nums">({formatMoney(financial.totalSalesReturns, 'YER')})</span>
                </div>
                <div className="py-3 flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>(-) تكلفة البضاعة المباعة</span>
                  <span className="font-bold tabular-nums">({formatMoney(financial.netCogs, 'YER')})</span>
                </div>
                <div className="py-3 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/60 px-3 rounded-xl font-bold">
                  <span>مجمل الربح التشغيلي</span>
                  <span className="text-teal-700 dark:text-teal-400 tabular-nums">
                    {formatMoney(financial.grossProfit, 'YER')}
                  </span>
                </div>
                <div className="py-3 flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                  <span>(+) الخصم المكتسب من الموردين</span>
                  <span className="font-bold tabular-nums">{formatMoney(financial.earnedDiscount, 'YER')}</span>
                </div>
                <div className="py-3 flex items-center justify-between">
                  <span>(+/-) فروق بيع وشراء العملات</span>
                  <span className="font-bold tabular-nums">{formatMoney(financial.fxDiff, 'YER')}</span>
                </div>
                <div className="py-3 flex items-center justify-between text-rose-600 dark:text-rose-400">
                  <span>(-) المصروفات التشغيلية اليومية</span>
                  <span className="font-bold tabular-nums">({formatMoney(financial.totalExpenses, 'YER')})</span>
                </div>
                <div className="py-3.5 flex items-center justify-between bg-emerald-50/70 dark:bg-emerald-950/25 px-3 rounded-xl text-base font-extrabold">
                  <span>صافي الربح النهائي</span>
                  <span
                    className={`tabular-nums ${
                      financial.netProfit >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatMoney(financial.netProfit, 'YER')}
                  </span>
                </div>
              </div>
              <div className="text-xs text-slate-500">
                الخصم المسموح به للعملاء (مستقطع ضمن صافي الفواتير والسندات):{' '}
                <span className="font-bold tabular-nums">
                  {formatMoney(financial.allowedDiscount, 'YER')}
                </span>
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 3: Trial Balance */}
      {activeTab === 'trial' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden fintech-card">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-bold text-base">ميزان المراجعة التحليلي (معادل YER)</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <th className="py-3 px-4 text-right font-semibold">اسم الحساب</th>
                  <th className="py-3 px-4 text-center font-semibold">مدين (أصول / مصروف)</th>
                  <th className="py-3 px-4 text-left font-semibold">دائن (خصوم / إيراد)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {[
                  { name: 'صندوق الريال اليمني (YER)', debit: financial.cashSummary.YER.netCashInDrawer, credit: 0 },
                  { name: 'صندوق الدولار الأمريكي (مُقوّم بالريال)', debit: financial.cashSummary.USD.netCashInDrawer * rate, credit: 0 },
                  { name: 'مخزون البضاعة بسعر التكلفة', debit: financial.inventoryValue, credit: 0 },
                  { name: 'ذمم العملاء المدينة', debit: financial.receivables, credit: 0 },
                  { name: 'ذمم الموردين الدائنة', debit: 0, credit: financial.payables },
                  { name: 'المبيعات الإجمالية', debit: 0, credit: financial.grossSales },
                  { name: 'مردودات المبيعات', debit: financial.totalSalesReturns, credit: 0 },
                  { name: 'المشتريات وتوريدات البضاعة', debit: financial.totalPurchases, credit: 0 },
                  { name: 'المصروفات التشغيلية', debit: financial.totalExpenses, credit: 0 },
                  { name: 'الخصم المكتسب وفروق العملات', debit: 0, credit: financial.earnedDiscount + Math.max(0, financial.fxDiff) },
                ].map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-3 px-4 font-semibold">{row.name}</td>
                    <td className="py-3 px-4 text-center tabular-nums font-bold text-teal-700 dark:text-teal-400">
                      {row.debit > 0 ? formatMoney(row.debit, 'YER') : '—'}
                    </td>
                    <td className="py-3 px-4 text-left tabular-nums font-bold text-amber-700 dark:text-amber-400">
                      {row.credit > 0 ? formatMoney(row.credit, 'YER') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Balance Sheet */}
      {activeTab === 'balance_sheet' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 fintech-card">
            <h3 className="font-bold text-base text-teal-700 dark:text-teal-400 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              الأصول والموجودات
            </h3>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span>النقدية بالصناديق (YER + USD)</span>
                <span className="font-bold tabular-nums">{formatMoney(financial.totalCashEquivYer, 'YER')}</span>
              </div>
              <div className="flex justify-between">
                <span>تقييم المخزون الحالي بالتكلفة</span>
                <span className="font-bold tabular-nums">{formatMoney(financial.inventoryValue, 'YER')}</span>
              </div>
              <div className="flex justify-between">
                <span>ديون عند العملاء (الذمم المدينة)</span>
                <span className="font-bold tabular-nums">{formatMoney(financial.receivables, 'YER')}</span>
              </div>
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between font-extrabold text-base">
                <span>إجمالي الأصول</span>
                <span className="text-teal-700 dark:text-teal-400 tabular-nums">
                  {formatMoney(financial.totalAssets, 'YER')}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 fintech-card">
            <h3 className="font-bold text-base text-amber-700 dark:text-amber-400 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              الالتزامات وحقوق الملكية
            </h3>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span>مستحقات للموردين (الذمم الدائنة)</span>
                <span className="font-bold tabular-nums text-amber-700 dark:text-amber-400">
                  {formatMoney(financial.payables, 'YER')}
                </span>
              </div>
              <div className="flex justify-between">
                <span>صافي حقوق الملكية ورأس المال والأرباح</span>
                <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoney(financial.impliedEquity, 'YER')}
                </span>
              </div>
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between font-extrabold text-base">
                <span>إجمالي الالتزامات وحقوق الملكية</span>
                <span className="tabular-nums">{formatMoney(financial.totalAssets, 'YER')}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
