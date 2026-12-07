import React from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Boxes,
  Plus,
  ReceiptText,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BRANCH_LABELS } from '../data/seedData';
import {
  computeCashSummaryByCurrency,
  computePartyBalancesByCurrency,
  formatDateTime,
  formatMoney,
  formatStockDualUnit,
  getIsoDateKey,
  getProductBranchStock,
} from '../utils/accounting';

export type NavTab =
  | 'dashboard'
  | 'pos'
  | 'inventory'
  | 'invoices'
  | 'returns'
  | 'transfers'
  | 'parties'
  | 'cashbox'
  | 'analytics'
  | 'settings';

interface DashboardViewProps {
  onNavigate: (tab: NavTab) => void;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { state, activePermissions } = useStore();
  const branch = state.settings.activeBranch;
  const todayKey = getIsoDateKey(new Date().toISOString());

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

  const payables = state.parties
    .filter((p) => p.type === 'supplier' && (branch === 'all' || p.branchId === branch))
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

  const lowStockProducts = state.products
    .map((p) => ({
      product: p,
      qty: getProductBranchStock(p, branch),
    }))
    .filter(({ product, qty }) => qty <= product.minStock)
    .sort((a, b) => a.qty - b.qty);

  const ibbSalesYer = state.sales
    .filter((s) => s.branchId === 'ibb' && (s.currency || 'YER') === 'YER')
    .reduce((sum, s) => sum + s.total, 0);
  const qaidaSalesYer = state.sales
    .filter((s) => s.branchId === 'qaida' && (s.currency || 'YER') === 'YER')
    .reduce((sum, s) => sum + s.total, 0);

  const recentSales = branchSales.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Quick Action Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('pos')}
          className="min-h-[52px] flex items-center justify-center gap-2 rounded-2xl bg-teal-700 hover:bg-teal-800 active:scale-[0.99] text-white font-bold text-xs sm:text-sm px-3 py-3 transition-all shadow-sm"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>فاتورة بيع</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('parties')}
          className="min-h-[52px] flex items-center justify-center gap-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-600 text-slate-900 dark:text-slate-100 font-semibold text-xs sm:text-sm px-3 py-3 transition-colors"
        >
          <Users className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span>سندات وديون</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="min-h-[52px] flex items-center justify-center gap-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-600 text-slate-900 dark:text-slate-100 font-semibold text-xs sm:text-sm px-3 py-3 transition-colors"
        >
          <Boxes className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span>المخزون</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('returns')}
          className="min-h-[52px] flex items-center justify-center gap-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-600 text-slate-900 dark:text-slate-100 font-semibold text-xs sm:text-sm px-3 py-3 transition-colors"
        >
          <RotateCcw className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>المردودات</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('transfers')}
          className="min-h-[52px] flex items-center justify-center gap-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-600 text-slate-900 dark:text-slate-100 font-semibold text-xs sm:text-sm px-3 py-3 transition-colors"
        >
          <ArrowLeftRight className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span>تحويل فروع</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('analytics')}
          className="min-h-[52px] flex items-center justify-center gap-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-600 text-slate-900 dark:text-slate-100 font-semibold text-xs sm:text-sm px-3 py-3 transition-colors"
        >
          <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span>المحلل الذكي</span>
        </button>
      </section>

      {/* Primary KPI Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>مبيعات اليوم ({BRANCH_LABELS[branch]})</span>
            <ReceiptText className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          </div>
          <div className="mt-2.5 text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatMoney(todaySalesYer, 'YER')}
          </div>
          {todaySalesUsd > 0 && (
            <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              + {formatMoney(todaySalesUsd, 'USD')}
            </div>
          )}
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <span>{todaySales.length} فواتير اليوم</span>
            <span aria-hidden="true">·</span>
            <span>إجمالي {branchSales.length} فاتورة</span>
          </div>
        </div>

        {activePermissions.showCostAndProfit ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>صافي ربح اليوم (YER)</span>
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div
              className={`mt-2.5 text-2xl font-extrabold tabular-nums ${
                todayNetProfitYer >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {formatMoney(todayNetProfitYer, 'YER')}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <span>مجمل: {formatMoney(todayGrossProfitYer, 'YER')}</span>
              <span aria-hidden="true">·</span>
              <span>مصروف: {formatMoney(todayExpensesYer, 'YER')}</span>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>أصناف المخزون المتاحة</span>
              <Boxes className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            </div>
            <div className="mt-2.5 text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {state.products.length} صنف
            </div>
            <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              نواقص تحتاج طلب: {lowStockProducts.length}
            </div>
          </div>
        )}

        {activePermissions.viewCashBox ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>الصندوق النقدي (YER / USD)</span>
              <Banknote className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            </div>
            <div className="mt-2.5 text-xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatMoney(cashDual.YER.netCashInDrawer, 'YER')}
            </div>
            <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatMoney(cashDual.USD.netCashInDrawer, 'USD')}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              فروق عملات: {formatMoney(cashDual.fxDifferenceTotal, 'YER')}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>البيع النقدي اليوم</span>
              <Banknote className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            </div>
            <div className="mt-2.5 text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatMoney(
                todaySales
                  .filter((s) => (s.currency || 'YER') === 'YER')
                  .reduce((sum, s) => sum + s.paidAmount, 0),
                'YER',
              )}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">مقبوضات فواتير اليوم</div>
          </div>
        )}

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>ديون العملاء (YER / USD)</span>
            <ArrowDownLeft className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-2.5 text-xl font-extrabold text-amber-700 dark:text-amber-400 tabular-nums">
            {formatMoney(receivables.YER, 'YER')}
          </div>
          <div className="text-sm font-bold text-amber-700 dark:text-amber-400 tabular-nums">
            {formatMoney(receivables.USD, 'USD')}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            للموردين: {formatMoney(payables.YER, 'YER')}
          </div>
        </div>
      </section>

      {/* Two-Column Split: Low Stock Alerts + Recent Sales */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Low Stock Alerts */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h2 className="font-bold text-base text-slate-900 dark:text-slate-100">
                تنبيهات نواقص المخزون ({lowStockProducts.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              إدارة المخزون
            </button>
          </div>

          <div className="p-4 flex-1">
            {lowStockProducts.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                جميع الأصناف في مستوى آمن فوق الحد الأدنى.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {lowStockProducts.slice(0, 6).map(({ product, qty }) => (
                  <div key={product.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {product.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {product.category} · الحد: {product.minStock} {product.unit}
                      </div>
                    </div>
                    <div className="text-left shrink-0">
                      <span
                        className={`text-sm font-bold tabular-nums ${
                          qty === 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {formatStockDualUnit(qty, product)}
                      </span>
                      <div className="text-[11px] text-slate-400">
                        {qty === 0 ? 'نفد المخزون' : 'تحت الحد'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Recent Sales + Branch Comparison */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="font-bold text-base text-slate-900 dark:text-slate-100">
                أحدث فواتير المبيعات
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('invoices')}
                className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
              >
                عرض السجل الكامل
              </button>
            </div>
            <div className="p-4">
              {recentSales.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  لا توجد فواتير مبيعات مسجلة حتى الآن.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentSales.map((inv) => {
                    const invCurr = inv.currency || 'YER';
                    return (
                      <div key={inv.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400">
                              {inv.invoiceNumber}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                            <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                              {inv.customerName}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span>{BRANCH_LABELS[inv.branchId]}</span>
                            <span aria-hidden="true">·</span>
                            <span>{inv.paymentMethod === 'cash' ? 'نقدي' : 'آجل'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatDateTime(inv.date)}</span>
                          </div>
                        </div>
                        <div className="text-left shrink-0">
                          <div className="font-bold text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatMoney(inv.total, invCurr)}
                          </div>
                          {inv.remainingAmount > 0 && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
                              متبقي: {formatMoney(inv.remainingAmount, invCurr)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Branch Performance Summary */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                ملخص مبيعات الفروع التراكمي (YER)
              </h3>
              <ArrowUpRight className="w-4 h-4 text-slate-400" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">فرع إب - أبلان</div>
                <div className="mt-1 text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoney(ibbSalesYer, 'YER')}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">فرع القاعدة</div>
                <div className="mt-1 text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoney(qaidaSalesYer, 'YER')}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
