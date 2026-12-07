import React, { useMemo, useState } from 'react';
import { Download, Edit3, Layers, PackagePlus, Search, Trash2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Product, ProductCategory, ProductUnit } from '../types';
import { formatMoney, formatStockDualUnit, getProductBranchStock } from '../utils/accounting';
import { exportToCsv } from '../utils/exportShare';
import { BRANCH_LABELS } from '../data/seedData';

const CATEGORIES: ProductCategory[] = [
  'أكياس بلاستيك',
  'سفرة ومفارش',
  'أطباق فوم',
  'أكواب ورقية وبلاستيك',
  'مستلزمات مطاعم وتغليف',
  'رولات وتغليف حراري',
];

const UNITS: ProductUnit[] = ['حبة', 'باكت', 'بندل', 'شدة', 'كيس', 'كرتون', 'ربطة', 'كيلو'];

interface InventoryViewProps {
  initialOnlyLowStock?: boolean;
  initialOpenAdd?: boolean;
  intentKey?: number;
}

export function InventoryView({
  initialOnlyLowStock = false,
  initialOpenAdd = false,
  intentKey = 0,
}: InventoryViewProps = {}) {
  const { state, activePermissions, addProduct, updateProduct, deleteProduct, notify } = useStore();
  const branch = state.settings.activeBranch;
  const currency = 'YER';

  const categoryChips = useMemo(() => {
    const set = new Set<string>(CATEGORIES);
    state.products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [state.products]);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategory>('all');
  const [onlyLowStock, setOnlyLowStock] = useState(initialOnlyLowStock);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  React.useEffect(() => {
    setOnlyLowStock(initialOnlyLowStock);
  }, [initialOnlyLowStock, intentKey]);

  React.useEffect(() => {
    if (initialOpenAdd && activePermissions.manageInventoryAndPurchases) {
      setEditingProduct(null);
      setModalOpen(true);
    }
  }, [activePermissions.manageInventoryAndPurchases, initialOpenAdd, intentKey]);

  const [form, setForm] = useState({
    name: '',
    code: '',
    barcode: '',
    category: 'أكياس بلاستيك' as ProductCategory,
    unit: 'باكت' as ProductUnit,
    costPrice: '',
    wholesalePrice: '',
    retailPrice: '',
    hasMajorUnit: false,
    majorUnit: 'كرتون' as ProductUnit,
    conversionFactor: '20',
    majorCostPrice: '',
    majorWholesalePrice: '',
    majorRetailPrice: '',
    minStock: '10',
    ibbStock: '0',
    qaidaStock: '0',
  });

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      const qty = getProductBranchStock(p, branch);
      if (onlyLowStock && qty > p.minStock) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
  }, [branch, categoryFilter, onlyLowStock, search, state.products]);

  const totalInventoryValue = useMemo(() => {
    return filteredProducts.reduce((sum, p) => {
      const qty = getProductBranchStock(p, branch);
      return sum + qty * p.costPrice;
    }, 0);
  }, [branch, filteredProducts]);

  const openCreateModal = () => {
    if (!activePermissions.manageInventoryAndPurchases) {
      notify('صلاحيتك الحالية لا تسمح بإضافة أو تعديل الأصناف.', 'error');
      return;
    }
    setEditingProduct(null);
    setForm({
      name: '',
      code: `BS-${100 + state.products.length + 1}`,
      barcode: '',
      category: 'أكياس بلاستيك',
      unit: 'باكت',
      costPrice: '',
      wholesalePrice: '',
      retailPrice: '',
      hasMajorUnit: false,
      majorUnit: 'كرتون',
      conversionFactor: '20',
      majorCostPrice: '',
      majorWholesalePrice: '',
      majorRetailPrice: '',
      minStock: '15',
      ibbStock: '0',
      qaidaStock: '0',
    });
    setModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    if (!activePermissions.manageInventoryAndPurchases) {
      notify('صلاحيتك الحالية لا تسمح بتعديل الأصناف.', 'error');
      return;
    }
    setEditingProduct(p);
    const hasMajor = Boolean(p.majorUnit && p.conversionFactor && p.conversionFactor > 1);
    setForm({
      name: p.name,
      code: p.code,
      barcode: p.barcode,
      category: p.category,
      unit: p.unit,
      costPrice: String(p.costPrice),
      wholesalePrice: String(p.wholesalePrice),
      retailPrice: String(p.retailPrice),
      hasMajorUnit: hasMajor,
      majorUnit: p.majorUnit || 'كرتون',
      conversionFactor: String(p.conversionFactor || 20),
      majorCostPrice: String(p.majorCostPrice ?? ''),
      majorWholesalePrice: String(p.majorWholesalePrice ?? ''),
      majorRetailPrice: String(p.majorRetailPrice ?? ''),
      minStock: String(p.minStock),
      ibbStock: String(p.stockByBranch.ibb || 0),
      qaidaStock: String(p.stockByBranch.qaida || 0),
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      notify('يرجى إدخال اسم الصنف.', 'error');
      return;
    }

    const baseCost = Math.max(0, Number(form.costPrice) || 0);
    const baseWholesale = Math.max(0, Number(form.wholesalePrice) || 0);
    const baseRetail = Math.max(0, Number(form.retailPrice) || 0);
    const factor = Math.max(2, Math.round(Number(form.conversionFactor) || 1));

    const majorFields = form.hasMajorUnit
      ? {
          majorUnit: form.majorUnit,
          conversionFactor: factor,
          majorCostPrice:
            form.majorCostPrice !== '' ? Math.max(0, Number(form.majorCostPrice)) : baseCost * factor,
          majorWholesalePrice:
            form.majorWholesalePrice !== ''
              ? Math.max(0, Number(form.majorWholesalePrice))
              : baseWholesale * factor,
          majorRetailPrice:
            form.majorRetailPrice !== ''
              ? Math.max(0, Number(form.majorRetailPrice))
              : baseRetail * factor,
        }
      : {
          majorUnit: undefined,
          conversionFactor: undefined,
          majorCostPrice: undefined,
          majorWholesalePrice: undefined,
          majorRetailPrice: undefined,
        };

    const payload = {
      name: form.name.trim(),
      code: form.code.trim() || `BS-${Date.now().toString().slice(-4)}`,
      barcode: form.barcode.trim(),
      category: form.category,
      unit: form.unit,
      costPrice: baseCost,
      wholesalePrice: baseWholesale,
      retailPrice: baseRetail,
      ...majorFields,
      minStock: Math.max(0, Number(form.minStock) || 0),
      stockByBranch: {
        ibb: Math.max(0, Number(form.ibbStock) || 0),
        qaida: Math.max(0, Number(form.qaidaStock) || 0),
      },
    };

    if (editingProduct) {
      updateProduct(editingProduct.id, payload);
    } else {
      addProduct(payload);
    }
    setModalOpen(false);
  };

  const handleExportCsv = () => {
    const headers = [
      'الكود',
      'الباركود',
      'اسم الصنف',
      'التصنيف',
      'الوحدة الأساسية',
      'الوحدة الكبرى',
      'معامل التحويل',
      ...(activePermissions.showCostAndProfit ? ['تكلفة الصغرى'] : []),
      'جملة الصغرى',
      'تجزئة الصغرى',
      'رصيد إب - أبلان (صغرى)',
      'رصيد القاعدة (صغرى)',
      'وصف الرصيد بالوحدتين',
      'حد التنبيه',
    ];
    const rows = filteredProducts.map((p) => {
      const qty = getProductBranchStock(p, branch);
      return [
        p.code,
        p.barcode,
        p.name,
        p.category,
        p.unit,
        p.majorUnit || '-',
        p.conversionFactor || 1,
        ...(activePermissions.showCostAndProfit ? [p.costPrice] : []),
        p.wholesalePrice,
        p.retailPrice,
        p.stockByBranch.ibb || 0,
        p.stockByBranch.qaida || 0,
        formatStockDualUnit(qty, p),
        p.minStock,
      ];
    });
    exportToCsv(`inventory-${branch}.csv`, headers, rows);
    notify('تم تصدير جدول المخزون بصيغة Excel/CSV.');
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
            إدارة المخزون والأصناف ({BRANCH_LABELS[branch]})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
            <span>عدد الأصناف: {filteredProducts.length}</span>
            {activePermissions.showCostAndProfit && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  قيمة المخزون بالتكلفة: {formatMoney(totalInventoryValue, currency)}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[44px] flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>تصدير Excel</span>
          </button>
          {activePermissions.manageInventoryAndPurchases && (
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[44px] flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 text-sm font-bold whitespace-nowrap"
            >
              <PackagePlus className="w-4 h-4" />
              <span>صنف جديد</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم الصنف، كود الصنف، أو رقم الباركود..."
              className="w-full min-h-[44px] pr-10 pl-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyLowStock((prev) => !prev)}
            className={`min-h-[44px] rounded-xl border px-4 text-sm font-semibold transition-colors whitespace-nowrap ${
              onlyLowStock
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
            }`}
          >
            {onlyLowStock ? 'عرض كل الأصناف' : 'تصفية النواقص فقط'}
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              categoryFilter === 'all'
                ? 'bg-teal-700 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            الكل
          </button>
          {categoryChips.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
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

      {/* Products List (Mobile Cards + Desktop Table) */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            لا توجد أصناف مطابقة لبحثك. أضف أصنافك الأولى للبدء.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile View */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filteredProducts.map((p) => {
              const qty = getProductBranchStock(p, branch);
              const isLow = qty <= p.minStock;
              const dualText = formatStockDualUnit(qty, p);
              const hasMajor = Boolean(p.majorUnit && p.conversionFactor && p.conversionFactor > 1);
              return (
                <div
                  key={p.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 dark:text-slate-100">{p.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {p.code} · {p.category} · {p.unit}
                        {hasMajor ? ` (1 ${p.majorUnit} = ${p.conversionFactor} ${p.unit})` : ''}
                      </div>
                    </div>
                    <div className="text-left shrink-0">
                      <span
                        className={`text-sm font-extrabold tabular-nums block ${
                          qty === 0
                            ? 'text-red-600 dark:text-red-400'
                            : isLow
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {dualText}
                      </span>
                      {hasMajor && (
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          ({qty} {p.unit})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                    {activePermissions.showCostAndProfit && (
                      <div>
                        <span className="text-slate-400 block">التكلفة ({p.unit})</span>
                        <span className="font-semibold tabular-nums">{p.costPrice.toLocaleString('en-US')}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-400 block">الجملة ({p.unit})</span>
                      <span className="font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                        {p.wholesalePrice.toLocaleString('en-US')}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">التجزئة ({p.unit})</span>
                      <span className="font-semibold tabular-nums">{p.retailPrice.toLocaleString('en-US')}</span>
                    </div>
                  </div>

                  {hasMajor && (
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between">
                      <span>تسعير {p.majorUnit}:</span>
                      <span className="font-bold tabular-nums">
                        جملة {(p.majorWholesalePrice ?? p.wholesalePrice * (p.conversionFactor || 1)).toLocaleString('en-US')} · تجزئة{' '}
                        {(p.majorRetailPrice ?? p.retailPrice * (p.conversionFactor || 1)).toLocaleString('en-US')}
                      </span>
                    </div>
                  )}

                  {activePermissions.manageInventoryAndPurchases && (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="min-h-[40px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteProduct(p.id)}
                        className="min-h-[40px] px-3 rounded-lg bg-red-50 dark:bg-red-950/50 text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-3 px-4 text-right font-semibold">الصنف</th>
                    <th className="py-3 px-3 text-right font-semibold">التصنيف</th>
                    <th className="py-3 px-3 text-center font-semibold">الوحدات والتحويل</th>
                    {activePermissions.showCostAndProfit && (
                      <th className="py-3 px-3 text-center font-semibold">التكلفة</th>
                    )}
                    <th className="py-3 px-3 text-center font-semibold">الجملة</th>
                    <th className="py-3 px-3 text-center font-semibold">التجزئة</th>
                    <th className="py-3 px-3 text-center font-semibold">الرصيد ({BRANCH_LABELS[branch]})</th>
                    {activePermissions.manageInventoryAndPurchases && (
                      <th className="py-3 px-4 text-left font-semibold">إجراء</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredProducts.map((p) => {
                    const qty = getProductBranchStock(p, branch);
                    const isLow = qty <= p.minStock;
                    const dualText = formatStockDualUnit(qty, p);
                    const hasMajor = Boolean(p.majorUnit && p.conversionFactor && p.conversionFactor > 1);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</div>
                          <div className="text-xs text-slate-400 font-mono mt-0.5">
                            {p.code} {p.barcode ? `· ${p.barcode}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">{p.category}</td>
                        <td className="py-3 px-3 text-center text-xs">
                          <span className="font-semibold">{p.unit}</span>
                          {hasMajor && (
                            <span className="block text-[11px] text-teal-700 dark:text-teal-400 mt-0.5">
                              1 {p.majorUnit} = {p.conversionFactor} {p.unit}
                            </span>
                          )}
                        </td>
                        {activePermissions.showCostAndProfit && (
                          <td className="py-3 px-3 text-center tabular-nums text-slate-600 dark:text-slate-300">
                            <div>{p.costPrice.toLocaleString('en-US')}</div>
                            {hasMajor && p.majorCostPrice !== undefined && (
                              <div className="text-[11px] text-slate-400">
                                ({p.majorCostPrice.toLocaleString('en-US')} / {p.majorUnit})
                              </div>
                            )}
                          </td>
                        )}
                        <td className="py-3 px-3 text-center tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                          <div>{p.wholesalePrice.toLocaleString('en-US')}</div>
                          {hasMajor && (
                            <div className="text-[11px] text-slate-400 font-normal">
                              ({(p.majorWholesalePrice ?? p.wholesalePrice * (p.conversionFactor || 1)).toLocaleString('en-US')} / {p.majorUnit})
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                          <div>{p.retailPrice.toLocaleString('en-US')}</div>
                          {hasMajor && (
                            <div className="text-[11px] text-slate-400 font-normal">
                              ({(p.majorRetailPrice ?? p.retailPrice * (p.conversionFactor || 1)).toLocaleString('en-US')} / {p.majorUnit})
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`font-bold tabular-nums ${
                              qty === 0
                                ? 'text-red-600 dark:text-red-400'
                                : isLow
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {dualText}
                          </span>
                          <span className="text-[11px] text-slate-400 block tabular-nums">
                            {hasMajor ? `(${qty} ${p.unit}) · ` : ''}الحد: {p.minStock}
                          </span>
                        </td>
                        {activePermissions.manageInventoryAndPurchases && (
                          <td className="py-3 px-4 text-left">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(p)}
                                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                title="تعديل"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteProduct(p.id)}
                                className="p-2 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                                title="حذف"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-extrabold text-lg text-slate-900 dark:text-slate-100">
                {editingProduct ? 'تعديل بيانات الصنف' : 'إضافة صنف جديد للمخزون'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  اسم الصنف *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="مثال: أطباق فوم مقسم 3 خانات"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    كود الصنف
                  </label>
                  <input
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    الباركود (اختياري)
                  </label>
                  <input
                    type="text"
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    التصنيف
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as ProductCategory })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    الوحدة الصغرى الأساسية (يُخزن بها الرصيد)
                  </label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value as ProductUnit })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    تكلفة ({form.unit}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.costPrice}
                    onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    جملة ({form.unit}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.wholesalePrice}
                    onChange={(e) => setForm({ ...form, wholesalePrice: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    تجزئة ({form.unit}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.retailPrice}
                    onChange={(e) => setForm({ ...form, retailPrice: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                  />
                </div>
              </div>

              {/* Dual Unit / Major Unit Section */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <Layers className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>تفعيل وحدة كبرى ومعامل تحويل مخزني (مثل: 1 كرتون = 20 باكت)</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={form.hasMajorUnit}
                    onChange={(e) => setForm({ ...form, hasMajorUnit: e.target.checked })}
                    className="w-4 h-4 accent-teal-700"
                  />
                </label>

                {form.hasMajorUnit && (
                  <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">
                          الوحدة الكبرى
                        </label>
                        <select
                          value={form.majorUnit}
                          onChange={(e) => setForm({ ...form, majorUnit: e.target.value as ProductUnit })}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                        >
                          {UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">
                          معامل التحويل (كم {form.unit} في 1 {form.majorUnit}؟)
                        </label>
                        <input
                          type="number"
                          min="2"
                          value={form.conversionFactor}
                          onChange={(e) => setForm({ ...form, conversionFactor: e.target.value })}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          تكلفة ({form.majorUnit})
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder={String((Number(form.costPrice) || 0) * (Number(form.conversionFactor) || 1))}
                          value={form.majorCostPrice}
                          onChange={(e) => setForm({ ...form, majorCostPrice: e.target.value })}
                          className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          جملة ({form.majorUnit})
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder={String((Number(form.wholesalePrice) || 0) * (Number(form.conversionFactor) || 1))}
                          value={form.majorWholesalePrice}
                          onChange={(e) => setForm({ ...form, majorWholesalePrice: e.target.value })}
                          className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          تجزئة ({form.majorUnit})
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder={String((Number(form.retailPrice) || 0) * (Number(form.conversionFactor) || 1))}
                          value={form.majorRetailPrice}
                          onChange={(e) => setForm({ ...form, majorRetailPrice: e.target.value })}
                          className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    رصيد إب ({form.unit})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.ibbStock}
                    onChange={(e) => setForm({ ...form, ibbStock: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    رصيد القاعدة ({form.unit})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.qaidaStock}
                    onChange={(e) => setForm({ ...form, qaidaStock: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    حد التنبيه ({form.unit})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.minStock}
                    onChange={(e) => setForm({ ...form, minStock: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                  />
                </div>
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
                  حفظ الصنف
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
