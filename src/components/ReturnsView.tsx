import React, { useMemo, useState } from 'react';
import { Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  BranchId,
  CurrencyCode,
  PaymentMethod,
  ReturnLineItem,
  ReturnType,
} from '../types';
import { BRANCH_LABELS } from '../data/seedData';
import { formatDateTime, formatMoney, resolveEditableBranch } from '../utils/accounting';

export function ReturnsView() {
  const {
    state,
    activePermissions,
    createReturnInvoice,
    deleteReturnInvoice,
    notify,
  } = useStore();
  const branch = state.settings.activeBranch;
  const defaultRate = state.settings.defaultExchangeRate || 535;

  const [activeTab, setActiveTab] = useState<ReturnType>('sales_return');
  const [modalOpen, setModalOpen] = useState(false);

  const [retBranch, setRetBranch] = useState<BranchId>(() => resolveEditableBranch(branch));
  const [retCurrency, setRetCurrency] = useState<CurrencyCode>('YER');
  const [retPaymentMethod, setRetPaymentMethod] = useState<PaymentMethod>('cash');
  const [partyId, setPartyId] = useState('');
  const [originalInvoiceId, setOriginalInvoiceId] = useState('');
  const [discount, setDiscount] = useState('0');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<ReturnLineItem[]>([]);

  // Line picker state
  const [selProductId, setSelProductId] = useState('');
  const [selUnitType, setSelUnitType] = useState<'base' | 'major'>('base');
  const [selQty, setSelQty] = useState('1');
  const [selPrice, setSelPrice] = useState('');

  const filteredReturns = useMemo(
    () =>
      (state.returns || []).filter(
        (r) => r.type === activeTab && (branch === 'all' || r.branchId === branch),
      ),
    [activeTab, branch, state.returns],
  );

  const relevantParties = useMemo(
    () =>
      state.parties.filter((p) =>
        activeTab === 'sales_return' ? p.type === 'customer' : p.type === 'supplier',
      ),
    [activeTab, state.parties],
  );

  const openNewReturn = () => {
    setRetBranch(resolveEditableBranch(branch));
    setRetCurrency('YER');
    setRetPaymentMethod('cash');
    setPartyId('');
    setOriginalInvoiceId('');
    setDiscount('0');
    setNotes('');
    setItems([]);
    setSelProductId('');
    setSelUnitType('base');
    setSelQty('1');
    setSelPrice('');
    setModalOpen(true);
  };

  const handleLinkInvoice = (invId: string) => {
    setOriginalInvoiceId(invId);
    if (!invId) return;

    if (activeTab === 'sales_return') {
      const found = state.sales.find((s) => s.id === invId);
      if (!found) return;
      setRetBranch(found.branchId);
      setRetCurrency(found.currency || 'YER');
      setRetPaymentMethod(found.paymentMethod);
      setPartyId(found.customerId || '');
      setItems(
        found.items.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          unit: it.unit,
          unitType: it.unitType || 'base',
          conversionFactor: it.conversionFactor || 1,
          quantity: it.quantity,
          baseQuantity: it.baseQuantity ?? it.quantity * (it.conversionFactor || 1),
          unitPrice: it.unitPrice,
          costPrice: it.costPrice,
          total: it.total,
        })),
      );
    } else {
      const found = state.purchases.find((p) => p.id === invId);
      if (!found) return;
      setRetBranch(found.branchId);
      setRetCurrency(found.currency || 'YER');
      setRetPaymentMethod(found.paymentMethod);
      setPartyId(found.supplierId || '');
      setItems(
        found.items.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          unit: it.unit,
          unitType: it.unitType || 'base',
          conversionFactor: it.conversionFactor || 1,
          quantity: it.quantity,
          baseQuantity: it.baseQuantity ?? it.quantity * (it.conversionFactor || 1),
          unitPrice: it.unitCost,
          costPrice: it.unitCost,
          total: it.total,
        })),
      );
    }
  };

  const selProduct = state.products.find((p) => p.id === selProductId);

  const suggestPrice = (prodId: string, uType: 'base' | 'major', curr: CurrencyCode) => {
    const prod = state.products.find((p) => p.id === prodId);
    if (!prod) return 0;
    const factor = uType === 'major' && prod.conversionFactor ? prod.conversionFactor : 1;
    const baseYer =
      activeTab === 'sales_return'
        ? uType === 'major' && prod.majorUnit
          ? prod.majorWholesalePrice ?? prod.wholesalePrice * factor
          : prod.wholesalePrice
        : uType === 'major' && prod.majorUnit
          ? prod.majorCostPrice ?? prod.costPrice * factor
          : prod.costPrice;
    return curr === 'USD' ? Math.round((baseYer / defaultRate) * 100) / 100 : baseYer;
  };

  const handleAddLine = () => {
    if (!selProduct) {
      notify('اختر الصنف أولاً.', 'error');
      return;
    }
    const useMajor = selUnitType === 'major' && Boolean(selProduct.majorUnit && selProduct.conversionFactor);
    const factor = useMajor && selProduct.conversionFactor ? selProduct.conversionFactor : 1;
    const qty = Math.max(1, Number(selQty) || 0);
    const price = Math.max(0, Number(selPrice) || 0);
    const baseCostYer = useMajor
      ? selProduct.majorCostPrice ?? selProduct.costPrice * factor
      : selProduct.costPrice;
    const costInCurr =
      retCurrency === 'USD' ? Math.round((baseCostYer / defaultRate) * 100) / 100 : baseCostYer;

    setItems((prev) => [
      ...prev,
      {
        productId: selProduct.id,
        productName: selProduct.name,
        unit: useMajor && selProduct.majorUnit ? selProduct.majorUnit : selProduct.unit,
        unitType: useMajor ? 'major' : 'base',
        conversionFactor: factor,
        quantity: qty,
        baseQuantity: qty * factor,
        unitPrice: price,
        costPrice: activeTab === 'sales_return' ? costInCurr : price,
        total: Math.round(qty * price * 100) / 100,
      },
    ]);
    setSelProductId('');
    setSelUnitType('base');
    setSelPrice('');
  };

  const subtotal = items.reduce((s, it) => s + it.total, 0);
  const discountVal = Math.max(0, Number(discount) || 0);
  const total = Math.max(0, Math.round((subtotal - discountVal) * 100) / 100);
  const totalCost = Math.round(items.reduce((s, it) => s + it.costPrice * it.quantity, 0) * 100) / 100;
  const profitImpact =
    activeTab === 'sales_return' ? -Math.round((total - totalCost) * 100) / 100 : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      notify('أضف صنفاً واحداً على الأقل في سند المردود.', 'error');
      return;
    }
    const party = relevantParties.find((p) => p.id === partyId) || null;
    if (retPaymentMethod === 'credit' && !party) {
      notify('يرجى تحديد العميل أو المورد للمردود الآجل.', 'error');
      return;
    }

    const origNumber =
      activeTab === 'sales_return'
        ? state.sales.find((s) => s.id === originalInvoiceId)?.invoiceNumber
        : state.purchases.find((p) => p.id === originalInvoiceId)?.invoiceNumber;

    const res = createReturnInvoice({
      type: activeTab,
      branchId: retBranch,
      date: new Date().toISOString(),
      originalInvoiceId: originalInvoiceId || undefined,
      originalInvoiceNumber: origNumber,
      partyId: party?.id || null,
      partyName:
        party?.name || (activeTab === 'sales_return' ? 'عميل نقدي مباشر' : 'مورد نقدي مباشر'),
      paymentMethod: retPaymentMethod,
      currency: retCurrency,
      items,
      subtotal,
      discount: discountVal,
      total,
      totalCost,
      profitImpact,
      notes: notes.trim(),
    });

    if (!res.ok) {
      notify(res.error || 'تعذر تسجيل المردود.', 'error');
      return;
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('sales_return')}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-bold transition-colors whitespace-nowrap ${
                activeTab === 'sales_return'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              مردودات المبيعات
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('purchase_return')}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-bold transition-colors whitespace-nowrap ${
                activeTab === 'purchase_return'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              مردودات المشتريات
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {activeTab === 'sales_return'
              ? 'إرجاع البضاعة للمخزون وخصم قيمتها من حساب العميل أو الصندوق وعكس أثر الربح.'
              : 'إرجاع المشتريات للمورد وخصمها من المخزون ومن مستحقات المورد أو استلامها نقداً.'}
          </p>
        </div>

        <button
          type="button"
          onClick={openNewReturn}
          className="min-h-[44px] flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 text-sm font-bold whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{activeTab === 'sales_return' ? 'تسجيل مردود مبيعات' : 'تسجيل مردود مشتريات'}</span>
        </button>
      </div>

      {/* List */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        {filteredReturns.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
            <RotateCcw className="w-8 h-8 text-slate-300 dark:text-slate-600" />
            <span>لا توجد سندات {activeTab === 'sales_return' ? 'مردودات مبيعات' : 'مردودات مشتريات'} مسجلة.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredReturns.map((ret) => (
              <div
                key={ret.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-teal-700 dark:text-teal-400">
                      {ret.returnNumber}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="font-bold text-sm">{ret.partyName}</span>
                    <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                      {ret.currency}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                    <span>{BRANCH_LABELS[ret.branchId]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ret.paymentMethod === 'cash' ? 'نقدي (صندوق)' : 'آجل (حساب)'}</span>
                    {ret.originalInvoiceNumber && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>مرجع الفاتورة: {ret.originalInvoiceNumber}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatDateTime(ret.date)}</span>
                  </div>
                  {ret.notes && <div className="text-xs text-slate-500 mt-0.5">{ret.notes}</div>}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4">
                  <div className="text-right sm:text-left">
                    <div className="font-extrabold text-base tabular-nums text-amber-700 dark:text-amber-400">
                      {formatMoney(ret.total, ret.currency)}
                    </div>
                    {activePermissions.showCostAndProfit && ret.type === 'sales_return' && (
                      <div className="text-xs text-red-600 dark:text-red-400 tabular-nums">
                        أثر الربح: {formatMoney(ret.profitImpact, ret.currency)}
                      </div>
                    )}
                  </div>
                  {activePermissions.deleteInvoices && (
                    <button
                      type="button"
                      onClick={() => deleteReturnInvoice(ret.id)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Return Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-extrabold text-lg">
                {activeTab === 'sales_return' ? 'تسجيل مردود مبيعات' : 'تسجيل مردود مشتريات'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  اختيار فاتورة سابقة للاسترجاع منها (اختياري)
                </label>
                <select
                  value={originalInvoiceId}
                  onChange={(e) => handleLinkInvoice(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                >
                  <option value="">إدخال أصناف المرتجع مباشرة...</option>
                  {(activeTab === 'sales_return' ? state.sales : state.purchases).map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNumber} — {'customerName' in inv ? inv.customerName : inv.supplierName} (
                      {formatMoney(inv.total, inv.currency || 'YER')})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">الفرع</label>
                  <select
                    value={retBranch}
                    onChange={(e) => setRetBranch(e.target.value as BranchId)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    <option value="ibb">فرع إب - أبلان</option>
                    <option value="qaida">فرع القاعدة</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">العملة</label>
                  <select
                    value={retCurrency}
                    onChange={(e) => setRetCurrency(e.target.value as CurrencyCode)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-bold"
                  >
                    <option value="YER">ريال يمني (YER)</option>
                    <option value="USD">دولار أمريكي (USD)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">طريقة التسوية</label>
                  <select
                    value={retPaymentMethod}
                    onChange={(e) => setRetPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    <option value="cash">نقدي (من/إلى الصندوق)</option>
                    <option value="credit">آجل (خصم من الرصيد)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  {activeTab === 'sales_return' ? 'العميل' : 'المورد'} {retPaymentMethod === 'credit' ? '*' : '(اختياري)'}
                </label>
                <select
                  value={partyId}
                  onChange={(e) => setPartyId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                >
                  <option value="">{activeTab === 'sales_return' ? 'عميل نقدي مباشر' : 'مورد نقدي مباشر'}</option>
                  {relevantParties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({BRANCH_LABELS[p.branchId]})
                    </option>
                  ))}
                </select>
              </div>

              {/* Add item */}
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-3">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-300">أصناف المرتجع</div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <select
                    value={selProductId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelProductId(id);
                      setSelUnitType('base');
                      setSelPrice(String(suggestPrice(id, 'base', retCurrency)));
                    }}
                    className="sm:col-span-2 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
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
                    disabled={!selProduct?.majorUnit}
                    onChange={(e) => {
                      const nextU = e.target.value as 'base' | 'major';
                      setSelUnitType(nextU);
                      setSelPrice(String(suggestPrice(selProductId, nextU, retCurrency)));
                    }}
                    className="min-h-[40px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:opacity-60"
                  >
                    <option value="base">{selProduct?.unit || 'صغرى'}</option>
                    {selProduct?.majorUnit && (
                      <option value="major">{selProduct.majorUnit}</option>
                    )}
                  </select>

                  <input
                    type="number"
                    min="1"
                    value={selQty}
                    onChange={(e) => setSelQty(e.target.value)}
                    placeholder="الكمية"
                    className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                  />

                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={selPrice}
                      onChange={(e) => setSelPrice(e.target.value)}
                      placeholder="السعر"
                      className="w-full min-h-[40px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={handleAddLine}
                      className="min-h-[40px] px-3 rounded-xl bg-teal-700 text-white text-xs font-bold shrink-0"
                    >
                      إضافة
                    </button>
                  </div>
                </div>

                {items.length > 0 && (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {items.map((it, idx) => (
                      <div key={`${it.productId}-${idx}`} className="py-2 flex items-center justify-between gap-2">
                        <span className="font-semibold">
                          {it.productName} ({it.quantity} {it.unit} × {it.unitPrice.toLocaleString('en-US')})
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-bold tabular-nums">{formatMoney(it.total, retCurrency)}</span>
                          <button
                            type="button"
                            onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    الخصم المسترد ({retCurrency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">ملاحظات</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="سبب المرتجع..."
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="font-extrabold text-base text-teal-700 dark:text-teal-400 tabular-nums">
                  صافي المرتجع: {formatMoney(total, retCurrency)}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold"
                  >
                    اعتماد المرتجع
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
