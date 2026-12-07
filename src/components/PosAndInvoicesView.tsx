import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  BranchId,
  CurrencyCode,
  PaymentMethod,
  PriceTier,
  Product,
  PurchaseItem,
  SaleInvoice,
} from '../types';
import { BRANCH_LABELS } from '../data/seedData';
import {
  formatDateTime,
  formatMoney,
  formatStockDualUnit,
  getProductBranchStock,
  resolveEditableBranch,
} from '../utils/accounting';
import { exportToCsv } from '../utils/exportShare';
import { InvoiceReceiptModal } from './InvoiceReceiptModal';

interface CartRow {
  product: Product;
  unitType: 'base' | 'major';
  quantity: number;
  customUnitPrice?: number;
}

export function QuickPosView() {
  const { state, activePermissions, createSaleInvoice, notify } = useStore();
  const defaultRate = state.settings.defaultExchangeRate || 535;

  const [saleBranch, setSaleBranch] = useState<BranchId>(() =>
    resolveEditableBranch(state.settings.activeBranch),
  );
  const [saleCurrency, setSaleCurrency] = useState<CurrencyCode>('YER');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [priceTier, setPriceTier] = useState<PriceTier>('wholesale');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [customerId, setCustomerId] = useState<string>('');
  const [discount, setDiscount] = useState<string>('0');
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [cart, setCart] = useState<CartRow[]>([]);
  const [completedInvoice, setCompletedInvoice] = useState<SaleInvoice | null>(null);

  React.useEffect(() => {
    if (state.settings.activeBranch !== 'all') {
      setSaleBranch(state.settings.activeBranch);
    }
  }, [state.settings.activeBranch]);

  const customers = useMemo(
    () => state.parties.filter((p) => p.type === 'customer'),
    [state.parties],
  );

  const categories = useMemo(
    () => Array.from(new Set(state.products.map((p) => p.category))),
    [state.products],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, search, state.products]);

  const getRowFactor = (row: CartRow): number => {
    if (row.unitType === 'major' && row.product.majorUnit && row.product.conversionFactor) {
      return row.product.conversionFactor;
    }
    return 1;
  };

  const getRowUnitLabel = (row: CartRow) => {
    if (row.unitType === 'major' && row.product.majorUnit) {
      return row.product.majorUnit;
    }
    return row.product.unit;
  };

  const getDefaultUnitPrice = (product: Product, unitType: 'base' | 'major', curr: CurrencyCode) => {
    const factor = unitType === 'major' && product.conversionFactor ? product.conversionFactor : 1;
    let yerPrice: number;
    if (unitType === 'major' && product.majorUnit) {
      yerPrice =
        priceTier === 'wholesale'
          ? product.majorWholesalePrice ?? product.wholesalePrice * factor
          : product.majorRetailPrice ?? product.retailPrice * factor;
    } else {
      yerPrice = priceTier === 'wholesale' ? product.wholesalePrice : product.retailPrice;
    }
    return curr === 'USD' ? Math.round((yerPrice / defaultRate) * 100) / 100 : yerPrice;
  };

  const getItemUnitPrice = (row: CartRow) => {
    if (row.customUnitPrice !== undefined) return row.customUnitPrice;
    return getDefaultUnitPrice(row.product, row.unitType, saleCurrency);
  };

  const getItemUnitCost = (row: CartRow) => {
    const factor = getRowFactor(row);
    const yerCost =
      row.unitType === 'major' && row.product.majorUnit
        ? row.product.majorCostPrice ?? row.product.costPrice * factor
        : row.product.costPrice;
    return saleCurrency === 'USD' ? Math.round((yerCost / defaultRate) * 100) / 100 : yerCost;
  };

  const getReservedBaseQtyForProduct = (productId: string, rows: CartRow[]) => {
    return rows
      .filter((r) => r.product.id === productId)
      .reduce((sum, r) => sum + r.quantity * getRowFactor(r), 0);
  };

  const addToCart = (product: Product) => {
    const availableBase = getProductBranchStock(product, saleBranch);
    const currentReservedBase = getReservedBaseQtyForProduct(product.id, cart);
    const existing = cart.find((c) => c.product.id === product.id && c.unitType === 'base');
    if (currentReservedBase + 1 > availableBase) {
      notify(
        `الكمية المتوفرة في ${BRANCH_LABELS[saleBranch]} هي ${formatStockDualUnit(availableBase, product)} فقط.`,
        'error',
      );
      return;
    }
    setCart((prev) => {
      if (existing) {
        return prev.map((c) =>
          c.product.id === product.id && c.unitType === 'base'
            ? { ...c, quantity: c.quantity + 1 }
            : c,
        );
      }
      return [...prev, { product, unitType: 'base', quantity: 1 }];
    });
  };

  const updateCartQty = (productId: string, unitType: 'base' | 'major', delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.product.id !== productId || c.unitType !== unitType) return c;
          const nextQty = c.quantity + delta;
          if (nextQty <= 0) return null;
          const availableBase = getProductBranchStock(c.product, saleBranch);
          const otherReserved = prev
            .filter((x) => x.product.id === productId && x.unitType !== unitType)
            .reduce((s, x) => s + x.quantity * getRowFactor(x), 0);
          const factor = getRowFactor(c);
          if (otherReserved + nextQty * factor > availableBase) {
            notify(
              `الحد الأقصى المتوفر في المخزن: ${formatStockDualUnit(availableBase, c.product)}`,
              'error',
            );
            return c;
          }
          return { ...c, quantity: nextQty };
        })
        .filter(Boolean) as CartRow[],
    );
  };

  const switchCartRowUnit = (productId: string, oldUnitType: 'base' | 'major', nextUnitType: 'base' | 'major') => {
    if (oldUnitType === nextUnitType) return;
    setCart((prev) => {
      const target = prev.find((c) => c.product.id === productId && c.unitType === oldUnitType);
      if (!target) return prev;
      const availableBase = getProductBranchStock(target.product, saleBranch);
      const nextFactor =
        nextUnitType === 'major' && target.product.conversionFactor ? target.product.conversionFactor : 1;
      const otherReserved = prev
        .filter((x) => x.product.id === productId && x.unitType !== oldUnitType)
        .reduce((s, x) => s + x.quantity * getRowFactor(x), 0);
      if (otherReserved + target.quantity * nextFactor > availableBase) {
        notify(
          `رصيد المخزن لا يكفي للتحويل إلى ${target.product.majorUnit || target.product.unit} (المتاح: ${formatStockDualUnit(availableBase, target.product)}).`,
          'error',
        );
        return prev;
      }
      return prev.map((c) =>
        c.product.id === productId && c.unitType === oldUnitType
          ? { ...c, unitType: nextUnitType, customUnitPrice: undefined }
          : c,
      );
    });
  };

  const updateCartCustomPrice = (productId: string, unitType: 'base' | 'major', value: number) => {
    if (!activePermissions.editPricesDuringSale) return;
    setCart((prev) =>
      prev.map((c) =>
        c.product.id === productId && c.unitType === unitType
          ? { ...c, customUnitPrice: Math.max(0, value) }
          : c,
      ),
    );
  };

  const subtotal = useMemo(
    () => cart.reduce((sum, row) => sum + getItemUnitPrice(row) * row.quantity, 0),
    [cart, priceTier, saleCurrency],
  );
  const discountVal = Math.max(0, Number(discount) || 0);
  const total = Math.max(0, Math.round((subtotal - discountVal) * 100) / 100);
  const totalCost = useMemo(
    () =>
      Math.round(
        cart.reduce((sum, row) => sum + getItemUnitCost(row) * row.quantity, 0) * 100,
      ) / 100,
    [cart, saleCurrency],
  );
  const netProfit = Math.round((total - totalCost) * 100) / 100;

  const effectivePaid =
    paymentMethod === 'cash'
      ? total
      : Math.min(total, Math.max(0, Number(paidAmountInput) || 0));
  const remaining = Math.max(0, Math.round((total - effectivePaid) * 100) / 100);

  const handleCheckout = () => {
    if (cart.length === 0) {
      notify('أضف صنفاً واحداً على الأقل لإصدار الفاتورة.', 'error');
      return;
    }

    const selectedCustomer = customers.find((c) => c.id === customerId) || null;
    if (paymentMethod === 'credit' && !selectedCustomer) {
      notify('يرجى اختيار العميل عند البيع الآجل.', 'error');
      return;
    }

    const items = cart.map((row) => {
      const factor = getRowFactor(row);
      const unitPrice = getItemUnitPrice(row);
      const unitCost = getItemUnitCost(row);
      const itemTotal = Math.round(unitPrice * row.quantity * 100) / 100;
      const itemCost = Math.round(unitCost * row.quantity * 100) / 100;
      return {
        productId: row.product.id,
        productName: row.product.name,
        unit: getRowUnitLabel(row),
        unitType: row.unitType,
        conversionFactor: factor,
        quantity: row.quantity,
        baseQuantity: row.quantity * factor,
        unitPrice,
        costPrice: unitCost,
        total: itemTotal,
        profit: Math.round((itemTotal - itemCost) * 100) / 100,
      };
    });

    const result = createSaleInvoice({
      branchId: saleBranch,
      date: new Date().toISOString(),
      customerId: selectedCustomer?.id || null,
      customerName: selectedCustomer?.name || 'عميل نقدي مباشر',
      priceTier,
      paymentMethod,
      currency: saleCurrency,
      items,
      subtotal,
      discount: discountVal,
      total,
      paidAmount: effectivePaid,
      remainingAmount: remaining,
      totalCost,
      netProfit,
    });

    if (!result.ok) {
      notify(result.error || 'تعذر حفظ الفاتورة.', 'error');
      return;
    }

    setCart([]);
    setDiscount('0');
    setPaidAmountInput('');
    if (result.invoice) {
      setCompletedInvoice(result.invoice);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Right Column (RTL): Fast Product Picker */}
      <div className="lg:col-span-7 space-y-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-extrabold text-lg text-slate-900 dark:text-slate-100">
              نقطة البيع السريعة
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {/* Currency Selector */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSaleCurrency('YER');
                    setCart((prev) => prev.map((r) => ({ ...r, customUnitPrice: undefined })));
                  }}
                  className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors whitespace-nowrap ${
                    saleCurrency === 'YER'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  YER ر.ي
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSaleCurrency('USD');
                    setCart((prev) => prev.map((r) => ({ ...r, customUnitPrice: undefined })));
                  }}
                  className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors whitespace-nowrap ${
                    saleCurrency === 'USD'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  USD $
                </button>
              </div>

              {/* Branch Switcher */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => setSaleBranch('ibb')}
                  className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                    saleBranch === 'ibb'
                      ? 'bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  إب - أبلان
                </button>
                <button
                  type="button"
                  onClick={() => setSaleBranch('qaida')}
                  className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                    saleBranch === 'qaida'
                      ? 'bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  القاعدة
                </button>
              </div>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث سريع بالاسم أو الباركود..."
              className="w-full min-h-[46px] pr-10 pl-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                categoryFilter === 'all'
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              كل الأصناف
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                  categoryFilter === cat
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Touch-Friendly Product Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filteredProducts.map((p) => {
            const qty = getProductBranchStock(p, saleBranch);
            const activePrice = getDefaultUnitPrice(p, 'base', saleCurrency);
            const inCartQty = getReservedBaseQtyForProduct(p.id, cart);

            return (
              <button
                key={p.id}
                type="button"
                disabled={qty <= 0}
                onClick={() => addToCart(p)}
                className={`text-right rounded-2xl border p-4 transition-all active:scale-[0.98] flex flex-col justify-between gap-2 min-h-[104px] ${
                  qty <= 0
                    ? 'opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                    : inCartQty > 0
                      ? 'bg-teal-50/70 dark:bg-teal-950/30 border-teal-600 dark:border-teal-500'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-teal-500'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold text-sm text-slate-900 dark:text-slate-100 leading-snug">
                    {p.name}
                  </span>
                  {inCartQty > 0 && (
                    <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded-md bg-teal-700 text-white shrink-0 tabular-nums">
                      {inCartQty} {p.unit}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between text-xs pt-1 gap-2">
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    متاح: {formatStockDualUnit(qty, p)}
                  </span>
                  <span className="font-extrabold text-sm text-teal-700 dark:text-teal-400 tabular-nums shrink-0">
                    {formatMoney(activePrice, saleCurrency)} / {p.unit}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Left Column (RTL): Active Invoice Cart */}
      <div className="lg:col-span-5">
        <div className="lg:sticky lg:top-20 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <h3 className="font-bold text-base">سلة الفاتورة ({cart.length})</h3>
            </div>
            {/* Price Tier Switch */}
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setPriceTier('wholesale')}
                className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap ${
                  priceTier === 'wholesale'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                جملة
              </button>
              <button
                type="button"
                onClick={() => setPriceTier('retail')}
                className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap ${
                  priceTier === 'retail'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                تجزئة
              </button>
            </div>
          </div>

          {/* Cart Items */}
          {cart.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              اضغط على أي صنف لإضافته إلى الفاتورة مباشرة.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pl-1">
              {cart.map((row) => {
                const unitPrice = getItemUnitPrice(row);
                const hasMajor = Boolean(
                  row.product.majorUnit && row.product.conversionFactor && row.product.conversionFactor > 1,
                );
                return (
                  <div
                    key={`${row.product.id}-${row.unitType}`}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                        {row.product.name}
                      </div>
                      <button
                        type="button"
                        onClick={() => updateCartQty(row.product.id, row.unitType, -row.quantity)}
                        className="text-red-500 hover:text-red-600 p-1"
                        aria-label="إزالة"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {hasMajor && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span className="text-slate-500">الوحدة:</span>
                        <button
                          type="button"
                          onClick={() => switchCartRowUnit(row.product.id, row.unitType, 'base')}
                          className={`px-2 py-0.5 rounded-md font-semibold border ${
                            row.unitType === 'base'
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {row.product.unit}
                        </button>
                        <button
                          type="button"
                          onClick={() => switchCartRowUnit(row.product.id, row.unitType, 'major')}
                          className={`px-2 py-0.5 rounded-md font-semibold border ${
                            row.unitType === 'major'
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {row.product.majorUnit} ({row.product.conversionFactor} {row.product.unit})
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateCartQty(row.product.id, row.unitType, -1)}
                          className="min-h-[38px] min-w-[38px] rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="min-w-[36px] text-center font-bold text-sm tabular-nums">
                          {row.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(row.product.id, row.unitType, 1)}
                          className="min-h-[38px] min-w-[38px] rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                        <span className="text-xs text-slate-500 mr-1">{getRowUnitLabel(row)}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        {activePermissions.editPricesDuringSale ? (
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={unitPrice}
                            onChange={(e) =>
                              updateCartCustomPrice(row.product.id, row.unitType, Number(e.target.value))
                            }
                            className="w-24 min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-center tabular-nums"
                          />
                        ) : (
                          <span className="text-xs text-slate-500 tabular-nums">
                            × {unitPrice.toLocaleString('en-US')}
                          </span>
                        )}
                        <span className="font-extrabold text-sm text-slate-900 dark:text-slate-100 tabular-nums min-w-[70px] text-left">
                          {(Math.round(unitPrice * row.quantity * 100) / 100).toLocaleString('en-US')}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Customer & Payment Options */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('cash')}
                className={`min-h-[44px] rounded-xl font-bold text-sm border transition-colors ${
                  paymentMethod === 'cash'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                بيع نقدي
              </button>
              <button
                type="button"
                disabled={!activePermissions.allowCreditSales}
                onClick={() => setPaymentMethod('credit')}
                className={`min-h-[44px] rounded-xl font-bold text-sm border transition-colors ${
                  !activePermissions.allowCreditSales
                    ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                    : paymentMethod === 'credit'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                بيع آجل
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                العميل {paymentMethod === 'credit' ? '*' : '(اختياري للنقدي)'}
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              >
                <option value="">عميل نقدي مباشر</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({BRANCH_LABELS[c.branchId]})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  الخصم المسموح به ({saleCurrency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              {paymentMethod === 'credit' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    الدفعة المقدمة ({saleCurrency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    max={total}
                    value={paidAmountInput}
                    onChange={(e) => setPaidAmountInput(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Totals & Submit */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">الإجمالي الصافي ({saleCurrency})</span>
              <span className="text-xl font-extrabold text-teal-700 dark:text-teal-400 tabular-nums">
                {formatMoney(total, saleCurrency)}
              </span>
            </div>
            {paymentMethod === 'credit' && (
              <div className="flex items-center justify-between text-xs text-amber-700 dark:text-amber-400">
                <span>المبلغ المرحّل على حساب العميل</span>
                <span className="font-bold tabular-nums">{formatMoney(remaining, saleCurrency)}</span>
              </div>
            )}
            {activePermissions.showCostAndProfit && cart.length > 0 && (
              <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400 pt-1 border-t border-slate-200 dark:border-slate-800">
                <span>صافي ربح الفاتورة المتوقع</span>
                <span className="font-bold tabular-nums">{formatMoney(netProfit, saleCurrency)}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCheckout}
            className="w-full min-h-[52px] rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.99] text-white font-extrabold text-base flex items-center justify-center gap-2 shadow-sm transition-all"
          >
            <CheckCircle2 className="w-5 h-5" />
            <span>اعتماد وحفظ الفاتورة</span>
          </button>
        </div>
      </div>

      {completedInvoice && (
        <InvoiceReceiptModal invoice={completedInvoice} onClose={() => setCompletedInvoice(null)} />
      )}
    </div>
  );
}

interface InvoicesAndPurchasesViewProps {
  initialTab?: 'sales' | 'purchases';
  intentKey?: number;
  onNewInvoice?: (mode: 'sale' | 'purchase') => void;
}

export function InvoicesAndPurchasesView({
  initialTab = 'sales',
  intentKey = 0,
  onNewInvoice,
}: InvoicesAndPurchasesViewProps = {}) {
  const {
    state,
    activePermissions,
    deleteSaleInvoice,
    createPurchaseInvoice,
    deletePurchaseInvoice,
    notify,
  } = useStore();
  const branch = state.settings.activeBranch;
  const defaultRate = state.settings.defaultExchangeRate || 535;

  const [tab, setTab] = useState<'sales' | 'purchases'>(initialTab);
  const [selectedInvoice, setSelectedInvoice] = useState<SaleInvoice | null>(null);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab, intentKey]);

  // Purchase form state
  const [purBranch, setPurBranch] = useState<BranchId>(() => resolveEditableBranch(branch));
  const [purCurrency, setPurCurrency] = useState<CurrencyCode>('YER');
  const [supplierId, setSupplierId] = useState('');
  const [purPaymentMethod, setPurPaymentMethod] = useState<PaymentMethod>('cash');
  const [purDiscount, setPurDiscount] = useState('0');
  const [purPaidAmount, setPurPaidAmount] = useState('');
  const [purItems, setPurItems] = useState<PurchaseItem[]>([]);
  const [selProductId, setSelProductId] = useState('');
  const [selUnitType, setSelUnitType] = useState<'base' | 'major'>('base');
  const [selQty, setSelQty] = useState('10');
  const [selCost, setSelCost] = useState('');

  const salesList = useMemo(
    () => state.sales.filter((s) => branch === 'all' || s.branchId === branch),
    [branch, state.sales],
  );
  const purchasesList = useMemo(
    () => state.purchases.filter((p) => branch === 'all' || p.branchId === branch),
    [branch, state.purchases],
  );
  const suppliers = useMemo(
    () => state.parties.filter((p) => p.type === 'supplier'),
    [state.parties],
  );

  const selectedPurProduct = state.products.find((p) => p.id === selProductId);

  const computeSuggestedPurCost = (prod: Product, uType: 'base' | 'major', curr: CurrencyCode) => {
    const factor = uType === 'major' && prod.conversionFactor ? prod.conversionFactor : 1;
    const yerCost =
      uType === 'major' && prod.majorUnit
        ? prod.majorCostPrice ?? prod.costPrice * factor
        : prod.costPrice;
    return curr === 'USD' ? Math.round((yerCost / defaultRate) * 100) / 100 : yerCost;
  };

  const handleAddPurLine = () => {
    const prod = state.products.find((p) => p.id === selProductId);
    if (!prod) {
      notify('اختر صنفاً لإضافته.', 'error');
      return;
    }
    const useMajor = selUnitType === 'major' && Boolean(prod.majorUnit && prod.conversionFactor);
    const factor = useMajor && prod.conversionFactor ? prod.conversionFactor : 1;
    const qty = Math.max(1, Number(selQty) || 0);
    const unitCost = Math.max(0, Number(selCost) || 0);
    setPurItems((prev) => [
      ...prev,
      {
        productId: prod.id,
        productName: prod.name,
        unit: useMajor && prod.majorUnit ? prod.majorUnit : prod.unit,
        unitType: useMajor ? 'major' : 'base',
        conversionFactor: factor,
        quantity: qty,
        baseQuantity: qty * factor,
        unitCost,
        total: Math.round(qty * unitCost * 100) / 100,
      },
    ]);
    setSelProductId('');
    setSelUnitType('base');
    setSelCost('');
  };

  const purSubtotal = purItems.reduce((sum, it) => sum + it.total, 0);
  const purDiscountVal = Math.max(0, Number(purDiscount) || 0);
  const purTotal = Math.max(0, Math.round((purSubtotal - purDiscountVal) * 100) / 100);

  const handleSavePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    if (purItems.length === 0) {
      notify('أضف صنفاً واحداً على الأقل في فاتورة المشتريات.', 'error');
      return;
    }
    const sup = suppliers.find((s) => s.id === supplierId) || null;
    const paid =
      purPaymentMethod === 'cash'
        ? purTotal
        : Math.min(purTotal, Math.max(0, Number(purPaidAmount) || 0));

    const res = createPurchaseInvoice({
      branchId: purBranch,
      date: new Date().toISOString(),
      supplierId: sup?.id || null,
      supplierName: sup?.name || 'مورد نقدي مباشر',
      paymentMethod: purPaymentMethod,
      currency: purCurrency,
      items: purItems,
      subtotal: purSubtotal,
      discount: purDiscountVal,
      total: purTotal,
      paidAmount: paid,
      remainingAmount: Math.max(0, Math.round((purTotal - paid) * 100) / 100),
    });

    if (!res.ok) {
      notify(res.error || 'تعذر حفظ فاتورة المشتريات.', 'error');
      return;
    }

    setPurItems([]);
    setPurPaidAmount('');
    setPurDiscount('0');
    setPurchaseModalOpen(false);
  };

  const handleExportSalesCsv = () => {
    const headers = [
      'رقم الفاتورة',
      'التاريخ',
      'الفرع',
      'العميل',
      'العملة',
      'التسعير',
      'الدفع',
      'الإجمالي',
      'المدفوع',
      'المتبقي',
      ...(activePermissions.showCostAndProfit ? ['التكلفة', 'صافي الربح'] : []),
    ];
    const rows = salesList.map((s) => [
      s.invoiceNumber,
      formatDateTime(s.date),
      BRANCH_LABELS[s.branchId],
      s.customerName,
      s.currency || 'YER',
      s.priceTier === 'wholesale' ? 'جملة' : 'تجزئة',
      s.paymentMethod === 'cash' ? 'نقدي' : 'آجل',
      s.total,
      s.paidAmount,
      s.remainingAmount,
      ...(activePermissions.showCostAndProfit ? [s.totalCost, s.netProfit] : []),
    ]);
    exportToCsv(`sales-invoices-${branch}.csv`, headers, rows);
    notify('تم تصدير سجل فواتير المبيعات بصيغة Excel/CSV.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setTab('sales')}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-bold transition-colors whitespace-nowrap ${
              tab === 'sales'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            فواتير المبيعات ({salesList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('purchases')}
            className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-bold transition-colors whitespace-nowrap ${
              tab === 'purchases'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            فواتير المشتريات ({purchasesList.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {tab === 'sales' ? (
            <>
              <button
                type="button"
                onClick={handleExportSalesCsv}
                className="min-h-[44px] flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-semibold whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>تصدير Excel</span>
              </button>
              {onNewInvoice && (
                <button
                  type="button"
                  onClick={() => onNewInvoice('sale')}
                  className="min-h-[44px] flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 text-sm font-bold whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>فاتورة بيع جديدة</span>
                </button>
              )}
            </>
          ) : (
            activePermissions.manageInventoryAndPurchases && (
              <button
                type="button"
                onClick={() => {
                  if (onNewInvoice) {
                    onNewInvoice('purchase');
                    return;
                  }
                  setPurBranch(resolveEditableBranch(branch));
                  setPurchaseModalOpen(true);
                }}
                className="min-h-[44px] flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 text-sm font-bold whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>فاتورة مشتريات جديدة</span>
              </button>
            )
          )}
        </div>
      </div>

      {tab === 'sales' ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          {salesList.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">لا توجد فواتير مبيعات مسجلة.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {salesList.map((inv) => {
                const invCurr = inv.currency || 'YER';
                return (
                  <div
                    key={inv.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm text-teal-700 dark:text-teal-400">
                          {inv.invoiceNumber}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                          {inv.customerName}
                        </span>
                        <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {invCurr}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                        <span>{BRANCH_LABELS[inv.branchId]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{inv.priceTier === 'wholesale' ? 'جملة' : 'تجزئة'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{inv.paymentMethod === 'cash' ? 'نقدي' : 'آجل'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateTime(inv.date)}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4">
                      <div className="text-right sm:text-left">
                        <div className="font-extrabold text-base text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatMoney(inv.total, invCurr)}
                        </div>
                        {activePermissions.showCostAndProfit && (
                          <div className="text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
                            ربح: {formatMoney(inv.netProfit, invCurr)}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(inv)}
                          className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Eye className="w-4 h-4" />
                          <span>معاينة ومشاركة</span>
                        </button>
                        {activePermissions.deleteInvoices && (
                          <button
                            type="button"
                            onClick={() => deleteSaleInvoice(inv.id)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            title="حذف وإرجاع للمخزون"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          {purchasesList.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">لا توجد فواتير مشتريات مسجلة.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {purchasesList.map((pur) => {
                const purCurr = pur.currency || 'YER';
                return (
                  <div
                    key={pur.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm text-teal-700 dark:text-teal-400">
                          {pur.invoiceNumber}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-bold text-sm">{pur.supplierName}</span>
                        <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {purCurr}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                        <span>{BRANCH_LABELS[pur.branchId]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{pur.items.length} أصناف</span>
                        {pur.discount && pur.discount > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 dark:text-emerald-400">
                              خصم مكتسب: {formatMoney(pur.discount, purCurr)}
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <span>{formatDateTime(pur.date)}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-4">
                      <div>
                        <div className="font-extrabold text-base tabular-nums">
                          {formatMoney(pur.total, purCurr)}
                        </div>
                        {pur.remainingAmount > 0 && (
                          <div className="text-xs text-amber-700 dark:text-amber-400 tabular-nums">
                            متبقي للمورد: {formatMoney(pur.remainingAmount, purCurr)}
                          </div>
                        )}
                      </div>
                      {activePermissions.deleteInvoices && (
                        <button
                          type="button"
                          onClick={() => deletePurchaseInvoice(pur.id)}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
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
        </div>
      )}

      {selectedInvoice && (
        <InvoiceReceiptModal invoice={selectedInvoice} onClose={() => setSelectedInvoice(null)} />
      )}

      {/* New Purchase Invoice Modal */}
      {purchaseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
            <h3 className="font-extrabold text-lg pb-3 border-b border-slate-100 dark:border-slate-800">
              تسجيل فاتورة مشتريات (تغذية المخزون وتحديث متوسط التكلفة)
            </h3>

            <form onSubmit={handleSavePurchase} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">الفرع المستلم</label>
                  <select
                    value={purBranch}
                    onChange={(e) => setPurBranch(e.target.value as BranchId)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    <option value="ibb">فرع إب - أبلان</option>
                    <option value="qaida">فرع القاعدة</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">المورد</label>
                  <select
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    <option value="">مورد نقدي مباشر</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">العملة</label>
                  <select
                    value={purCurrency}
                    onChange={(e) => setPurCurrency(e.target.value as CurrencyCode)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-bold"
                  >
                    <option value="YER">ريال يمني (YER)</option>
                    <option value="USD">دولار أمريكي (USD)</option>
                  </select>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-3">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-300">إضافة أصناف للفاتورة</div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <select
                    value={selProductId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelProductId(id);
                      setSelUnitType('base');
                      const found = state.products.find((p) => p.id === id);
                      if (found) setSelCost(String(computeSuggestedPurCost(found, 'base', purCurrency)));
                    }}
                    className="sm:col-span-2 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  >
                    <option value="">اختر الصنف...</option>
                    {state.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={selUnitType}
                    disabled={!selectedPurProduct?.majorUnit}
                    onChange={(e) => {
                      const nextU = e.target.value as 'base' | 'major';
                      setSelUnitType(nextU);
                      if (selectedPurProduct) {
                        setSelCost(String(computeSuggestedPurCost(selectedPurProduct, nextU, purCurrency)));
                      }
                    }}
                    className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:opacity-60"
                  >
                    <option value="base">{selectedPurProduct?.unit || 'الوحدة الأساسية'}</option>
                    {selectedPurProduct?.majorUnit && (
                      <option value="major">
                        {selectedPurProduct.majorUnit} ({selectedPurProduct.conversionFactor} {selectedPurProduct.unit})
                      </option>
                    )}
                  </select>

                  <input
                    type="number"
                    min="1"
                    value={selQty}
                    onChange={(e) => setSelQty(e.target.value)}
                    placeholder="الكمية"
                    className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm tabular-nums"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={selCost}
                      onChange={(e) => setSelCost(e.target.value)}
                      placeholder="التكلفة"
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={handleAddPurLine}
                      className="min-h-[42px] px-3 rounded-xl bg-teal-700 text-white text-xs font-bold shrink-0"
                    >
                      إضافة
                    </button>
                  </div>
                </div>

                {purItems.length > 0 && (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {purItems.map((it, idx) => (
                      <div key={`${it.productId}-${idx}`} className="py-2 flex items-center justify-between">
                        <span className="font-semibold">
                          {it.productName} ({it.quantity} {it.unit} × {it.unitCost.toLocaleString('en-US')})
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-bold tabular-nums">{formatMoney(it.total, purCurrency)}</span>
                          <button
                            type="button"
                            onClick={() => setPurItems((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">الدفع</label>
                  <select
                    value={purPaymentMethod}
                    onChange={(e) => setPurPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    <option value="cash">نقدي من الصندوق</option>
                    <option value="credit">آجل (على حساب المورد)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    الخصم المكتسب ({purCurrency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={purDiscount}
                    onChange={(e) => setPurDiscount(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                  />
                </div>
                {purPaymentMethod === 'credit' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      المدفوع مقدماً ({purCurrency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      max={purTotal}
                      value={purPaidAmount}
                      onChange={(e) => setPurPaidAmount(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="font-extrabold text-base text-teal-700 dark:text-teal-400 tabular-nums">
                  صافي المشتريات: {formatMoney(purTotal, purCurrency)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPurchaseModalOpen(false)}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold"
                  >
                    حفظ الفاتورة
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
