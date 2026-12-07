import {
  BranchFilter,
  BranchId,
  CurrencyCode,
  Expense,
  Party,
  Product,
  PurchaseInvoice,
  ReturnInvoice,
  SaleInvoice,
  StoreState,
  Voucher,
} from '../types';
import { BRANCH_LABELS } from '../data/seedData';

export function getCurrencyLabel(curr: CurrencyCode | string = 'YER'): string {
  if (curr === 'USD') return '$';
  if (curr === 'YER') return 'ر.ي';
  return curr;
}

export function formatMoney(amount: number, currency: CurrencyCode | string = 'YER'): string {
  const safe = Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0;
  const label = getCurrencyLabel(currency);
  return `${safe.toLocaleString('en-US')} ${label}`;
}

export function formatNumber(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  return safe.toLocaleString('en-US');
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('ar-YE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatDateOnly(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('ar-YE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function getIsoDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getBranchLabel(branch: BranchFilter): string {
  return BRANCH_LABELS[branch];
}

export function resolveEditableBranch(branchFilter: BranchFilter): BranchId {
  return branchFilter === 'all' ? 'ibb' : branchFilter;
}

export function getProductBranchStock(product: Product, branch: BranchFilter): number {
  if (branch === 'all') {
    return (product.stockByBranch.ibb || 0) + (product.stockByBranch.qaida || 0);
  }
  return product.stockByBranch[branch] || 0;
}

/**
 * تنسيق الرصيد المخزني بصيغة الوحدتين (مثال: 14 كرتون و 6 باكت)
 */
export function formatStockDualUnit(baseQty: number, product: Product): string {
  const safeQty = Math.max(0, Math.round(baseQty));
  if (product.majorUnit && product.conversionFactor && product.conversionFactor > 1) {
    const majorCount = Math.floor(safeQty / product.conversionFactor);
    const remainderBase = safeQty % product.conversionFactor;
    if (majorCount > 0 && remainderBase > 0) {
      return `${majorCount} ${product.majorUnit} و ${remainderBase} ${product.unit}`;
    }
    if (majorCount > 0) {
      return `${majorCount} ${product.majorUnit}`;
    }
    return `${remainderBase} ${product.unit}`;
  }
  return `${safeQty} ${product.unit}`;
}

export interface PartyCurrencySummary {
  openingBalance: number;
  totalInvoices: number;
  totalReturns: number;
  totalInvoicePaid: number;
  totalVouchers: number;
  totalDiscounts: number;
  currentBalance: number;
}

export interface PartyDualCurrencyBalance {
  YER: PartyCurrencySummary;
  USD: PartyCurrencySummary;
  lastActivityDate: string;
}

export function computePartyBalancesByCurrency(
  party: Party,
  sales: SaleInvoice[],
  purchases: PurchaseInvoice[],
  vouchers: Voucher[],
  returns: ReturnInvoice[] = [],
): PartyDualCurrencyBalance {
  const calcForCurrency = (curr: CurrencyCode): PartyCurrencySummary => {
    const opening =
      party.openingBalanceByCurrency?.[curr] !== undefined
        ? party.openingBalanceByCurrency[curr]
        : curr === (party.currency || 'YER')
          ? party.openingBalance
          : 0;

    // Vouchers settling this currency (handles cross-currency settledAmountInTargetCurrency!)
    const partyVouchers = vouchers.filter((v) => {
      if (v.partyId !== party.id) return false;
      const targetCurr = v.targetAccountCurrency || v.currency || 'YER';
      return targetCurr === curr;
    });

    const totalVouchers = partyVouchers.reduce(
      (sum, v) => sum + (v.settledAmountInTargetCurrency ?? v.amount),
      0,
    );
    const totalDiscounts = partyVouchers.reduce((sum, v) => sum + (v.discountAmount || 0), 0);

    if (party.type === 'customer') {
      const partySales = sales.filter((s) => s.customerId === party.id && (s.currency || 'YER') === curr);
      const totalInvoices = partySales.reduce((sum, s) => sum + s.total, 0);
      const totalInvoicePaid = partySales.reduce((sum, s) => sum + s.paidAmount, 0);

      const creditReturns = returns
        .filter(
          (r) =>
            r.type === 'sales_return' &&
            r.partyId === party.id &&
            r.paymentMethod === 'credit' &&
            (r.currency || 'YER') === curr,
        )
        .reduce((sum, r) => sum + r.total, 0);

      const currentBalance =
        opening + totalInvoices - totalInvoicePaid - totalVouchers - totalDiscounts - creditReturns;

      return {
        openingBalance: opening,
        totalInvoices,
        totalReturns: creditReturns,
        totalInvoicePaid,
        totalVouchers,
        totalDiscounts,
        currentBalance,
      };
    } else {
      const partyPurchases = purchases.filter(
        (p) => p.supplierId === party.id && (p.currency || 'YER') === curr,
      );
      const totalInvoices = partyPurchases.reduce((sum, p) => sum + p.total, 0);
      const totalInvoicePaid = partyPurchases.reduce((sum, p) => sum + p.paidAmount, 0);

      const creditReturns = returns
        .filter(
          (r) =>
            r.type === 'purchase_return' &&
            r.partyId === party.id &&
            r.paymentMethod === 'credit' &&
            (r.currency || 'YER') === curr,
        )
        .reduce((sum, r) => sum + r.total, 0);

      const currentBalance =
        opening + totalInvoices - totalInvoicePaid - totalVouchers - totalDiscounts - creditReturns;

      return {
        openingBalance: opening,
        totalInvoices,
        totalReturns: creditReturns,
        totalInvoicePaid,
        totalVouchers,
        totalDiscounts,
        currentBalance,
      };
    }
  };

  const dates = [
    party.createdAt,
    ...sales.filter((s) => s.customerId === party.id).map((s) => s.date),
    ...purchases.filter((p) => p.supplierId === party.id).map((p) => p.date),
    ...vouchers.filter((v) => v.partyId === party.id).map((v) => v.date),
    ...returns.filter((r) => r.partyId === party.id).map((r) => r.date),
  ].sort();

  return {
    YER: calcForCurrency('YER'),
    USD: calcForCurrency('USD'),
    lastActivityDate: dates[dates.length - 1] || party.createdAt,
  };
}

/** Backward-compatible summary (YER primary) */
export interface PartyBalanceSummary {
  openingBalance: number;
  totalInvoices: number;
  totalInvoicePaid: number;
  totalVouchers: number;
  currentBalance: number;
  lastActivityDate: string;
}

export function computePartyBalance(
  party: Party,
  sales: SaleInvoice[],
  purchases: PurchaseInvoice[],
  vouchers: Voucher[],
  returns: ReturnInvoice[] = [],
): PartyBalanceSummary {
  const dual = computePartyBalancesByCurrency(party, sales, purchases, vouchers, returns);
  return {
    openingBalance: dual.YER.openingBalance,
    totalInvoices: dual.YER.totalInvoices,
    totalInvoicePaid: dual.YER.totalInvoicePaid,
    totalVouchers: dual.YER.totalVouchers,
    currentBalance: dual.YER.currentBalance,
    lastActivityDate: dual.lastActivityDate,
  };
}

export interface LedgerEntry {
  id: string;
  date: string;
  reference: string;
  currency: CurrencyCode;
  description: string;
  debit: number; // عليه / زيادة دين
  credit: number; // له / سداد
  runningBalance: number;
}

export function buildPartyLedger(
  party: Party,
  sales: SaleInvoice[],
  purchases: PurchaseInvoice[],
  vouchers: Voucher[],
  returns: ReturnInvoice[] = [],
  currencyFilter: CurrencyCode = 'YER',
): LedgerEntry[] {
  const rawEvents: Array<Omit<LedgerEntry, 'runningBalance'>> = [];

  const opening =
    party.openingBalanceByCurrency?.[currencyFilter] !== undefined
      ? party.openingBalanceByCurrency[currencyFilter]
      : currencyFilter === (party.currency || 'YER')
        ? party.openingBalance
        : 0;

  if (opening !== 0) {
    rawEvents.push({
      id: `open-${party.id}-${currencyFilter}`,
      date: party.createdAt,
      reference: 'رصيد سابق',
      currency: currencyFilter,
      description: 'رصيد افتتاحي مسجل مسبقاً',
      debit: opening > 0 ? opening : 0,
      credit: opening < 0 ? Math.abs(opening) : 0,
    });
  }

  if (party.type === 'customer') {
    sales
      .filter((s) => s.customerId === party.id && (s.currency || 'YER') === currencyFilter)
      .forEach((s) => {
        rawEvents.push({
          id: `sale-${s.id}`,
          date: s.date,
          reference: s.invoiceNumber,
          currency: currencyFilter,
          description: `فاتورة مبيعات (${s.paymentMethod === 'cash' ? 'نقدي' : 'آجل'})`,
          debit: s.total,
          credit: s.paidAmount,
        });
      });

    returns
      .filter(
        (r) =>
          r.type === 'sales_return' &&
          r.partyId === party.id &&
          r.paymentMethod === 'credit' &&
          (r.currency || 'YER') === currencyFilter,
      )
      .forEach((r) => {
        rawEvents.push({
          id: `ret-${r.id}`,
          date: r.date,
          reference: r.returnNumber,
          currency: currencyFilter,
          description: `مردود مبيعات آجل${r.originalInvoiceNumber ? ` (${r.originalInvoiceNumber})` : ''}`,
          debit: 0,
          credit: r.total,
        });
      });

    vouchers
      .filter(
        (v) =>
          v.partyId === party.id && (v.targetAccountCurrency || v.currency || 'YER') === currencyFilter,
      )
      .forEach((v) => {
        const settled = v.settledAmountInTargetCurrency ?? v.amount;
        const discount = v.discountAmount || 0;
        const crossNote =
          v.targetAccountCurrency && v.targetAccountCurrency !== v.currency
            ? ` (دفع ${formatMoney(v.amount, v.currency)} @ ${v.exchangeRateUsed})`
            : '';
        const discNote = discount > 0 ? ` + خصم مسموح ${formatMoney(discount, currencyFilter)}` : '';
        rawEvents.push({
          id: `vch-${v.id}`,
          date: v.date,
          reference: v.voucherNumber,
          currency: currencyFilter,
          description: `${v.note || 'سند قبض نقدي'}${crossNote}${discNote}`,
          debit: 0,
          credit: settled + discount,
        });
      });
  } else {
    purchases
      .filter((p) => p.supplierId === party.id && (p.currency || 'YER') === currencyFilter)
      .forEach((p) => {
        rawEvents.push({
          id: `pur-${p.id}`,
          date: p.date,
          reference: p.invoiceNumber,
          currency: currencyFilter,
          description: `فاتورة مشتريات (${p.paymentMethod === 'cash' ? 'نقدي' : 'آجل'})`,
          debit: p.total,
          credit: p.paidAmount,
        });
      });

    returns
      .filter(
        (r) =>
          r.type === 'purchase_return' &&
          r.partyId === party.id &&
          r.paymentMethod === 'credit' &&
          (r.currency || 'YER') === currencyFilter,
      )
      .forEach((r) => {
        rawEvents.push({
          id: `ret-${r.id}`,
          date: r.date,
          reference: r.returnNumber,
          currency: currencyFilter,
          description: `مردود مشتريات آجل`,
          debit: 0,
          credit: r.total,
        });
      });

    vouchers
      .filter(
        (v) =>
          v.partyId === party.id && (v.targetAccountCurrency || v.currency || 'YER') === currencyFilter,
      )
      .forEach((v) => {
        const settled = v.settledAmountInTargetCurrency ?? v.amount;
        const discount = v.discountAmount || 0;
        const crossNote =
          v.targetAccountCurrency && v.targetAccountCurrency !== v.currency
            ? ` (دفع ${formatMoney(v.amount, v.currency)} @ ${v.exchangeRateUsed})`
            : '';
        const discNote = discount > 0 ? ` + خصم مكتسب ${formatMoney(discount, currencyFilter)}` : '';
        rawEvents.push({
          id: `vch-${v.id}`,
          date: v.date,
          reference: v.voucherNumber,
          currency: currencyFilter,
          description: `${v.note || 'سند صرف للمورد'}${crossNote}${discNote}`,
          debit: 0,
          credit: settled + discount,
        });
      });
  }

  rawEvents.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  let running = 0;
  return rawEvents.map((ev) => {
    running += ev.debit - ev.credit;
    return {
      ...ev,
      runningBalance: running,
    };
  });
}

export interface CashSummary {
  openingCash: number;
  cashFromSales: number;
  cashFromReceipts: number;
  cashFromPurchaseReturns: number;
  cashOutPurchases: number;
  cashOutPayments: number;
  cashOutSalesReturns: number;
  cashOutExpenses: number;
  netCashInDrawer: number;
}

export interface DualCurrencyCashReport {
  YER: CashSummary;
  USD: CashSummary;
  fxDifferenceTotal: number;
  allowedDiscountTotal: number;
  earnedDiscountTotal: number;
}

export function computeCashSummaryByCurrency(
  state: StoreState,
  branch: BranchFilter,
  dateKey?: string,
): DualCurrencyCashReport {
  const branches: BranchId[] = branch === 'all' ? ['ibb', 'qaida'] : [branch];
  const matchBranchAndDate = (b: BranchId, iso: string) => {
    if (!branches.includes(b)) return false;
    if (dateKey && getIsoDateKey(iso) !== dateKey) return false;
    return true;
  };

  const calcCurrency = (curr: CurrencyCode): CashSummary => {
    const openingCash = dateKey
      ? 0
      : branches.reduce((sum, b) => {
          const byCurr = state.settings.openingCashByBranchAndCurrency?.[b]?.[curr];
          if (byCurr !== undefined) return sum + byCurr;
          return curr === 'YER' ? sum + (state.settings.openingCashByBranch[b] || 0) : sum;
        }, 0);

    const cashFromSales = state.sales
      .filter((s) => (s.currency || 'YER') === curr && matchBranchAndDate(s.branchId, s.date))
      .reduce((sum, s) => sum + s.paidAmount, 0);

    const cashFromReceipts = state.vouchers
      .filter(
        (v) => v.type === 'receipt' && (v.currency || 'YER') === curr && matchBranchAndDate(v.branchId, v.date),
      )
      .reduce((sum, v) => sum + v.amount, 0);

    const cashFromPurchaseReturns = (state.returns || [])
      .filter(
        (r) =>
          r.type === 'purchase_return' &&
          r.paymentMethod === 'cash' &&
          (r.currency || 'YER') === curr &&
          matchBranchAndDate(r.branchId, r.date),
      )
      .reduce((sum, r) => sum + r.total, 0);

    const cashOutPurchases = state.purchases
      .filter((p) => (p.currency || 'YER') === curr && matchBranchAndDate(p.branchId, p.date))
      .reduce((sum, p) => sum + p.paidAmount, 0);

    const cashOutPayments = state.vouchers
      .filter(
        (v) => v.type === 'payment' && (v.currency || 'YER') === curr && matchBranchAndDate(v.branchId, v.date),
      )
      .reduce((sum, v) => sum + v.amount, 0);

    const cashOutSalesReturns = (state.returns || [])
      .filter(
        (r) =>
          r.type === 'sales_return' &&
          r.paymentMethod === 'cash' &&
          (r.currency || 'YER') === curr &&
          matchBranchAndDate(r.branchId, r.date),
      )
      .reduce((sum, r) => sum + r.total, 0);

    const cashOutExpenses = state.expenses
      .filter((e) => (e.currency || 'YER') === curr && matchBranchAndDate(e.branchId, e.date))
      .reduce((sum, e) => sum + e.amount, 0);

    const netCashInDrawer =
      openingCash +
      cashFromSales +
      cashFromReceipts +
      cashFromPurchaseReturns -
      cashOutPurchases -
      cashOutPayments -
      cashOutSalesReturns -
      cashOutExpenses;

    return {
      openingCash,
      cashFromSales,
      cashFromReceipts,
      cashFromPurchaseReturns,
      cashOutPurchases,
      cashOutPayments,
      cashOutSalesReturns,
      cashOutExpenses,
      netCashInDrawer,
    };
  };

  const fxDifferenceTotal = state.vouchers
    .filter((v) => matchBranchAndDate(v.branchId, v.date))
    .reduce((sum, v) => sum + (v.exchangeDifference || 0), 0);

  const allowedDiscountTotal =
    state.sales
      .filter((s) => (s.currency || 'YER') === 'YER' && matchBranchAndDate(s.branchId, s.date))
      .reduce((sum, s) => sum + (s.discount || 0), 0) +
    state.vouchers
      .filter((v) => v.type === 'receipt' && matchBranchAndDate(v.branchId, v.date))
      .reduce((sum, v) => sum + (v.discountAmount || 0), 0);

  const earnedDiscountTotal =
    state.purchases
      .filter((p) => (p.currency || 'YER') === 'YER' && matchBranchAndDate(p.branchId, p.date))
      .reduce((sum, p) => sum + (p.discount || 0), 0) +
    state.vouchers
      .filter((v) => v.type === 'payment' && matchBranchAndDate(v.branchId, v.date))
      .reduce((sum, v) => sum + (v.discountAmount || 0), 0);

  return {
    YER: calcCurrency('YER'),
    USD: calcCurrency('USD'),
    fxDifferenceTotal,
    allowedDiscountTotal,
    earnedDiscountTotal,
  };
}

export function computeCashSummary(state: StoreState, branch: BranchFilter, dateKey?: string): CashSummary {
  return computeCashSummaryByCurrency(state, branch, dateKey).YER;
}

export interface CashTransactionRow {
  id: string;
  date: string;
  branchId: BranchId;
  currency: CurrencyCode;
  kind: 'in' | 'out';
  category: string;
  reference: string;
  description: string;
  amount: number;
}

export function buildCashTransactions(state: StoreState, branch: BranchFilter, dateKey?: string): CashTransactionRow[] {
  const branches: BranchId[] = branch === 'all' ? ['ibb', 'qaida'] : [branch];
  const match = (b: BranchId, iso: string) => branches.includes(b) && (!dateKey || getIsoDateKey(iso) === dateKey);

  const rows: CashTransactionRow[] = [];

  state.sales
    .filter((s) => s.paidAmount > 0 && match(s.branchId, s.date))
    .forEach((s) => {
      rows.push({
        id: `cash-sale-${s.id}`,
        date: s.date,
        branchId: s.branchId,
        currency: s.currency || 'YER',
        kind: 'in',
        category: 'مبيعات',
        reference: s.invoiceNumber,
        description: `مقبوض فاتورة مبيعات (${s.customerName})`,
        amount: s.paidAmount,
      });
    });

  state.vouchers
    .filter((v) => match(v.branchId, v.date))
    .forEach((v) => {
      rows.push({
        id: `cash-vch-${v.id}`,
        date: v.date,
        branchId: v.branchId,
        currency: v.currency || 'YER',
        kind: v.type === 'receipt' ? 'in' : 'out',
        category: v.type === 'receipt' ? 'سند قبض' : 'سند صرف',
        reference: v.voucherNumber,
        description: `${v.partyName}${v.note ? ` - ${v.note}` : ''}`,
        amount: v.amount,
      });
    });

  state.purchases
    .filter((p) => p.paidAmount > 0 && match(p.branchId, p.date))
    .forEach((p) => {
      rows.push({
        id: `cash-pur-${p.id}`,
        date: p.date,
        branchId: p.branchId,
        currency: p.currency || 'YER',
        kind: 'out',
        category: 'مشتريات',
        reference: p.invoiceNumber,
        description: `سداد فاتورة مشتريات (${p.supplierName})`,
        amount: p.paidAmount,
      });
    });

  (state.returns || [])
    .filter((r) => r.paymentMethod === 'cash' && match(r.branchId, r.date))
    .forEach((r) => {
      rows.push({
        id: `cash-ret-${r.id}`,
        date: r.date,
        branchId: r.branchId,
        currency: r.currency || 'YER',
        kind: r.type === 'sales_return' ? 'out' : 'in',
        category: r.type === 'sales_return' ? 'مردود مبيعات نقدي' : 'مردود مشتريات نقدي',
        reference: r.returnNumber,
        description: `${r.partyName}${r.notes ? ` - ${r.notes}` : ''}`,
        amount: r.total,
      });
    });

  state.expenses
    .filter((e: Expense) => match(e.branchId, e.date))
    .forEach((e) => {
      rows.push({
        id: `cash-exp-${e.id}`,
        date: e.date,
        branchId: e.branchId,
        currency: e.currency || 'YER',
        kind: 'out',
        category: e.category,
        reference: 'مصروف',
        description: e.note || e.category,
        amount: e.amount,
      });
    });

  return rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export function calculateWeightedAverageCost(
  currentQty: number,
  currentCost: number,
  addedQty: number,
  addedUnitCost: number,
): number {
  const safeCurrentQty = Math.max(0, currentQty);
  const totalQty = safeCurrentQty + addedQty;
  if (totalQty <= 0) return addedUnitCost;
  return Math.round((safeCurrentQty * currentCost + addedQty * addedUnitCost) / totalQty);
}
