import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppSettings,
  BranchFilter,
  BranchTransfer,
  Expense,
  Party,
  PermissionSet,
  Product,
  PurchaseInvoice,
  ReturnInvoice,
  RoleId,
  RolePermissionsMap,
  SaleInvoice,
  StoreState,
  Voucher,
} from '../types';
import {
  createEmptyStoreState,
  createSampleStoreState,
  DEFAULT_PERMISSIONS,
  DEFAULT_SETTINGS,
} from '../data/seedData';
import {
  clearRollbackSnapshot,
  loadRollbackSnapshot,
  loadStoreState,
  RollbackSnapshot,
  saveRollbackSnapshot,
  saveStoreState,
} from '../services/db';
import { pullStateFromFirebase, pushStateToFirebase } from '../services/firebaseSync';
import { calculateWeightedAverageCost, computePartyBalancesByCurrency } from '../utils/accounting';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface StoreContextValue {
  state: StoreState;
  isHydrated: boolean;
  isSyncing: boolean;
  syncError: string | null;
  toast: ToastMessage | null;
  rollbackSnapshot: RollbackSnapshot | null;
  activePermissions: PermissionSet;
  notify: (text: string, type?: 'success' | 'error' | 'info') => void;
  setActiveBranch: (branch: BranchFilter) => void;
  toggleTheme: () => void;
  switchRole: (role: RoleId, pinAttempt?: string) => { ok: boolean; error?: string };
  updatePermissions: (role: RoleId, patch: Partial<PermissionSet>) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  addProduct: (product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateProduct: (id: string, patch: Partial<Product>) => void;
  deleteProduct: (id: string) => void;
  createSaleInvoice: (
    payload: Omit<SaleInvoice, 'id' | 'invoiceNumber' | 'createdByRole'>,
  ) => { ok: boolean; invoice?: SaleInvoice; error?: string };
  deleteSaleInvoice: (id: string) => { ok: boolean; error?: string };
  createPurchaseInvoice: (
    payload: Omit<PurchaseInvoice, 'id' | 'invoiceNumber' | 'createdByRole'>,
  ) => { ok: boolean; invoice?: PurchaseInvoice; error?: string };
  deletePurchaseInvoice: (id: string) => { ok: boolean; error?: string };
  createReturnInvoice: (
    payload: Omit<ReturnInvoice, 'id' | 'returnNumber' | 'createdByRole'>,
  ) => { ok: boolean; returnInvoice?: ReturnInvoice; error?: string };
  deleteReturnInvoice: (id: string) => { ok: boolean; error?: string };
  createBranchTransfer: (
    payload: Omit<BranchTransfer, 'id' | 'transferNumber' | 'createdByRole'>,
  ) => { ok: boolean; transfer?: BranchTransfer; error?: string };
  markTransferReceived: (id: string) => { ok: boolean; error?: string };
  deleteBranchTransfer: (id: string) => { ok: boolean; error?: string };
  addParty: (party: Omit<Party, 'id' | 'createdAt'>) => Party;
  updateParty: (id: string, patch: Partial<Party>) => void;
  deleteParty: (id: string) => void;
  addVoucher: (voucher: Omit<Voucher, 'id' | 'voucherNumber' | 'createdByRole'>) => Voucher;
  addExpense: (expense: Omit<Expense, 'id' | 'createdByRole'>) => Expense;
  deleteExpense: (id: string) => void;
  clearDemoData: () => void;
  restoreDemoData: () => void;
  importFullState: (imported: StoreState) => void;
  commitSqliteImport: (nextState: StoreState, sourceFileName: string) => Promise<void>;
  rollbackLastImport: () => Promise<void>;
  syncPushToCloud: () => Promise<void>;
  syncPullFromCloud: () => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function hydrateSafeState(raw: StoreState): StoreState {
  const fallback = createSampleStoreState();
  const openingByBranch = raw.settings?.openingCashByBranch || DEFAULT_SETTINGS.openingCashByBranch;
  return {
    ...fallback,
    ...raw,
    returns: Array.isArray(raw.returns) ? raw.returns : [],
    transfers: Array.isArray(raw.transfers) ? raw.transfers : [],
    permissions: {
      ...DEFAULT_PERMISSIONS,
      ...(raw.permissions || {}),
    },
    settings: {
      ...DEFAULT_SETTINGS,
      ...raw.settings,
      defaultExchangeRate: raw.settings?.defaultExchangeRate ?? DEFAULT_SETTINGS.defaultExchangeRate,
      openingCashByBranch: openingByBranch,
      openingCashByBranchAndCurrency: raw.settings?.openingCashByBranchAndCurrency || {
        ibb: { YER: openingByBranch.ibb || 0, USD: 0 },
        qaida: { YER: openingByBranch.qaida || 0, USD: 0 },
      },
    },
  };
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<StoreState>(() => createSampleStoreState());
  const [isHydrated, setIsHydrated] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [rollbackSnapshot, setRollbackSnapshot] = useState<RollbackSnapshot | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((text: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ id: Date.now(), type, text });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3600);
  }, []);

  // Load persisted IndexedDB / localStorage state once on mount
  useEffect(() => {
    let mounted = true;
    Promise.all([loadStoreState(), loadRollbackSnapshot()]).then(([saved, snap]) => {
      if (!mounted) return;
      if (saved && saved.settings && Array.isArray(saved.products)) {
        setState(hydrateSafeState(saved));
      }
      if (snap) {
        setRollbackSnapshot(snap);
      }
      setIsHydrated(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Sync HTML dark class with state.settings.theme
  useEffect(() => {
    const root = document.documentElement;
    if (state.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.settings.theme]);

  // Persist to IndexedDB immediately whenever state changes (after hydration)
  useEffect(() => {
    if (!isHydrated) return;
    saveStoreState(state);
  }, [state, isHydrated]);

  const mutateState = useCallback((updater: (prev: StoreState) => StoreState) => {
    setState((prev) => {
      const next = updater(prev);
      return {
        ...next,
        lastModifiedAt: new Date().toISOString(),
      };
    });
  }, []);

  const activePermissions = useMemo<PermissionSet>(() => {
    if (state.settings.activeRole === 'owner') {
      return DEFAULT_PERMISSIONS.owner;
    }
    return state.permissions[state.settings.activeRole] ?? DEFAULT_PERMISSIONS.sales;
  }, [state.permissions, state.settings.activeRole]);

  const setActiveBranch = useCallback(
    (branch: BranchFilter) => {
      mutateState((prev) => ({
        ...prev,
        settings: { ...prev.settings, activeBranch: branch },
      }));
    },
    [mutateState],
  );

  const toggleTheme = useCallback(() => {
    mutateState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: prev.settings.theme === 'dark' ? 'light' : 'dark',
      },
    }));
  }, [mutateState]);

  const switchRole = useCallback(
    (role: RoleId, pinAttempt?: string): { ok: boolean; error?: string } => {
      const requiredPin = state.settings.rolePins[role] || '';
      if (requiredPin && pinAttempt !== requiredPin) {
        return { ok: false, error: 'رمز المرور (PIN) غير صحيح لهذا الدور.' };
      }
      mutateState((prev) => ({
        ...prev,
        settings: { ...prev.settings, activeRole: role },
      }));
      notify(
        `تم التبديل إلى صلاحية: ${role === 'owner' ? 'المالك' : role === 'manager' ? 'المدير' : 'موظف المبيعات'}`,
      );
      return { ok: true };
    },
    [mutateState, notify, state.settings.rolePins],
  );

  const updatePermissions = useCallback(
    (role: RoleId, patch: Partial<PermissionSet>) => {
      if (role === 'owner') return;
      mutateState((prev) => ({
        ...prev,
        permissions: {
          ...prev.permissions,
          [role]: {
            ...prev.permissions[role],
            ...patch,
          },
        } as RolePermissionsMap,
      }));
      notify('تم تحديث الصلاحيات بنجاح.');
    },
    [mutateState, notify],
  );

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      mutateState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...patch,
        },
      }));
    },
    [mutateState],
  );

  const addProduct = useCallback(
    (product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>) => {
      const now = new Date().toISOString();
      const newProduct: Product = {
        ...product,
        id: genId('prd'),
        createdAt: now,
        updatedAt: now,
      };
      mutateState((prev) => ({
        ...prev,
        products: [newProduct, ...prev.products],
      }));
      notify(`تمت إضافة الصنف "${product.name}" بنجاح.`);
    },
    [mutateState, notify],
  );

  const updateProduct = useCallback(
    (id: string, patch: Partial<Product>) => {
      mutateState((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p,
        ),
      }));
      notify('تم تحديث بيانات الصنف.');
    },
    [mutateState, notify],
  );

  const deleteProduct = useCallback(
    (id: string) => {
      mutateState((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== id),
      }));
      notify('تم حذف الصنف من المخزون.', 'info');
    },
    [mutateState, notify],
  );

  const createSaleInvoice = useCallback(
    (
      payload: Omit<SaleInvoice, 'id' | 'invoiceNumber' | 'createdByRole'>,
    ): { ok: boolean; invoice?: SaleInvoice; error?: string } => {
      if (payload.paymentMethod === 'credit' && !activePermissions.allowCreditSales) {
        return { ok: false, error: 'صلاحيتك الحالية لا تسمح بالبيع الآجل.' };
      }

      if (payload.paymentMethod === 'credit' && !payload.customerId) {
        return { ok: false, error: 'يرجى اختيار العميل عند البيع الآجل.' };
      }

      if (payload.paymentMethod === 'credit' && payload.customerId) {
        const customer = state.parties.find((p) => p.id === payload.customerId);
        if (customer && customer.creditLimit > 0) {
          const dual = computePartyBalancesByCurrency(
            customer,
            state.sales,
            state.purchases,
            state.vouchers,
            state.returns,
          );
          const rate = state.settings.defaultExchangeRate || 535;
          const currentEquivYer = dual.YER.currentBalance + dual.USD.currentBalance * rate;
          const addedEquivYer =
            payload.remainingAmount * ((payload.currency || 'YER') === 'USD' ? rate : 1);
          const projected = currentEquivYer + addedEquivYer;
          if (projected > customer.creditLimit) {
            return {
              ok: false,
              error: `تجاوز سقف الدين المحدد للعميل (${customer.creditLimit.toLocaleString('en-US')} ر.ي). الرصيد المتوقع يعادل: ${Math.round(projected).toLocaleString('en-US')} ر.ي`,
            };
          }
        }
      }

      const nextNum = 1001 + state.sales.length;
      const invoice: SaleInvoice = {
        ...payload,
        currency: payload.currency || 'YER',
        id: genId('sal'),
        invoiceNumber: `INV-${nextNum}`,
        createdByRole: state.settings.activeRole,
      };

      mutateState((prev) => {
        const updatedProducts = prev.products.map((prod) => {
          const soldLines = invoice.items.filter((it) => it.productId === prod.id);
          if (soldLines.length === 0) return prod;
          const totalDeductBase = soldLines.reduce(
            (sum, it) => sum + (it.baseQuantity ?? it.quantity * (it.conversionFactor || 1)),
            0,
          );
          const currentBranchStock = prod.stockByBranch[invoice.branchId] || 0;
          return {
            ...prod,
            stockByBranch: {
              ...prod.stockByBranch,
              [invoice.branchId]: Math.max(0, currentBranchStock - totalDeductBase),
            },
            updatedAt: new Date().toISOString(),
          };
        });

        return {
          ...prev,
          products: updatedProducts,
          sales: [invoice, ...prev.sales],
        };
      });

      notify(`تم حفظ الفاتورة ${invoice.invoiceNumber} وخصم المخزون.`);
      return { ok: true, invoice };
    },
    [
      activePermissions.allowCreditSales,
      mutateState,
      notify,
      state.parties,
      state.purchases,
      state.returns,
      state.sales,
      state.settings.activeRole,
      state.settings.defaultExchangeRate,
      state.vouchers,
    ],
  );

  const deleteSaleInvoice = useCallback(
    (id: string): { ok: boolean; error?: string } => {
      if (!activePermissions.deleteInvoices) {
        return { ok: false, error: 'لا تملك صلاحية حذف الفواتير.' };
      }
      const target = state.sales.find((s) => s.id === id);
      if (!target) return { ok: false, error: 'الفاتورة غير موجودة.' };

      mutateState((prev) => {
        const restoredProducts = prev.products.map((prod) => {
          const lines = target.items.filter((it) => it.productId === prod.id);
          if (lines.length === 0) return prod;
          const totalRestoreBase = lines.reduce(
            (sum, it) => sum + (it.baseQuantity ?? it.quantity * (it.conversionFactor || 1)),
            0,
          );
          return {
            ...prod,
            stockByBranch: {
              ...prod.stockByBranch,
              [target.branchId]: (prod.stockByBranch[target.branchId] || 0) + totalRestoreBase,
            },
            updatedAt: new Date().toISOString(),
          };
        });

        return {
          ...prev,
          products: restoredProducts,
          sales: prev.sales.filter((s) => s.id !== id),
        };
      });

      notify(`تم إلغاء الفاتورة ${target.invoiceNumber} وإرجاع الكميات للمخزون.`, 'info');
      return { ok: true };
    },
    [activePermissions.deleteInvoices, mutateState, notify, state.sales],
  );

  const createPurchaseInvoice = useCallback(
    (
      payload: Omit<PurchaseInvoice, 'id' | 'invoiceNumber' | 'createdByRole'>,
    ): { ok: boolean; invoice?: PurchaseInvoice; error?: string } => {
      if (!activePermissions.manageInventoryAndPurchases) {
        return { ok: false, error: 'لا تملك صلاحية تسجيل فواتير المشتريات.' };
      }
      const nextNum = 2001 + state.purchases.length;
      const invoice: PurchaseInvoice = {
        ...payload,
        currency: payload.currency || 'YER',
        id: genId('pur'),
        invoiceNumber: `PUR-${nextNum}`,
        createdByRole: state.settings.activeRole,
      };

      mutateState((prev) => {
        const updatedProducts = prev.products.map((prod) => {
          const purchasedLines = invoice.items.filter((it) => it.productId === prod.id);
          if (purchasedLines.length === 0) return prod;

          let totalCurrentStock = (prod.stockByBranch.ibb || 0) + (prod.stockByBranch.qaida || 0);
          let currentCost = prod.costPrice;
          let addedBaseSum = 0;

          purchasedLines.forEach((line) => {
            const factor = line.conversionFactor || 1;
            const baseQty = line.baseQuantity ?? line.quantity * factor;
            const unitCostPerBase = line.unitCost / factor;
            currentCost = calculateWeightedAverageCost(
              totalCurrentStock,
              currentCost,
              baseQty,
              unitCostPerBase,
            );
            totalCurrentStock += baseQty;
            addedBaseSum += baseQty;
          });

          return {
            ...prod,
            costPrice: currentCost,
            majorCostPrice:
              prod.conversionFactor && prod.conversionFactor > 1
                ? Math.round(currentCost * prod.conversionFactor)
                : prod.majorCostPrice,
            stockByBranch: {
              ...prod.stockByBranch,
              [invoice.branchId]: (prod.stockByBranch[invoice.branchId] || 0) + addedBaseSum,
            },
            updatedAt: new Date().toISOString(),
          };
        });

        return {
          ...prev,
          products: updatedProducts,
          purchases: [invoice, ...prev.purchases],
        };
      });

      notify(`تم تسجيل فاتورة المشتريات ${invoice.invoiceNumber} وتحديث متوسط التكلفة.`);
      return { ok: true, invoice };
    },
    [activePermissions.manageInventoryAndPurchases, mutateState, notify, state.purchases.length, state.settings.activeRole],
  );

  const deletePurchaseInvoice = useCallback(
    (id: string): { ok: boolean; error?: string } => {
      if (!activePermissions.deleteInvoices) {
        return { ok: false, error: 'لا تملك صلاحية حذف الفواتير.' };
      }
      const target = state.purchases.find((p) => p.id === id);
      if (!target) return { ok: false, error: 'الفاتورة غير موجودة.' };

      mutateState((prev) => {
        const updatedProducts = prev.products.map((prod) => {
          const lines = target.items.filter((it) => it.productId === prod.id);
          if (lines.length === 0) return prod;
          const totalDeductBase = lines.reduce(
            (sum, it) => sum + (it.baseQuantity ?? it.quantity * (it.conversionFactor || 1)),
            0,
          );
          return {
            ...prod,
            stockByBranch: {
              ...prod.stockByBranch,
              [target.branchId]: Math.max(0, (prod.stockByBranch[target.branchId] || 0) - totalDeductBase),
            },
            updatedAt: new Date().toISOString(),
          };
        });
        return {
          ...prev,
          products: updatedProducts,
          purchases: prev.purchases.filter((p) => p.id !== id),
        };
      });
      notify(`تم حذف فاتورة المشتريات ${target.invoiceNumber}.`, 'info');
      return { ok: true };
    },
    [activePermissions.deleteInvoices, mutateState, notify, state.purchases],
  );

  const createReturnInvoice = useCallback(
    (
      payload: Omit<ReturnInvoice, 'id' | 'returnNumber' | 'createdByRole'>,
    ): { ok: boolean; returnInvoice?: ReturnInvoice; error?: string } => {
      if (payload.paymentMethod === 'credit' && !payload.partyId) {
        return { ok: false, error: 'يرجى تحديد العميل أو المورد للمردود الآجل.' };
      }

      if (payload.type === 'purchase_return') {
        for (const it of payload.items) {
          const prod = state.products.find((p) => p.id === it.productId);
          const avail = prod?.stockByBranch[payload.branchId] || 0;
          if (it.baseQuantity > avail) {
            return {
              ok: false,
              error: `الرصيد المتاح للصنف "${it.productName}" في الفرع لا يكفي لرد هذه الكمية.`,
            };
          }
        }
      }

      const prefix = payload.type === 'sales_return' ? 'RET-S' : 'RET-P';
      const nextNum = 101 + (state.returns?.length || 0);
      const created: ReturnInvoice = {
        ...payload,
        id: genId('ret'),
        returnNumber: `${prefix}-${nextNum}`,
        createdByRole: state.settings.activeRole,
      };

      mutateState((prev) => {
        const updatedProducts = prev.products.map((prod) => {
          const lines = created.items.filter((it) => it.productId === prod.id);
          if (lines.length === 0) return prod;
          const deltaBase = lines.reduce((sum, it) => sum + it.baseQuantity, 0);
          const currentStock = prod.stockByBranch[created.branchId] || 0;
          const nextStock =
            created.type === 'sales_return'
              ? currentStock + deltaBase
              : Math.max(0, currentStock - deltaBase);
          return {
            ...prod,
            stockByBranch: {
              ...prod.stockByBranch,
              [created.branchId]: nextStock,
            },
            updatedAt: new Date().toISOString(),
          };
        });

        return {
          ...prev,
          products: updatedProducts,
          returns: [created, ...(prev.returns || [])],
        };
      });

      notify(
        `تم تسجيل ${created.type === 'sales_return' ? 'مردود مبيعات' : 'مردود مشتريات'} (${created.returnNumber}).`,
      );
      return { ok: true, returnInvoice: created };
    },
    [mutateState, notify, state.products, state.returns, state.settings.activeRole],
  );

  const deleteReturnInvoice = useCallback(
    (id: string): { ok: boolean; error?: string } => {
      if (!activePermissions.deleteInvoices) {
        return { ok: false, error: 'لا تملك صلاحية حذف سندات المردودات.' };
      }
      const target = (state.returns || []).find((r) => r.id === id);
      if (!target) return { ok: false, error: 'المردود غير موجود.' };

      mutateState((prev) => {
        const updatedProducts = prev.products.map((prod) => {
          const lines = target.items.filter((it) => it.productId === prod.id);
          if (lines.length === 0) return prod;
          const deltaBase = lines.reduce((sum, it) => sum + it.baseQuantity, 0);
          const cur = prod.stockByBranch[target.branchId] || 0;
          const nextStock =
            target.type === 'sales_return' ? Math.max(0, cur - deltaBase) : cur + deltaBase;
          return {
            ...prod,
            stockByBranch: {
              ...prod.stockByBranch,
              [target.branchId]: nextStock,
            },
            updatedAt: new Date().toISOString(),
          };
        });

        return {
          ...prev,
          products: updatedProducts,
          returns: (prev.returns || []).filter((r) => r.id !== id),
        };
      });

      notify(`تم حذف المردود ${target.returnNumber} وعكس أثره المخزني.`, 'info');
      return { ok: true };
    },
    [activePermissions.deleteInvoices, mutateState, notify, state.returns],
  );

  const createBranchTransfer = useCallback(
    (
      payload: Omit<BranchTransfer, 'id' | 'transferNumber' | 'createdByRole'>,
    ): { ok: boolean; transfer?: BranchTransfer; error?: string } => {
      if (!activePermissions.manageInventoryAndPurchases) {
        return { ok: false, error: 'لا تملك صلاحية التحويل المخزني بين الفروع.' };
      }
      if (payload.fromBranch === payload.toBranch) {
        return { ok: false, error: 'لا يمكن التحويل إلى نفس الفرع.' };
      }
      if (payload.items.length === 0) {
        return { ok: false, error: 'أضف صنفاً واحداً على الأقل للتحويل.' };
      }

      for (const line of payload.items) {
        const prod = state.products.find((p) => p.id === line.productId);
        const avail = prod?.stockByBranch[payload.fromBranch] || 0;
        if (line.baseQuantity > avail) {
          return {
            ok: false,
            error: `الرصيد المتاح في الفرع المرسل للصنف "${line.productName}" هو ${avail} ${prod?.unit || ''} فقط.`,
          };
        }
      }

      const nextNum = 5001 + (state.transfers?.length || 0);
      const transfer: BranchTransfer = {
        ...payload,
        id: genId('trn'),
        transferNumber: `TRN-${nextNum}`,
        receivedAt: payload.status === 'received' ? new Date().toISOString() : undefined,
        createdByRole: state.settings.activeRole,
      };

      mutateState((prev) => {
        const updatedProducts = prev.products.map((prod) => {
          const lines = transfer.items.filter((it) => it.productId === prod.id);
          if (lines.length === 0) return prod;
          const totalBase = lines.reduce((sum, it) => sum + it.baseQuantity, 0);
          const fromStock = Math.max(0, (prod.stockByBranch[transfer.fromBranch] || 0) - totalBase);
          const toStock =
            transfer.status === 'received'
              ? (prod.stockByBranch[transfer.toBranch] || 0) + totalBase
              : prod.stockByBranch[transfer.toBranch] || 0;
          return {
            ...prod,
            stockByBranch: {
              ...prod.stockByBranch,
              [transfer.fromBranch]: fromStock,
              [transfer.toBranch]: toStock,
            },
            updatedAt: new Date().toISOString(),
          };
        });

        return {
          ...prev,
          products: updatedProducts,
          transfers: [transfer, ...(prev.transfers || [])],
        };
      });

      notify(
        `تم إصدار سند التحويل ${transfer.transferNumber} (${transfer.status === 'received' ? 'وتحديث مخزون الفرعين' : 'قيد النقل'}).`,
      );
      return { ok: true, transfer };
    },
    [
      activePermissions.manageInventoryAndPurchases,
      mutateState,
      notify,
      state.products,
      state.settings.activeRole,
      state.transfers,
    ],
  );

  const markTransferReceived = useCallback(
    (id: string): { ok: boolean; error?: string } => {
      const target = (state.transfers || []).find((t) => t.id === id);
      if (!target) return { ok: false, error: 'سند التحويل غير موجود.' };
      if (target.status === 'received') return { ok: false, error: 'تم تأكيد استلام هذا التحويل مسبقاً.' };

      const now = new Date().toISOString();
      mutateState((prev) => {
        const updatedProducts = prev.products.map((prod) => {
          const lines = target.items.filter((it) => it.productId === prod.id);
          if (lines.length === 0) return prod;
          const totalBase = lines.reduce((sum, it) => sum + it.baseQuantity, 0);
          return {
            ...prod,
            stockByBranch: {
              ...prod.stockByBranch,
              [target.toBranch]: (prod.stockByBranch[target.toBranch] || 0) + totalBase,
            },
            updatedAt: now,
          };
        });

        return {
          ...prev,
          products: updatedProducts,
          transfers: (prev.transfers || []).map((t) =>
            t.id === id ? { ...t, status: 'received', receivedAt: now } : t,
          ),
        };
      });

      notify(`تم تأكيد استلام البضاعة (${target.transferNumber}) وإضافتها لمخزون الفرع المستلم.`);
      return { ok: true };
    },
    [mutateState, notify, state.transfers],
  );

  const deleteBranchTransfer = useCallback(
    (id: string): { ok: boolean; error?: string } => {
      if (!activePermissions.deleteInvoices) {
        return { ok: false, error: 'لا تملك صلاحية إلغاء سندات التحويل.' };
      }
      const target = (state.transfers || []).find((t) => t.id === id);
      if (!target) return { ok: false, error: 'سند التحويل غير موجود.' };

      mutateState((prev) => {
        const updatedProducts = prev.products.map((prod) => {
          const lines = target.items.filter((it) => it.productId === prod.id);
          if (lines.length === 0) return prod;
          const totalBase = lines.reduce((sum, it) => sum + it.baseQuantity, 0);
          return {
            ...prod,
            stockByBranch: {
              ...prod.stockByBranch,
              [target.fromBranch]: (prod.stockByBranch[target.fromBranch] || 0) + totalBase,
              [target.toBranch]:
                target.status === 'received'
                  ? Math.max(0, (prod.stockByBranch[target.toBranch] || 0) - totalBase)
                  : prod.stockByBranch[target.toBranch] || 0,
            },
            updatedAt: new Date().toISOString(),
          };
        });
        return {
          ...prev,
          products: updatedProducts,
          transfers: (prev.transfers || []).filter((t) => t.id !== id),
        };
      });
      notify(`تم إلغاء التحويل ${target.transferNumber} وعكس الكميات.`, 'info');
      return { ok: true };
    },
    [activePermissions.deleteInvoices, mutateState, notify, state.transfers],
  );

  const addParty = useCallback(
    (party: Omit<Party, 'id' | 'createdAt'>): Party => {
      const created: Party = {
        ...party,
        id: genId(party.type === 'customer' ? 'cus' : 'sup'),
        createdAt: new Date().toISOString(),
      };
      mutateState((prev) => ({
        ...prev,
        parties: [created, ...prev.parties],
      }));
      notify(`تمت إضافة ${party.type === 'customer' ? 'العميل' : 'المورد'} "${party.name}".`);
      return created;
    },
    [mutateState, notify],
  );

  const updateParty = useCallback(
    (id: string, patch: Partial<Party>) => {
      mutateState((prev) => ({
        ...prev,
        parties: prev.parties.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      }));
      notify('تم تحديث بيانات الحساب.');
    },
    [mutateState, notify],
  );

  const deleteParty = useCallback(
    (id: string) => {
      mutateState((prev) => ({
        ...prev,
        parties: prev.parties.filter((p) => p.id !== id),
      }));
      notify('تم حذف البطاقة.', 'info');
    },
    [mutateState, notify],
  );

  const addVoucher = useCallback(
    (voucher: Omit<Voucher, 'id' | 'voucherNumber' | 'createdByRole'>): Voucher => {
      const prefix = voucher.type === 'receipt' ? 'RV' : 'PV';
      const num = (voucher.type === 'receipt' ? 3001 : 4001) + state.vouchers.length;
      const created: Voucher = {
        ...voucher,
        currency: voucher.currency || 'YER',
        id: genId('vch'),
        voucherNumber: `${prefix}-${num}`,
        createdByRole: state.settings.activeRole,
      };
      mutateState((prev) => ({
        ...prev,
        vouchers: [created, ...prev.vouchers],
      }));
      notify(
        `تم تسجيل ${voucher.type === 'receipt' ? 'سند قبض' : 'سند صرف'} (${created.voucherNumber}).`,
      );
      return created;
    },
    [mutateState, notify, state.settings.activeRole, state.vouchers.length],
  );

  const addExpense = useCallback(
    (expense: Omit<Expense, 'id' | 'createdByRole'>): Expense => {
      const created: Expense = {
        ...expense,
        currency: expense.currency || 'YER',
        id: genId('exp'),
        createdByRole: state.settings.activeRole,
      };
      mutateState((prev) => ({
        ...prev,
        expenses: [created, ...prev.expenses],
      }));
      notify('تم تسجيل المصروف في الصندوق.');
      return created;
    },
    [mutateState, notify, state.settings.activeRole],
  );

  const deleteExpense = useCallback(
    (id: string) => {
      mutateState((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
      }));
      notify('تم حذف المصروف.', 'info');
    },
    [mutateState, notify],
  );

  const clearDemoData = useCallback(() => {
    setState((prev) => createEmptyStoreState(prev.settings, prev.permissions));
    notify('تم مسح جميع البيانات التجريبية بنجاح. يمكنك البدء بإدخال بياناتك الفعلية.', 'info');
  }, [notify]);

  const restoreDemoData = useCallback(() => {
    setState((prev) => createSampleStoreState(prev.settings));
    notify('تمت استعادة البيانات التجريبية الواقعية.');
  }, [notify]);

  const importFullState = useCallback(
    (imported: StoreState) => {
      setState(hydrateSafeState({ ...imported, lastModifiedAt: new Date().toISOString() }));
      notify('تم استيراد النسخة الاحتياطية بنجاح.');
    },
    [notify],
  );

  const commitSqliteImport = useCallback(
    async (nextState: StoreState, sourceFileName: string) => {
      const snapshot: RollbackSnapshot = {
        savedAt: new Date().toISOString(),
        sourceFileName,
        previousState: state,
      };
      await saveRollbackSnapshot(snapshot);
      setRollbackSnapshot(snapshot);
      setState(hydrateSafeState(nextState));
      notify('تم حفظ نسخة احتياطية تلقائية واعتماد توريد بيانات SQLite بنجاح.');
    },
    [notify, state],
  );

  const rollbackLastImport = useCallback(async () => {
    if (!rollbackSnapshot) {
      notify('لا توجد نقطة استعادة متاحة للتراجع.', 'info');
      return;
    }
    setState(
      hydrateSafeState({
        ...rollbackSnapshot.previousState,
        lastModifiedAt: new Date().toISOString(),
      }),
    );
    await clearRollbackSnapshot();
    setRollbackSnapshot(null);
    notify('تم التراجع عن آخر استيراد واستعادة البيانات السابقة بالكامل.', 'info');
  }, [notify, rollbackSnapshot]);

  const syncPushToCloud = useCallback(async () => {
    setIsSyncing(true);
    setSyncError(null);
    try {
      const syncedAt = await pushStateToFirebase(state.settings.firebase, state);
      mutateState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          firebase: {
            ...prev.settings.firebase,
            lastSyncedAt: syncedAt,
          },
        },
      }));
      notify('تم رفع البيانات ومزامنتها مع سحابة Firebase بنجاح.');
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'فشل الاتصال بسحابة Firebase.';
      setSyncError(msg);
      notify(msg, 'error');
    } finally {
      setIsSyncing(false);
    }
  }, [mutateState, notify, state]);

  const syncPullFromCloud = useCallback(async () => {
    setIsSyncing(true);
    setSyncError(null);
    try {
      const cloudState = await pullStateFromFirebase(state.settings.firebase);
      if (!cloudState) {
        notify('لا توجد نسخة محفوظة في السحابة بعد.', 'info');
      } else {
        setState((prev) =>
          hydrateSafeState({
            ...cloudState,
            settings: {
              ...cloudState.settings,
              firebase: {
                ...prev.settings.firebase,
                lastSyncedAt: new Date().toISOString(),
              },
            },
          }),
        );
        notify('تم سحب أحدث البيانات من سحابة Firebase بنجاح.');
      }
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'فشل سحب البيانات من Firebase.';
      setSyncError(msg);
      notify(msg, 'error');
    } finally {
      setIsSyncing(false);
    }
  }, [notify, state.settings.firebase]);

  const value: StoreContextValue = {
    state,
    isHydrated,
    isSyncing,
    syncError,
    toast,
    rollbackSnapshot,
    activePermissions,
    notify,
    setActiveBranch,
    toggleTheme,
    switchRole,
    updatePermissions,
    updateSettings,
    addProduct,
    updateProduct,
    deleteProduct,
    createSaleInvoice,
    deleteSaleInvoice,
    createPurchaseInvoice,
    deletePurchaseInvoice,
    createReturnInvoice,
    deleteReturnInvoice,
    createBranchTransfer,
    markTransferReceived,
    deleteBranchTransfer,
    addParty,
    updateParty,
    deleteParty,
    addVoucher,
    addExpense,
    deleteExpense,
    clearDemoData,
    restoreDemoData,
    importFullState,
    commitSqliteImport,
    rollbackLastImport,
    syncPushToCloud,
    syncPullFromCloud,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used inside StoreProvider');
  }
  return ctx;
}
