import React, { useMemo, useState } from 'react';
import { Banknote, Calendar, Download, Plus, Printer, Trash2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BranchId, CurrencyCode, ExpenseCategory } from '../types';
import { BRANCH_LABELS } from '../data/seedData';
import {
  buildCashTransactions,
  computeCashSummaryByCurrency,
  formatDateTime,
  formatMoney,
  getIsoDateKey,
  resolveEditableBranch,
} from '../utils/accounting';
import { exportToCsv } from '../utils/exportShare';

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'نقل وشحن',
  'إيجار',
  'رواتب وأجور',
  'كهرباء ومولد',
  'نثريات وصيانة',
];

interface CashboxExpensesViewProps {
  initialOpenExpense?: boolean;
  intentKey?: number;
}

export function CashboxExpensesView({
  initialOpenExpense = false,
  intentKey = 0,
}: CashboxExpensesViewProps = {}) {
  const { state, activePermissions, addExpense, deleteExpense, notify } = useStore();
  const branch = state.settings.activeBranch;

  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getIsoDateKey(new Date().toISOString()),
  );
  const [dateFilterEnabled, setDateFilterEnabled] = useState(false);
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | CurrencyCode>('ALL');
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);

  React.useEffect(() => {
    if (initialOpenExpense && activePermissions.viewCashBox) {
      setExpenseModalOpen(true);
    }
  }, [activePermissions.viewCashBox, initialOpenExpense, intentKey]);

  const [expForm, setExpForm] = useState({
    branchId: resolveEditableBranch(branch) as BranchId,
    currency: 'YER' as CurrencyCode,
    category: 'نثريات وصيانة' as ExpenseCategory,
    amount: '',
    note: '',
  });

  const activeDateFilter = dateFilterEnabled ? selectedDate : undefined;

  const dualCashReport = useMemo(
    () => computeCashSummaryByCurrency(state, branch, activeDateFilter),
    [activeDateFilter, branch, state],
  );

  const transactions = useMemo(() => {
    const all = buildCashTransactions(state, branch, activeDateFilter);
    if (currencyFilter === 'ALL') return all;
    return all.filter((t) => t.currency === currencyFilter);
  }, [activeDateFilter, branch, currencyFilter, state]);

  // Daily Closing Report metrics for selectedDate (YER primary + USD summary + FX + Discounts + Returns)
  const dailyClosing = useMemo(() => {
    const daySales = state.sales.filter(
      (s) => (branch === 'all' || s.branchId === branch) && getIsoDateKey(s.date) === selectedDate,
    );
    const dayReturns = (state.returns || []).filter(
      (r) => (branch === 'all' || r.branchId === branch) && getIsoDateKey(r.date) === selectedDate,
    );
    const dayVouchers = state.vouchers.filter(
      (v) => (branch === 'all' || v.branchId === branch) && getIsoDateKey(v.date) === selectedDate,
    );
    const dayExpenses = state.expenses.filter(
      (e) => (branch === 'all' || e.branchId === branch) && getIsoDateKey(e.date) === selectedDate,
    );
    const dayPurchases = state.purchases.filter(
      (p) => (branch === 'all' || p.branchId === branch) && getIsoDateKey(p.date) === selectedDate,
    );

    const yerSales = daySales.filter((s) => (s.currency || 'YER') === 'YER');
    const usdSales = daySales.filter((s) => s.currency === 'USD');

    const grossSalesYer = yerSales.reduce((s, x) => s + x.total, 0);
    const grossSalesUsd = usdSales.reduce((s, x) => s + x.total, 0);

    const returnsProfitReverseYer = dayReturns
      .filter((r) => r.type === 'sales_return' && (r.currency || 'YER') === 'YER')
      .reduce((s, r) => s + r.profitImpact, 0);

    const grossProfitYer =
      yerSales.reduce((s, x) => s + x.netProfit, 0) + returnsProfitReverseYer;

    const allowedDiscount =
      yerSales.reduce((s, x) => s + (x.discount || 0), 0) +
      dayVouchers.filter((v) => v.type === 'receipt').reduce((s, v) => s + (v.discountAmount || 0), 0);

    const earnedDiscount =
      dayPurchases
        .filter((p) => (p.currency || 'YER') === 'YER')
        .reduce((s, x) => s + (x.discount || 0), 0) +
      dayVouchers.filter((v) => v.type === 'payment').reduce((s, v) => s + (v.discountAmount || 0), 0);

    const fxDiffDay = dayVouchers.reduce((s, v) => s + (v.exchangeDifference || 0), 0);

    const expensesYer = dayExpenses
      .filter((e) => (e.currency || 'YER') === 'YER')
      .reduce((s, x) => s + x.amount, 0);

    const netActualProfitYer = grossProfitYer - expensesYer + earnedDiscount + fxDiffDay;

    return {
      grossSalesYer,
      grossSalesUsd,
      expensesYer,
      allowedDiscount,
      earnedDiscount,
      fxDiffDay,
      netActualProfitYer,
    };
  }, [branch, selectedDate, state.expenses, state.purchases, state.returns, state.sales, state.vouchers]);

  if (!activePermissions.viewCashBox) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
        <h3 className="font-bold text-lg text-slate-900 dark:text-slate-100">
          الوصول مقيد حسب الصلاحية
        </h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
          لم يفعل المالك صلاحية «الاطلاع على الصندوق العام والتقارير» لدورك الحالي.
        </p>
      </div>
    );
  }

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.max(0, Number(expForm.amount) || 0);
    if (amount <= 0) {
      notify('يرجى إدخال مبلغ المصروف.', 'error');
      return;
    }
    addExpense({
      branchId: expForm.branchId,
      currency: expForm.currency,
      category: expForm.category,
      amount,
      date: new Date().toISOString(),
      note: expForm.note.trim() || expForm.category,
    });
    setExpenseModalOpen(false);
    setExpForm({
      branchId: resolveEditableBranch(branch),
      currency: 'YER',
      category: 'نثريات وصيانة',
      amount: '',
      note: '',
    });
  };

  const handleExportCashCsv = () => {
    exportToCsv(
      `cashbox-${branch}-${selectedDate}.csv`,
      ['التاريخ', 'الفرع', 'العملة', 'النوع', 'التصنيف', 'المرجع', 'البيان', 'المبلغ'],
      transactions.map((t) => [
        formatDateTime(t.date),
        BRANCH_LABELS[t.branchId],
        t.currency,
        t.kind === 'in' ? 'مقبوض (وارد)' : 'مدفوع (صادر)',
        t.category,
        t.reference,
        t.description,
        t.amount,
      ]),
    );
    notify('تم تصدير حركات الصندوقين بصيغة Excel/CSV.');
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
            الصناديق النقدية والمصروفات ({BRANCH_LABELS[branch]})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            صندوقان مستقلان للريال اليمني والدولار الأمريكي مع تتبع فروق العملات والخصومات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCashCsv}
            className="min-h-[44px] flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-semibold whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>تصدير Excel</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-semibold whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة التقرير</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setExpForm({ ...expForm, branchId: resolveEditableBranch(branch) });
              setExpenseModalOpen(true);
            }}
            className="min-h-[44px] flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 text-sm font-bold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>تسجيل مصروف</span>
          </button>
        </div>
      </div>

      {/* Split Independent Currency Drawers */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Banknote className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <h3 className="font-extrabold text-base">صندوق الريال اليمني (YER)</h3>
            </div>
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300">
              YER
            </span>
          </div>
          <div className="text-2xl font-extrabold text-teal-700 dark:text-teal-400 tabular-nums">
            {formatMoney(dualCashReport.YER.netCashInDrawer, 'YER')}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs tabular-nums">
            <div>
              <span className="text-slate-400 block">وارد (مبيعات + قبض + رد مشتريات)</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                {formatMoney(
                  dualCashReport.YER.cashFromSales +
                    dualCashReport.YER.cashFromReceipts +
                    dualCashReport.YER.cashFromPurchaseReturns,
                  'YER',
                )}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">صادر (مشتريات + صرف + مصروف + رد بيع)</span>
              <span className="font-bold text-red-600 dark:text-red-400">
                {formatMoney(
                  dualCashReport.YER.cashOutPurchases +
                    dualCashReport.YER.cashOutPayments +
                    dualCashReport.YER.cashOutSalesReturns +
                    dualCashReport.YER.cashOutExpenses,
                  'YER',
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Banknote className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <h3 className="font-extrabold text-base">صندوق الدولار الأمريكي (USD)</h3>
            </div>
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
              USD $
            </span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatMoney(dualCashReport.USD.netCashInDrawer, 'USD')}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs tabular-nums">
            <div>
              <span className="text-slate-400 block">وارد (مبيعات + قبض + رد مشتريات)</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                {formatMoney(
                  dualCashReport.USD.cashFromSales +
                    dualCashReport.USD.cashFromReceipts +
                    dualCashReport.USD.cashFromPurchaseReturns,
                  'USD',
                )}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">صادر (مشتريات + صرف + مصروف + رد بيع)</span>
              <span className="font-bold text-red-600 dark:text-red-400">
                {formatMoney(
                  dualCashReport.USD.cashOutPurchases +
                    dualCashReport.USD.cashOutPayments +
                    dualCashReport.USD.cashOutSalesReturns +
                    dualCashReport.USD.cashOutExpenses,
                  'USD',
                )}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Daily Closing Report & Accounting Discounts / FX Differences */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="font-extrabold text-base text-slate-900 dark:text-slate-100">
              تقرير الإغلاق اليومي وحسابات الفروق والخصومات
            </h3>
            <p className="text-xs text-slate-500">اختر التاريخ لعرض إغلاق اليوم المحدد</p>
          </div>
          <div className="no-print flex items-center gap-2">
            <div className="relative flex items-center">
              <Calendar className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="min-h-[40px] pr-9 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
              />
            </div>
            <button
              type="button"
              onClick={() => setDateFilterEnabled((v) => !v)}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold border whitespace-nowrap ${
                dateFilterEnabled
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700'
              }`}
            >
              {dateFilterEnabled ? 'عرض كل التواريخ' : 'تصفية السجل بهذا اليوم'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
            <span className="text-[11px] text-slate-500 block">مبيعات اليوم (YER)</span>
            <span className="font-extrabold text-sm sm:text-base tabular-nums">
              {formatMoney(dailyClosing.grossSalesYer, 'YER')}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
            <span className="text-[11px] text-slate-500 block">مبيعات اليوم (USD)</span>
            <span className="font-extrabold text-sm sm:text-base text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatMoney(dailyClosing.grossSalesUsd, 'USD')}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
            <span className="text-[11px] text-slate-500 block">الخصم المسموح به (تراكمي)</span>
            <span className="font-extrabold text-sm sm:text-base text-amber-700 dark:text-amber-400 tabular-nums">
              {formatMoney(dualCashReport.allowedDiscountTotal, 'YER')}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
            <span className="text-[11px] text-slate-500 block">الخصم المكتسب (تراكمي)</span>
            <span className="font-extrabold text-sm sm:text-base text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatMoney(dualCashReport.earnedDiscountTotal, 'YER')}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
            <span className="text-[11px] text-slate-500 block">فروق بيع وشراء العملات</span>
            <span className="font-extrabold text-sm sm:text-base tabular-nums">
              {formatMoney(dualCashReport.fxDifferenceTotal, 'YER')}
            </span>
          </div>
          {activePermissions.showCostAndProfit && (
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
              <span className="text-[11px] text-emerald-700 dark:text-emerald-400 block font-semibold">
                صافي ربح اليوم (YER)
              </span>
              <span className="font-extrabold text-sm sm:text-base text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatMoney(dailyClosing.netActualProfitYer, 'YER')}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Cash Movements Table */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-base">
            سجل حركات الصندوقين والمصروفات ({transactions.length})
          </h3>
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs">
            {(['ALL', 'YER', 'USD'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrencyFilter(c)}
                className={`px-2.5 py-1 rounded-lg font-bold ${
                  currencyFilter === c
                    ? 'bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                {c === 'ALL' ? 'الكل' : c}
              </button>
            ))}
          </div>
        </div>

        {transactions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            لا توجد حركات نقدية أو مصروفات في النطاق المحدد.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {transactions.map((row) => {
              const isExpense = row.id.startsWith('cash-exp-');
              const expId = isExpense ? row.id.replace('cash-exp-', '') : null;

              return (
                <div
                  key={row.id}
                  className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-bold ${
                          row.kind === 'in'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {row.kind === 'in' ? 'وارد (+)' : 'صادر (-)'}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {row.description}
                      </span>
                      <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                        {row.currency}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                      <span>{row.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{BRANCH_LABELS[row.branchId]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDateTime(row.date)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-extrabold text-sm sm:text-base tabular-nums ${
                        row.kind === 'in'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {row.kind === 'in' ? '+' : '-'}
                      {formatMoney(row.amount, row.currency)}
                    </span>
                    {isExpense && expId && activePermissions.deleteInvoices && (
                      <button
                        type="button"
                        onClick={() => deleteExpense(expId)}
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                        title="حذف المصروف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add Expense Modal */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-extrabold text-lg">تسجيل مصروف تشغيلي</h3>
              <button type="button" onClick={() => setExpenseModalOpen(false)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveExpense} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">الفرع</label>
                  <select
                    value={expForm.branchId}
                    onChange={(e) => setExpForm({ ...expForm, branchId: e.target.value as BranchId })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    <option value="ibb">فرع إب - أبلان</option>
                    <option value="qaida">فرع القاعدة</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">الصندوق / العملة</label>
                  <select
                    value={expForm.currency}
                    onChange={(e) => setExpForm({ ...expForm, currency: e.target.value as CurrencyCode })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-bold"
                  >
                    <option value="YER">ريال يمني (YER)</option>
                    <option value="USD">دولار أمريكي (USD)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">بند المصروف</label>
                <select
                  value={expForm.category}
                  onChange={(e) =>
                    setExpForm({ ...expForm, category: e.target.value as ExpenseCategory })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  المبلغ ({expForm.currency}) *
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={expForm.amount}
                  onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">البيان</label>
                <input
                  type="text"
                  value={expForm.note}
                  onChange={(e) => setExpForm({ ...expForm, note: e.target.value })}
                  placeholder="تفاصيل المصروف..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold"
                >
                  حفظ المصروف
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
