import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  History,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  BranchId,
  CurrencyCode,
  PaymentMethod,
  PriceTier,
  Product,
  ProductUnit,
  PurchaseInvoice,
  ReturnInvoice,
  SaleInvoice,
} from '../types';
import { BRANCH_LABELS } from '../data/seedData';
import {
  computePartyBalancesByCurrency,
  formatDateTime,
  formatMoney,
  formatStockDualUnit,
  getProductBranchStock,
  resolveEditableBranch,
} from '../utils/accounting';
import { buildWhatsAppHref } from '../utils/exportShare';
import { InvoiceReceiptModal } from './InvoiceReceiptModal';
import { OFFICIAL_STORE_INFO, PbsHexCubeLogo } from './BrandLogo';

const ALL_UNITS: ProductUnit[] = ['حبة', 'باكت', 'بندل', 'شدة', 'كيس', 'كرتون', 'ربطة', 'كيلو'];

export type UnifiedInvoiceMode = 'sale' | 'purchase';

interface UnifiedLine {
  lineId: string;
  product: Product;
  unit: ProductUnit;
  unitType: 'base' | 'major';
  conversionFactor: number;
  quantity: number;
  unitPrice: number;
  customPrice: boolean;
}

interface UnifiedInvoiceViewProps {
  initialMode?: UnifiedInvoiceMode;
  initialIsReturn?: boolean;
  onBack: () => void;
  onOpenArchive: (tab: 'sales' | 'purchases' | 'returns') => void;
}

function getLocalDatetimeInputValue(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function UnifiedInvoiceView({
  initialMode = 'sale',
  initialIsReturn = false,
  onBack,
  onOpenArchive,
}: UnifiedInvoiceViewProps) {
  const {
    state,
    activePermissions,
    createSaleInvoice,
    createPurchaseInvoice,
    createReturnInvoice,
    notify,
  } = useStore();

  const defaultRate = state.settings.defaultExchangeRate || 535;

  const [mode, setMode] = useState<UnifiedInvoiceMode>(initialMode);
  const [isReturn, setIsReturn] = useState<boolean>(initialIsReturn);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [branchId, setBranchId] = useState<BranchId>(() =>
    resolveEditableBranch(state.settings.activeBranch),
  );
  const [currency, setCurrency] = useState<CurrencyCode>('YER');
  const [exchangeRate, setExchangeRate] = useState<string>(String(defaultRate));
  const [priceTier, setPriceTier] = useState<PriceTier>('wholesale');

  const [partySearch, setPartySearch] = useState('');
  const [partyId, setPartyId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => getLocalDatetimeInputValue());
  const [notes, setNotes] = useState('');
  const [originalInvoiceId, setOriginalInvoiceId] = useState('');

  // Item search & lines
  const [itemQuery, setItemQuery] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [lines, setLines] = useState<UnifiedLine[]>([]);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);

  // Totals footer inputs
  const [discountInput, setDiscountInput] = useState('0');
  const [extraChargesInput, setExtraChargesInput] = useState('0');
  const [paidInput, setPaidInput] = useState('');

  // Post-save receipt / summary modals
  const [savedSaleReceipt, setSavedSaleReceipt] = useState<SaleInvoice | null>(null);
  const [savedGenericDoc, setSavedGenericDoc] = useState<{
    kind: 'purchase' | 'sales_return' | 'purchase_return';
    docNumber: string;
    partyName: string;
    partyPhone: string;
    currency: CurrencyCode;
    branchId: BranchId;
    date: string;
    total: number;
    paidAmount: number;
    remainingAmount: number;
    items: Array<{ name: string; unit: string; qty: number; price: number; total: number }>;
  } | null>(null);

  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    setIsReturn(initialIsReturn);
  }, [initialIsReturn]);

  useEffect(() => {
    if (state.settings.activeBranch !== 'all') {
      setBranchId(state.settings.activeBranch);
    }
  }, [state.settings.activeBranch]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Auto-number preview matching StoreContext numbering
  const autoInvoiceNumber = useMemo(() => {
    if (isReturn) {
      const prefix = mode === 'sale' ? 'RET-S' : 'RET-P';
      return `#${prefix}-${101 + (state.returns?.length || 0)}`;
    }
    if (mode === 'sale') {
      return `#INV-${1001 + state.sales.length}`;
    }
    return `#PUR-${2001 + state.purchases.length}`;
  }, [isReturn, mode, state.purchases.length, state.returns?.length, state.sales.length]);

  const dynamicTitle = useMemo(() => {
    const payWord = paymentMethod === 'cash' ? 'نقدي' : 'آجل';
    if (isReturn) {
      return mode === 'sale' ? `مرتجع بيع ${payWord}` : `مرتجع شراء ${payWord}`;
    }
    return mode === 'sale' ? `فاتورة بيع ${payWord}` : `فاتورة شراء ${payWord}`;
  }, [isReturn, mode, paymentMethod]);

  const relevantParties = useMemo(() => {
    const targetType = mode === 'sale' ? 'customer' : 'supplier';
    const q = partySearch.trim().toLowerCase();
    return state.parties
      .filter((p) => p.type === targetType)
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.phone.includes(q));
  }, [mode, partySearch, state.parties]);

  const selectedParty = useMemo(
    () => state.parties.find((p) => p.id === partyId) || null,
    [partyId, state.parties],
  );

  const selectedPartyBalances = useMemo(() => {
    if (!selectedParty) return null;
    return computePartyBalancesByCurrency(
      selectedParty,
      state.sales,
      state.purchases,
      state.vouchers,
      state.returns,
    );
  }, [selectedParty, state.purchases, state.returns, state.sales, state.vouchers]);

  const activeRateNum = Math.max(1, Number(exchangeRate) || defaultRate);

  const getSuggestedPrice = (
    product: Product,
    unitType: 'base' | 'major',
    curr: CurrencyCode,
    tier: PriceTier,
    invMode: UnifiedInvoiceMode,
  ): number => {
    const factor = unitType === 'major' && product.conversionFactor ? product.conversionFactor : 1;
    let yerAmount: number;
    if (invMode === 'purchase') {
      yerAmount =
        unitType === 'major' && product.majorUnit
          ? product.majorCostPrice ?? product.costPrice * factor
          : product.costPrice;
    } else if (unitType === 'major' && product.majorUnit) {
      yerAmount =
        tier === 'wholesale'
          ? product.majorWholesalePrice ?? product.wholesalePrice * factor
          : product.majorRetailPrice ?? product.retailPrice * factor;
    } else {
      yerAmount = tier === 'wholesale' ? product.wholesalePrice : product.retailPrice;
    }
    return curr === 'USD' ? Math.round((yerAmount / activeRateNum) * 100) / 100 : yerAmount;
  };

  // Recalculate non-custom line prices when currency / tier / mode / rate changes
  useEffect(() => {
    setLines((prev) =>
      prev.map((line) =>
        line.customPrice
          ? line
          : {
              ...line,
              unitPrice: getSuggestedPrice(line.product, line.unitType, currency, priceTier, mode),
            },
      ),
    );
  }, [currency, mode, priceTier, exchangeRate]);

  const filteredItemSuggestions = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    return state.products
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [itemQuery, state.products]);

  const getReservedBaseForProduct = (productId: string, currentLines: UnifiedLine[], excludeLineId?: string) => {
    return currentLines
      .filter((l) => l.product.id === productId && l.lineId !== excludeLineId)
      .reduce((sum, l) => sum + l.quantity * l.conversionFactor, 0);
  };

  const requiresStockCheck = (mode === 'sale' && !isReturn) || (mode === 'purchase' && isReturn);

  const addProductToLines = (product: Product) => {
    const availBase = getProductBranchStock(product, branchId);
    const alreadyReserved = getReservedBaseForProduct(product.id, lines);

    if (requiresStockCheck && alreadyReserved + 1 > availBase) {
      notify(
        `الرصيد المتاح في ${BRANCH_LABELS[branchId]} هو ${formatStockDualUnit(availBase, product)} فقط.`,
        'error',
      );
      return;
    }

    const existingBase = lines.find((l) => l.product.id === product.id && l.unitType === 'base');
    if (existingBase) {
      setLines((prev) =>
        prev.map((l) =>
          l.lineId === existingBase.lineId ? { ...l, quantity: l.quantity + 1 } : l,
        ),
      );
      setActiveLineId(existingBase.lineId);
    } else {
      const newLine: UnifiedLine = {
        lineId: `ln-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        product,
        unit: product.unit,
        unitType: 'base',
        conversionFactor: 1,
        quantity: 1,
        unitPrice: getSuggestedPrice(product, 'base', currency, priceTier, mode),
        customPrice: false,
      };
      setLines((prev) => [...prev, newLine]);
      setActiveLineId(newLine.lineId);
    }

    setItemQuery('');
    setSuggestionsOpen(false);
  };

  const handleQuickPlusAdd = () => {
    if (filteredItemSuggestions.length === 0) {
      notify('لا توجد أصناف مطابقة للبحث.', 'info');
      return;
    }
    const exactMatch =
      state.products.find(
        (p) =>
          p.barcode === itemQuery.trim() ||
          p.code.toLowerCase() === itemQuery.trim().toLowerCase(),
      ) || filteredItemSuggestions[0];
    addProductToLines(exactMatch);
  };

  const updateLineQuantity = (lineId: string, nextQtyRaw: number) => {
    const nextQty = Math.max(0, nextQtyRaw);
    if (nextQty === 0) {
      setLines((prev) => prev.filter((l) => l.lineId !== lineId));
      return;
    }

    setLines((prev) =>
      prev.map((line) => {
        if (line.lineId !== lineId) return line;
        if (requiresStockCheck) {
          const availBase = getProductBranchStock(line.product, branchId);
          const otherReserved = getReservedBaseForProduct(line.product.id, prev, lineId);
          if (otherReserved + nextQty * line.conversionFactor > availBase) {
            notify(
              `الحد الأقصى المتوفر في المخزن: ${formatStockDualUnit(availBase, line.product)}`,
              'error',
            );
            return line;
          }
        }
        return { ...line, quantity: nextQty };
      }),
    );
  };

  const updateLineUnit = (lineId: string, nextUnit: ProductUnit) => {
    setLines((prev) =>
      prev.map((line) => {
        if (line.lineId !== lineId) return line;
        const isMajor =
          Boolean(line.product.majorUnit && line.product.conversionFactor) &&
          nextUnit === line.product.majorUnit;
        const nextUnitType: 'base' | 'major' = isMajor ? 'major' : 'base';
        const nextFactor = isMajor && line.product.conversionFactor ? line.product.conversionFactor : 1;

        if (requiresStockCheck) {
          const availBase = getProductBranchStock(line.product, branchId);
          const otherReserved = getReservedBaseForProduct(line.product.id, prev, lineId);
          if (otherReserved + line.quantity * nextFactor > availBase) {
            notify(
              `المخزون المتاح لا يكفي للتحويل إلى ${nextUnit} (${formatStockDualUnit(availBase, line.product)}).`,
              'error',
            );
            return line;
          }
        }

        const nextPrice = getSuggestedPrice(line.product, nextUnitType, currency, priceTier, mode);
        return {
          ...line,
          unit: nextUnit,
          unitType: nextUnitType,
          conversionFactor: nextFactor,
          unitPrice: nextPrice,
          customPrice: false,
        };
      }),
    );
  };

  const updateLinePrice = (lineId: string, nextPrice: number) => {
    if (mode === 'sale' && !activePermissions.editPricesDuringSale) return;
    setLines((prev) =>
      prev.map((line) =>
        line.lineId === lineId
          ? { ...line, unitPrice: Math.max(0, nextPrice), customPrice: true }
          : line,
      ),
    );
  };

  const handleLinkOriginalInvoice = (invId: string) => {
    setOriginalInvoiceId(invId);
    if (!invId) return;
    if (mode === 'sale') {
      const found = state.sales.find((s) => s.id === invId);
      if (!found) return;
      setBranchId(found.branchId);
      setCurrency(found.currency || 'YER');
      setPaymentMethod(found.paymentMethod);
      setPartyId(found.customerId || '');
      const mapped: UnifiedLine[] = found.items
        .map((it) => {
          const prod = state.products.find((p) => p.id === it.productId);
          if (!prod) return null;
          return {
            lineId: `ln-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            product: prod,
            unit: it.unit,
            unitType: it.unitType || 'base',
            conversionFactor: it.conversionFactor || 1,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
            customPrice: true,
          };
        })
        .filter(Boolean) as UnifiedLine[];
      setLines(mapped);
    } else {
      const found = state.purchases.find((p) => p.id === invId);
      if (!found) return;
      setBranchId(found.branchId);
      setCurrency(found.currency || 'YER');
      setPaymentMethod(found.paymentMethod);
      setPartyId(found.supplierId || '');
      const mapped: UnifiedLine[] = found.items
        .map((it) => {
          const prod = state.products.find((p) => p.id === it.productId);
          if (!prod) return null;
          return {
            lineId: `ln-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            product: prod,
            unit: it.unit,
            unitType: it.unitType || 'base',
            conversionFactor: it.conversionFactor || 1,
            quantity: it.quantity,
            unitPrice: it.unitCost,
            customPrice: true,
          };
        })
        .filter(Boolean) as UnifiedLine[];
      setLines(mapped);
    }
  };

  // Calculations
  const subtotal = useMemo(
    () =>
      Math.round(lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0) * 100) / 100,
    [lines],
  );
  const discountVal = Math.max(0, Number(discountInput) || 0);
  const extraChargesVal = Math.max(0, Number(extraChargesInput) || 0);
  const netTotal = Math.max(
    0,
    Math.round((subtotal - discountVal + extraChargesVal) * 100) / 100,
  );

  const effectivePaid =
    paymentMethod === 'cash'
      ? netTotal
      : Math.min(netTotal, Math.max(0, Number(paidInput) || 0));
  const remainingAmount = Math.max(0, Math.round((netTotal - effectivePaid) * 100) / 100);

  const getLineCostPerUnit = (line: UnifiedLine) => {
    const yerCost =
      line.unitType === 'major' && line.product.majorUnit
        ? line.product.majorCostPrice ?? line.product.costPrice * line.conversionFactor
        : line.product.costPrice * line.conversionFactor;
    return currency === 'USD' ? Math.round((yerCost / activeRateNum) * 100) / 100 : yerCost;
  };

  const resetFormAfterSave = () => {
    setLines([]);
    setDiscountInput('0');
    setExtraChargesInput('0');
    setPaidInput('');
    setNotes('');
    setOriginalInvoiceId('');
    setActiveLineId(null);
  };

  const handleSave = (openShareAfter: boolean) => {
    if (lines.length === 0) {
      notify('أضف صنفاً واحداً على الأقل إلى جدول الفاتورة.', 'error');
      return;
    }

    if (mode === 'purchase' && !activePermissions.manageInventoryAndPurchases) {
      notify('صلاحيتك الحالية لا تسمح بتسجيل فواتير المشتريات.', 'error');
      return;
    }

    if (paymentMethod === 'credit' && !selectedParty) {
      notify(
        mode === 'sale'
          ? 'يرجى اختيار العميل عند البيع أو المرتجع الآجل.'
          : 'يرجى اختيار المورد عند الشراء أو المرتجع الآجل.',
        'error',
      );
      return;
    }

    const isoDate = invoiceDate ? new Date(invoiceDate).toISOString() : new Date().toISOString();

    if (isReturn) {
      const returnType = mode === 'sale' ? 'sales_return' : 'purchase_return';
      const returnItems = lines.map((l) => {
        const unitCost = getLineCostPerUnit(l);
        return {
          productId: l.product.id,
          productName: l.product.name,
          unit: l.unit,
          unitType: l.unitType,
          conversionFactor: l.conversionFactor,
          quantity: l.quantity,
          baseQuantity: l.quantity * l.conversionFactor,
          unitPrice: l.unitPrice,
          costPrice: unitCost,
          total: Math.round(l.unitPrice * l.quantity * 100) / 100,
        };
      });
      const totalCost = Math.round(
        returnItems.reduce((s, it) => s + it.costPrice * it.quantity, 0) * 100,
      ) / 100;
      const profitImpact =
        returnType === 'sales_return' ? -Math.round((netTotal - totalCost) * 100) / 100 : 0;

      const origNumber = originalInvoiceId
        ? (mode === 'sale'
            ? state.sales.find((s) => s.id === originalInvoiceId)?.invoiceNumber
            : state.purchases.find((p) => p.id === originalInvoiceId)?.invoiceNumber)
        : undefined;

      const res = createReturnInvoice({
        type: returnType,
        branchId,
        date: isoDate,
        originalInvoiceId: originalInvoiceId || undefined,
        originalInvoiceNumber: origNumber,
        partyId: selectedParty?.id || null,
        partyName:
          selectedParty?.name || (mode === 'sale' ? 'عميل نقدي مباشر' : 'مورد نقدي مباشر'),
        paymentMethod,
        currency,
        items: returnItems,
        subtotal,
        discount: discountVal,
        total: netTotal,
        totalCost,
        profitImpact,
        notes: notes.trim() || undefined,
      });

      if (!res.ok) {
        notify(res.error || 'تعذر حفظ المرتجع.', 'error');
        return;
      }

      if (openShareAfter && res.returnInvoice) {
        const ret: ReturnInvoice = res.returnInvoice;
        setSavedGenericDoc({
          kind: returnType,
          docNumber: ret.returnNumber,
          partyName: ret.partyName,
          partyPhone: selectedParty?.phone || '',
          currency: ret.currency,
          branchId: ret.branchId,
          date: ret.date,
          total: ret.total,
          paidAmount: ret.paymentMethod === 'cash' ? ret.total : 0,
          remainingAmount: ret.paymentMethod === 'credit' ? ret.total : 0,
          items: ret.items.map((it) => ({
            name: it.productName,
            unit: it.unit,
            qty: it.quantity,
            price: it.unitPrice,
            total: it.total,
          })),
        });
      }
      resetFormAfterSave();
      return;
    }

    if (mode === 'sale') {
      const saleItems = lines.map((l) => {
        const unitCost = getLineCostPerUnit(l);
        const itemTotal = Math.round(l.unitPrice * l.quantity * 100) / 100;
        const itemCost = Math.round(unitCost * l.quantity * 100) / 100;
        return {
          productId: l.product.id,
          productName: l.product.name,
          unit: l.unit,
          unitType: l.unitType,
          conversionFactor: l.conversionFactor,
          quantity: l.quantity,
          baseQuantity: l.quantity * l.conversionFactor,
          unitPrice: l.unitPrice,
          costPrice: unitCost,
          total: itemTotal,
          profit: Math.round((itemTotal - itemCost) * 100) / 100,
        };
      });
      const totalCost = Math.round(
        saleItems.reduce((s, it) => s + it.costPrice * it.quantity, 0) * 100,
      ) / 100;
      const netProfit = Math.round((netTotal - totalCost) * 100) / 100;

      const res = createSaleInvoice({
        branchId,
        date: isoDate,
        customerId: selectedParty?.id || null,
        customerName: selectedParty?.name || 'عميل نقدي مباشر',
        priceTier,
        paymentMethod,
        currency,
        items: saleItems,
        subtotal,
        discount: discountVal,
        extraCharges: extraChargesVal || undefined,
        exchangeRateUsed: currency === 'USD' ? activeRateNum : undefined,
        total: netTotal,
        paidAmount: effectivePaid,
        remainingAmount: remainingAmount,
        totalCost,
        netProfit,
        notes: notes.trim() || undefined,
      });

      if (!res.ok) {
        notify(res.error || 'تعذر حفظ فاتورة البيع.', 'error');
        return;
      }

      if (openShareAfter && res.invoice) {
        setSavedSaleReceipt(res.invoice);
      }
      resetFormAfterSave();
      return;
    }

    // Purchase Mode
    const purItems = lines.map((l) => ({
      productId: l.product.id,
      productName: l.product.name,
      unit: l.unit,
      unitType: l.unitType,
      conversionFactor: l.conversionFactor,
      quantity: l.quantity,
      baseQuantity: l.quantity * l.conversionFactor,
      unitCost: l.unitPrice,
      total: Math.round(l.unitPrice * l.quantity * 100) / 100,
    }));

    const res = createPurchaseInvoice({
      branchId,
      date: isoDate,
      supplierId: selectedParty?.id || null,
      supplierName: selectedParty?.name || 'مورد نقدي مباشر',
      paymentMethod,
      currency,
      items: purItems,
      subtotal,
      discount: discountVal,
      extraCharges: extraChargesVal || undefined,
      exchangeRateUsed: currency === 'USD' ? activeRateNum : undefined,
      total: netTotal,
      paidAmount: effectivePaid,
      remainingAmount,
      notes: notes.trim() || undefined,
    });

    if (!res.ok) {
      notify(res.error || 'تعذر حفظ فاتورة المشتريات.', 'error');
      return;
    }

    if (openShareAfter && res.invoice) {
      const pur: PurchaseInvoice = res.invoice;
      setSavedGenericDoc({
        kind: 'purchase',
        docNumber: pur.invoiceNumber,
        partyName: pur.supplierName,
        partyPhone: selectedParty?.phone || '',
        currency: pur.currency,
        branchId: pur.branchId,
        date: pur.date,
        total: pur.total,
        paidAmount: pur.paidAmount,
        remainingAmount: pur.remainingAmount,
        items: pur.items.map((it) => ({
          name: it.productName,
          unit: it.unit,
          qty: it.quantity,
          price: it.unitCost,
          total: it.total,
        })),
      });
    }
    resetFormAfterSave();
  };

  return (
    <div className="space-y-4 pb-6">
      {/* 1. Top Invoice Bar */}
      <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2.5 fintech-card">
        {/* Right (RTL Start): Back + Dynamic Title + Mode Tabs */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="العودة"
            className="min-h-[42px] min-w-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
          >
            <ArrowRight className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-slate-100 truncate">
              {dynamicTitle}
            </h1>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <span>{BRANCH_LABELS[branchId]}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{autoInvoiceNumber}</span>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs mr-1">
            <button
              type="button"
              onClick={() => {
                setMode('sale');
                setPartyId('');
                setOriginalInvoiceId('');
              }}
              className={`min-h-[34px] px-3 rounded-lg font-bold transition-colors whitespace-nowrap ${
                mode === 'sale'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              بيع
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('purchase');
                setPartyId('');
                setOriginalInvoiceId('');
              }}
              className={`min-h-[34px] px-3 rounded-lg font-bold transition-colors whitespace-nowrap ${
                mode === 'purchase'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              شراء
            </button>
          </div>
        </div>

        {/* Left (RTL End): Archive Shortcut + Save + Save & Share/Print */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              onOpenArchive(isReturn ? 'returns' : mode === 'sale' ? 'sales' : 'purchases')
            }
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <History className="w-4 h-4 text-slate-500" />
            <span className="hidden sm:inline">السجل</span>
          </button>

          <button
            type="button"
            onClick={() => handleSave(false)}
            className="min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.99] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>حفظ</span>
          </button>

          <button
            type="button"
            onClick={() => handleSave(true)}
            className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap"
          >
            <Share2 className="w-4 h-4" />
            <span>حفظ ومشاركة / طباعة</span>
          </button>
        </div>
      </div>

      {/* 2. Compact Header Card (4 Ordered Rows) */}
      <div
        className={`rounded-2xl border p-4 space-y-3 fintech-card transition-colors ${
          isReturn
            ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800'
            : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800'
        }`}
      >
        {/* Row 1: Toggle [نقد / آجل] | Branch Select | [مرتجع] Checkbox */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
          <div className="sm:col-span-4 flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setPaymentMethod('cash')}
              className={`flex-1 min-h-[38px] rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                paymentMethod === 'cash'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              نقدي
            </button>
            <button
              type="button"
              disabled={mode === 'sale' && !activePermissions.allowCreditSales}
              onClick={() => setPaymentMethod('credit')}
              className={`flex-1 min-h-[38px] rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap disabled:opacity-40 ${
                paymentMethod === 'credit'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              آجل
            </button>
          </div>

          <div className="sm:col-span-5">
            <select
              aria-label="المخزن والفرع"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value as BranchId)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm font-bold"
            >
              <option value="ibb">المخزن: {BRANCH_LABELS.ibb}</option>
              <option value="qaida">المخزن: {BRANCH_LABELS.qaida}</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <label
              className={`min-h-[42px] px-3 rounded-xl border flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm font-bold select-none transition-colors ${
                isReturn
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500'
              }`}
            >
              <input
                type="checkbox"
                checked={isReturn}
                onChange={(e) => {
                  setIsReturn(e.target.checked);
                  setOriginalInvoiceId('');
                }}
                className="w-4 h-4 accent-rose-600"
              />
              <RotateCcw className="w-4 h-4" />
              <span>مرتجع</span>
            </label>
          </div>
        </div>

        {/* Optional Original Invoice link when Return mode is checked */}
        {isReturn && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
            <span className="text-xs font-bold text-amber-800 dark:text-amber-300 whitespace-nowrap">
              ربط بفاتورة أصلية (اختياري):
            </span>
            <select
              value={originalInvoiceId}
              onChange={(e) => handleLinkOriginalInvoice(e.target.value)}
              className="flex-1 min-h-[38px] px-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              <option value="">إدخال أصناف المرتجع يدوياً...</option>
              {mode === 'sale'
                ? state.sales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.invoiceNumber} — {s.customerName} ({formatMoney(s.total, s.currency || 'YER')})
                    </option>
                  ))
                : state.purchases.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.invoiceNumber} — {p.supplierName} ({formatMoney(p.total, p.currency || 'YER')})
                    </option>
                  ))}
            </select>
          </div>
        )}

        {/* Row 2: Currency Selector (YER / USD) + Exchange Rate (when USD) + Price Tier (جملة / تجزئة) */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
          <div className="sm:col-span-4 flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setCurrency('YER')}
              className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                currency === 'YER'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              يمني YER
            </button>
            <button
              type="button"
              onClick={() => setCurrency('USD')}
              className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                currency === 'USD'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              دولار USD
            </button>
          </div>

          {currency === 'USD' && (
            <div className="sm:col-span-4 flex items-center gap-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl px-3 min-h-[42px]">
              <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                سعر الصرف:
              </span>
              <input
                type="number"
                min="1"
                step="any"
                value={exchangeRate}
                onChange={(e) => setExchangeRate(e.target.value)}
                className="w-full bg-transparent text-xs sm:text-sm font-extrabold text-teal-700 dark:text-teal-400 focus:outline-none tabular-nums"
              />
              <span className="text-[11px] text-slate-400 whitespace-nowrap">ر.ي/$</span>
            </div>
          )}

          <div
            className={`${
              currency === 'USD' ? 'sm:col-span-4' : 'sm:col-span-8'
            } flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl`}
          >
            {mode === 'sale' ? (
              <>
                <button
                  type="button"
                  onClick={() => setPriceTier('wholesale')}
                  className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                    priceTier === 'wholesale'
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  تسعيرة الجملة
                </button>
                <button
                  type="button"
                  onClick={() => setPriceTier('retail')}
                  className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                    priceTier === 'retail'
                      ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  تسعيرة التجزئة
                </button>
              </>
            ) : (
              <div className="w-full text-center text-xs font-semibold text-slate-600 dark:text-slate-300 py-2">
                تسعيرة الشراء والتوريد (حسب متوسط التكلفة المرجح)
              </div>
            )}
          </div>
        </div>

        {/* Row 3: Searchable Customer / Supplier + Live Balance Below + Auto Date */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
          <div className="sm:col-span-8 space-y-1.5">
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <div className="sm:col-span-2 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={partySearch}
                  onChange={(e) => setPartySearch(e.target.value)}
                  placeholder={mode === 'sale' ? 'بحث عن عميل...' : 'بحث عن مورد...'}
                  className="w-full min-h-[42px] pr-8 pl-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="sm:col-span-3">
                <select
                  aria-label={mode === 'sale' ? 'اختيار العميل' : 'اختيار المورد'}
                  value={partyId}
                  onChange={(e) => setPartyId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm font-semibold"
                >
                  <option value="">
                    {mode === 'sale'
                      ? paymentMethod === 'credit'
                        ? 'اختر العميل *'
                        : 'عميل نقدي مباشر'
                      : paymentMethod === 'credit'
                        ? 'اختر المورد *'
                        : 'مورد نقدي مباشر'}
                  </option>
                  {relevantParties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({BRANCH_LABELS[p.branchId]})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedParty && selectedPartyBalances && (
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-2 pr-1">
                <span>الرصيد الحالي:</span>
                <span className="text-teal-700 dark:text-teal-400 tabular-nums font-bold">
                  {formatMoney(selectedPartyBalances.YER.currentBalance, 'YER')}
                </span>
                {selectedPartyBalances.USD.currentBalance !== 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 dark:text-emerald-400 tabular-nums font-bold">
                      {formatMoney(selectedPartyBalances.USD.currentBalance, 'USD')}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="sm:col-span-4">
            <input
              type="datetime-local"
              aria-label="تاريخ الفاتورة"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold tabular-nums"
            />
          </div>
        </div>

        {/* Row 4: Auto Invoice Number + Notes */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
          <div className="sm:col-span-4 min-h-[42px] px-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">رقم السند:</span>
            <span className="font-mono font-extrabold text-teal-700 dark:text-teal-400">
              {autoInvoiceNumber}
            </span>
          </div>
          <div className="sm:col-span-8">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات الفاتورة أو اسم السائق / المندوب..."
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </div>
      </div>

      {/* 3. Quick Item Add Bar (Search / Barcode + Suggestions + Circular + Button) */}
      <div ref={searchBoxRef} className="relative">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2.5 flex items-center gap-2 fintech-card">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-teal-600 dark:text-teal-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={itemQuery}
              onFocus={() => setSuggestionsOpen(true)}
              onChange={(e) => {
                setItemQuery(e.target.value);
                setSuggestionsOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleQuickPlusAdd();
                }
              }}
              placeholder="اكتب اسم الصنف أو امسح الكود..."
              className="w-full min-h-[44px] pr-10 pl-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <button
            type="button"
            onClick={handleQuickPlusAdd}
            aria-label="إضافة الصنف"
            className="w-11 h-11 rounded-full bg-teal-700 hover:bg-teal-800 active:scale-95 text-white flex items-center justify-center shrink-0 shadow-sm transition-all"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        {/* Instant Suggestions Dropdown */}
        {suggestionsOpen && (
          <div className="absolute left-0 right-0 mt-1.5 z-30 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {filteredItemSuggestions.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                لا توجد أصناف مطابقة لعبارة البحث.
              </div>
            ) : (
              filteredItemSuggestions.map((p) => {
                const stockBase = getProductBranchStock(p, branchId);
                const suggestedPrice = getSuggestedPrice(p, 'base', currency, priceTier, mode);
                const outOfStock = requiresStockCheck && stockBase <= 0;

                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={outOfStock}
                    onClick={() => addProductToLines(p)}
                    className="w-full px-4 py-3 text-right flex items-center justify-between gap-3 hover:bg-teal-50/60 dark:hover:bg-slate-800/70 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {p.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="font-mono">{p.code}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            stockBase <= p.minStock
                              ? 'text-amber-700 dark:text-amber-400 font-semibold'
                              : ''
                          }
                        >
                          المتاح: {formatStockDualUnit(stockBase, p)}
                        </span>
                      </div>
                    </div>

                    <div className="text-left shrink-0">
                      <div className="font-extrabold text-sm text-teal-700 dark:text-teal-400 tabular-nums">
                        {formatMoney(suggestedPrice, currency)}
                      </div>
                      <div className="text-[10px] text-slate-400">لكل {p.unit}</div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* 4. Invoice Items Table (4 Columns: الصنف والوحدة | الكمية | السعر | الإجمالي) */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden fintech-card">
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <th className="py-3 px-3 sm:px-4 text-right font-bold">الصنف والوحدة</th>
                <th className="py-3 px-2 sm:px-3 text-center font-bold w-28">الكمية</th>
                <th className="py-3 px-2 sm:px-3 text-center font-bold w-28">السعر</th>
                <th className="py-3 px-3 sm:px-4 text-left font-bold w-28">الإجمالي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-sm text-slate-400">
                    ابدأ بكتابة اسم الصنف أو امسح الباركود أعلاه لإضافته إلى الفاتورة.
                  </td>
                </tr>
              ) : (
                lines.map((line) => {
                  const isEditing = activeLineId === line.lineId;
                  const lineTotal = Math.round(line.unitPrice * line.quantity * 100) / 100;
                  const unitOptions = Array.from(
                    new Set<ProductUnit>([
                      line.product.unit,
                      ...(line.product.majorUnit ? [line.product.majorUnit] : []),
                      ...ALL_UNITS,
                    ]),
                  );
                  const canEditPrice = mode === 'purchase' || activePermissions.editPricesDuringSale;

                  return (
                    <React.Fragment key={line.lineId}>
                      <tr
                        onClick={() =>
                          setActiveLineId(isEditing ? null : line.lineId)
                        }
                        className={`cursor-pointer transition-colors ${
                          isEditing
                            ? 'bg-teal-50/50 dark:bg-teal-950/20'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="py-3 px-3 sm:px-4">
                          <div className="font-bold text-slate-900 dark:text-slate-100 leading-snug">
                            {line.product.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                            <span>الوحدة: {line.unit}</span>
                            {line.conversionFactor > 1 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  ({line.conversionFactor} {line.product.unit})
                                </span>
                              </>
                            )}
                          </div>
                        </td>

                        <td
                          className="py-3 px-2 sm:px-3 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5">
                            <button
                              type="button"
                              onClick={() => updateLineQuantity(line.lineId, line.quantity - 1)}
                              className="w-7 h-7 rounded-md bg-white dark:bg-slate-900 flex items-center justify-center text-slate-700 dark:text-slate-200"
                              aria-label="إنقاص الكمية"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              min="1"
                              step="any"
                              value={line.quantity}
                              onChange={(e) =>
                                updateLineQuantity(line.lineId, Number(e.target.value) || 0)
                              }
                              className="w-10 text-center bg-transparent font-extrabold text-xs sm:text-sm tabular-nums focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => updateLineQuantity(line.lineId, line.quantity + 1)}
                              className="w-7 h-7 rounded-md bg-white dark:bg-slate-900 flex items-center justify-center text-slate-700 dark:text-slate-200"
                              aria-label="زيادة الكمية"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>

                        <td
                          className="py-3 px-2 sm:px-3 text-center tabular-nums"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {canEditPrice ? (
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={line.unitPrice}
                              onChange={(e) =>
                                updateLinePrice(line.lineId, Number(e.target.value) || 0)
                              }
                              className="w-20 min-h-[34px] px-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-center font-bold text-xs sm:text-sm tabular-nums"
                            />
                          ) : (
                            <span className="font-bold text-slate-700 dark:text-slate-200">
                              {line.unitPrice.toLocaleString('en-US')}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 sm:px-4 text-left font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                          {lineTotal.toLocaleString('en-US')}
                        </td>
                      </tr>

                      {/* Row Inline Quick Unit / Delete Controls on Tap */}
                      {isEditing && (
                        <tr className="bg-teal-50/40 dark:bg-teal-950/15">
                          <td colSpan={4} className="px-3 sm:px-4 py-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                  تغيير الوحدة:
                                </span>
                                <select
                                  value={line.unit}
                                  onChange={(e) =>
                                    updateLineUnit(line.lineId, e.target.value as ProductUnit)
                                  }
                                  className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                                >
                                  {unitOptions.map((u) => (
                                    <option key={u} value={u}>
                                      {u}
                                      {u === line.product.majorUnit && line.product.conversionFactor
                                        ? ` (${line.product.conversionFactor} ${line.product.unit})`
                                        : ''}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  setLines((prev) => prev.filter((l) => l.lineId !== line.lineId))
                                }
                                className="min-h-[34px] px-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold flex items-center gap-1.5"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>حذف السطر</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Sticky Totals Footer Panel (Two Facing Columns: Right Inputs / Left Live Totals) */}
      <div className="sticky bottom-14 sm:bottom-16 z-20 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-4 shadow-lg">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          {/* Right Column (RTL Start): Inputs [الخصم | رسوم أخرى / نقل | المبلغ المدفوع] */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                الخصم ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm font-bold tabular-nums text-center"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                رسوم أخرى / نقل
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={extraChargesInput}
                onChange={(e) => setExtraChargesInput(e.target.value)}
                className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm font-bold tabular-nums text-center"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                المبلغ المدفوع
              </label>
              <input
                type="number"
                min="0"
                step="any"
                max={netTotal}
                disabled={paymentMethod === 'cash'}
                value={paymentMethod === 'cash' ? netTotal : paidInput}
                onChange={(e) => setPaidInput(e.target.value)}
                placeholder="0"
                className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm font-bold tabular-nums text-center disabled:opacity-75"
              />
            </div>
          </div>

          {/* Left Column (RTL End): Live Calculated Net Total & Remaining */}
          <div className="flex items-center justify-between gap-4 md:border-r md:border-slate-200 md:dark:border-slate-800 md:pr-4">
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                الصافي النهائي ({lines.length} أصناف)
              </div>
              <div className="text-xl sm:text-2xl font-extrabold text-teal-700 dark:text-teal-400 tabular-nums">
                {formatMoney(netTotal, currency)}
              </div>
            </div>

            <div className="text-left">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                المبلغ المتبقي (ترحيل للحساب)
              </div>
              <div
                className={`text-base sm:text-lg font-extrabold tabular-nums ${
                  remainingAmount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatMoney(remainingAmount, currency)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sale Invoice Receipt Modal (Thermal 80mm / A5 / A4 + WhatsApp) */}
      {savedSaleReceipt && (
        <InvoiceReceiptModal
          invoice={savedSaleReceipt}
          onClose={() => setSavedSaleReceipt(null)}
        />
      )}

      {/* Generic Purchase / Return Print & WhatsApp Modal */}
      {savedGenericDoc && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <div className="no-print flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2 font-extrabold text-teal-700 dark:text-teal-400">
                <Check className="w-5 h-5" />
                <span>تم الحفظ: {savedGenericDoc.docNumber}</span>
              </div>
              <button
                type="button"
                onClick={() => setSavedGenericDoc(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PbsHexCubeLogo size={34} />
                  <div>
                    <div className="font-bold text-sm">{OFFICIAL_STORE_INFO.shortName}</div>
                    <div className="text-slate-500">{BRANCH_LABELS[savedGenericDoc.branchId]}</div>
                  </div>
                </div>
                <div className="text-left">
                  <div className="font-mono font-bold">{savedGenericDoc.docNumber}</div>
                  <div className="text-slate-500">{formatDateTime(savedGenericDoc.date)}</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                الطرف: <span className="font-bold">{savedGenericDoc.partyName}</span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {savedGenericDoc.items.map((it, i) => (
                  <div key={i} className="py-2 flex items-center justify-between">
                    <span>
                      {it.name} ({it.qty} {it.unit})
                    </span>
                    <span className="font-bold tabular-nums">
                      {formatMoney(it.total, savedGenericDoc.currency)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between font-extrabold text-sm">
                <span>الإجمالي الصافي</span>
                <span className="text-teal-700 dark:text-teal-400 tabular-nums">
                  {formatMoney(savedGenericDoc.total, savedGenericDoc.currency)}
                </span>
              </div>
            </div>

            <div className="no-print flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 min-h-[42px] rounded-xl bg-teal-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة A4/A5</span>
              </button>
              <a
                href={buildWhatsAppHref(
                  savedGenericDoc.partyPhone,
                  `🏢 *${OFFICIAL_STORE_INFO.shortName}*\n📄 مستند: ${savedGenericDoc.docNumber}\n👤 الطرف: ${savedGenericDoc.partyName}\n💰 الصافي: ${formatMoney(savedGenericDoc.total, savedGenericDoc.currency)}`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[42px] rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4" />
                <span>إرسال واتساب</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
