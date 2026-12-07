import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Plus, Trash2, Truck, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BranchId, TransferLineItem, TransferStatus } from '../types';
import { BRANCH_LABELS } from '../data/seedData';
import { formatDateTime, formatStockDualUnit, getProductBranchStock } from '../utils/accounting';

export function BranchTransfersView() {
  const {
    state,
    activePermissions,
    createBranchTransfer,
    markTransferReceived,
    deleteBranchTransfer,
    notify,
  } = useStore();
  const branch = state.settings.activeBranch;

  const [modalOpen, setModalOpen] = useState(false);
  const [fromBranch, setFromBranch] = useState<BranchId>('ibb');
  const [toBranch, setToBranch] = useState<BranchId>('qaida');
  const [driverName, setDriverName] = useState('');
  const [status, setStatus] = useState<TransferStatus>('received');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<TransferLineItem[]>([]);

  const [selProductId, setSelProductId] = useState('');
  const [selUnitType, setSelUnitType] = useState<'base' | 'major'>('base');
  const [selQty, setSelQty] = useState('1');

  const transfersList = useMemo(
    () =>
      (state.transfers || []).filter(
        (t) => branch === 'all' || t.fromBranch === branch || t.toBranch === branch,
      ),
    [branch, state.transfers],
  );

  const openModal = () => {
    if (!activePermissions.manageInventoryAndPurchases) {
      notify('صلاحيتك الحالية لا تسمح بإجراء التحويلات المخزنية.', 'error');
      return;
    }
    const defaultFrom: BranchId = branch === 'qaida' ? 'qaida' : 'ibb';
    setFromBranch(defaultFrom);
    setToBranch(defaultFrom === 'ibb' ? 'qaida' : 'ibb');
    setDriverName('');
    setStatus('received');
    setNotes('');
    setItems([]);
    setSelProductId('');
    setSelUnitType('base');
    setSelQty('1');
    setModalOpen(true);
  };

  const selProduct = state.products.find((p) => p.id === selProductId);

  const handleAddLine = () => {
    if (!selProduct) {
      notify('اختر الصنف أولاً.', 'error');
      return;
    }
    const useMajor =
      selUnitType === 'major' && Boolean(selProduct.majorUnit && selProduct.conversionFactor);
    const factor = useMajor && selProduct.conversionFactor ? selProduct.conversionFactor : 1;
    const qty = Math.max(1, Number(selQty) || 0);
    const baseQuantity = qty * factor;

    const alreadyQueuedBase = items
      .filter((i) => i.productId === selProduct.id)
      .reduce((s, i) => s + i.baseQuantity, 0);
    const availableBase = getProductBranchStock(selProduct, fromBranch);
    if (alreadyQueuedBase + baseQuantity > availableBase) {
      notify(
        `الكمية المتاحة في ${BRANCH_LABELS[fromBranch]} هي ${formatStockDualUnit(availableBase, selProduct)} فقط.`,
        'error',
      );
      return;
    }

    setItems((prev) => [
      ...prev,
      {
        productId: selProduct.id,
        productName: selProduct.name,
        unit: useMajor && selProduct.majorUnit ? selProduct.majorUnit : selProduct.unit,
        unitType: useMajor ? 'major' : 'base',
        conversionFactor: factor,
        quantity: qty,
        baseQuantity,
      },
    ]);
    setSelProductId('');
    setSelUnitType('base');
    setSelQty('1');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createBranchTransfer({
      fromBranch,
      toBranch,
      date: new Date().toISOString(),
      driverName: driverName.trim() || 'مندوب النقل الداخلي',
      status,
      items,
      notes: notes.trim(),
    });
    if (!res.ok) {
      notify(res.error || 'تعذر تسجيل التحويل.', 'error');
      return;
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <span>سندات التحويل المخزني بين الفروع</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            نقل البضاعة بين فرع إب - أبلان وفرع القاعدة مع تتبع حالة الشحنة وتحديث الأرصدة بالوحدة الأساسية.
          </p>
        </div>

        {activePermissions.manageInventoryAndPurchases && (
          <button
            type="button"
            onClick={openModal}
            className="min-h-[44px] flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 text-sm font-bold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>سند تحويل مخزني جديد</span>
          </button>
        )}
      </div>

      {/* Transfers List */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        {transfersList.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            لا توجد سندات تحويل مخزني مسجلة بين الفروع.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {transfersList.map((trn) => (
              <div
                key={trn.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-sm text-teal-700 dark:text-teal-400">
                      {trn.transferNumber}
                    </span>
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      من {BRANCH_LABELS[trn.fromBranch]} ⬅ إلى {BRANCH_LABELS[trn.toBranch]}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                        trn.status === 'received'
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {trn.status === 'received' ? 'تم الاستلام' : 'قيد النقل'}
                    </span>
                  </div>

                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1">
                      <Truck className="w-3.5 h-3.5" />
                      السائق/المندوب: {trn.driverName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateTime(trn.date)}</span>
                    {trn.notes && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{trn.notes}</span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {trn.items.map((it, idx) => (
                      <span
                        key={`${it.productId}-${idx}`}
                        className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium"
                      >
                        {it.productName}: <strong>{it.quantity} {it.unit}</strong>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {trn.status === 'in_transit' && activePermissions.manageInventoryAndPurchases && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = markTransferReceived(trn.id);
                        if (!res.ok) notify(res.error || 'تعذر التأكيد', 'error');
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>تأكيد الاستلام</span>
                    </button>
                  )}
                  {activePermissions.deleteInvoices && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = deleteBranchTransfer(trn.id);
                        if (!res.ok) notify(res.error || 'تعذر الحذف', 'error');
                      }}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      title="إلغاء التحويل"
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

      {/* Create Transfer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-extrabold text-lg">إصدار سند تحويل بضاعة بين الفروع</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">الفرع المرسل *</label>
                  <select
                    value={fromBranch}
                    onChange={(e) => {
                      const nextFrom = e.target.value as BranchId;
                      setFromBranch(nextFrom);
                      setToBranch(nextFrom === 'ibb' ? 'qaida' : 'ibb');
                      setItems([]);
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    <option value="ibb">فرع إب - أبلان</option>
                    <option value="qaida">فرع القاعدة</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">الفرع المستلم *</label>
                  <select
                    value={toBranch}
                    onChange={(e) => {
                      const nextTo = e.target.value as BranchId;
                      setToBranch(nextTo);
                      setFromBranch(nextTo === 'ibb' ? 'qaida' : 'ibb');
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    <option value="qaida">فرع القاعدة</option>
                    <option value="ibb">فرع إب - أبلان</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">اسم السائق / المندوب</label>
                  <input
                    type="text"
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    placeholder="مثال: عادل السالمي"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">حالة التحويل</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TransferStatus)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-bold"
                  >
                    <option value="received">تم الاستلام فوراً (يُضاف للفرع المستلم الآن)</option>
                    <option value="in_transit">قيد النقل (يُخصم من المرسل ويُنتظر التأكيد)</option>
                  </select>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-3">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  الأصناف المحوّلة من {BRANCH_LABELS[fromBranch]}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <select
                    value={selProductId}
                    onChange={(e) => {
                      setSelProductId(e.target.value);
                      setSelUnitType('base');
                    }}
                    className="sm:col-span-2 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="">اختر الصنف...</option>
                    {state.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (متاح: {formatStockDualUnit(getProductBranchStock(p, fromBranch), p)})
                      </option>
                    ))}
                  </select>

                  <select
                    value={selUnitType}
                    disabled={!selProduct?.majorUnit}
                    onChange={(e) => setSelUnitType(e.target.value as 'base' | 'major')}
                    className="min-h-[42px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:opacity-60"
                  >
                    <option value="base">{selProduct?.unit || 'صغرى'}</option>
                    {selProduct?.majorUnit && (
                      <option value="major">
                        {selProduct.majorUnit} ({selProduct.conversionFactor} {selProduct.unit})
                      </option>
                    )}
                  </select>

                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min="1"
                      value={selQty}
                      onChange={(e) => setSelQty(e.target.value)}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={handleAddLine}
                      className="min-h-[42px] px-3 rounded-xl bg-teal-700 text-white text-xs font-bold shrink-0"
                    >
                      إضافة
                    </button>
                  </div>
                </div>

                {items.length > 0 && (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {items.map((it, idx) => (
                      <div key={`${it.productId}-${idx}`} className="py-2 flex items-center justify-between">
                        <span className="font-semibold">
                          {it.productName} — <strong>{it.quantity} {it.unit}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">ملاحظات</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="تفاصيل الشحنة أو رقم اللوحة..."
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold"
                >
                  اعتماد سند التحويل
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
