export type BranchId = 'ibb' | 'qaida';
export type BranchFilter = BranchId | 'all';
export type CurrencyCode = 'YER' | 'USD';

export type ProductUnit = 'ربطة' | 'كرتون' | 'شدة' | 'حبة' | 'كيلو' | 'باكت' | 'بندل' | 'كيس';

export type ProductCategory =
  | 'أكياس بلاستيك'
  | 'سفرة ومفارش'
  | 'أطباق فوم'
  | 'أكواب ورقية وبلاستيك'
  | 'مستلزمات مطاعم وتغليف'
  | 'رولات وتغليف حراري'
  | string;

export interface Product {
  id: string;
  name: string;
  code: string;
  barcode: string;
  category: ProductCategory;
  groupName?: string;
  /** الوحدة الصغرى الأساسية (يُخزن الرصيد بها دائماً) */
  unit: ProductUnit;
  costPrice: number;
  wholesalePrice: number;
  retailPrice: number;
  /** الوحدة الكبرى الاختيارية ومعامل التحويل إلى الوحدة الأساسية */
  majorUnit?: ProductUnit;
  conversionFactor?: number;
  majorCostPrice?: number;
  majorWholesalePrice?: number;
  majorRetailPrice?: number;
  minStock: number;
  /** الكمية الحالية في كل فرع بالوحدة الصغرى الأساسية */
  stockByBranch: Record<BranchId, number>;
  createdAt: string;
  updatedAt: string;
}

export type PriceTier = 'wholesale' | 'retail';
export type PaymentMethod = 'cash' | 'credit';

export interface InvoiceItem {
  productId: string;
  productName: string;
  /** الوحدة المختارة في السطر */
  unit: ProductUnit;
  unitType?: 'base' | 'major';
  conversionFactor?: number;
  quantity: number;
  /** الكمية المكافئة بالوحدة الصغرى الأساسية */
  baseQuantity?: number;
  unitPrice: number;
  costPrice: number;
  total: number;
  profit: number;
}

export interface SaleInvoice {
  id: string;
  invoiceNumber: string;
  branchId: BranchId;
  date: string; // ISO string
  customerId: string | null;
  customerName: string;
  priceTier: PriceTier;
  paymentMethod: PaymentMethod;
  currency: CurrencyCode;
  items: InvoiceItem[];
  subtotal: number;
  /** الخصم المسموح به */
  discount: number;
  /** رسوم أخرى / نقل */
  extraCharges?: number;
  exchangeRateUsed?: number;
  total: number;
  paidAmount: number;
  remainingAmount: number;
  totalCost: number;
  netProfit: number;
  notes?: string;
  createdByRole: RoleId;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  unit: ProductUnit;
  unitType?: 'base' | 'major';
  conversionFactor?: number;
  quantity: number;
  baseQuantity?: number;
  unitCost: number;
  total: number;
}

export interface PurchaseInvoice {
  id: string;
  invoiceNumber: string;
  branchId: BranchId;
  date: string;
  supplierId: string | null;
  supplierName: string;
  paymentMethod: PaymentMethod;
  currency: CurrencyCode;
  items: PurchaseItem[];
  subtotal?: number;
  /** الخصم المكتسب */
  discount?: number;
  /** رسوم أخرى / نقل */
  extraCharges?: number;
  exchangeRateUsed?: number;
  total: number;
  paidAmount: number;
  remainingAmount: number;
  notes?: string;
  createdByRole: RoleId;
}

export type ReturnType = 'sales_return' | 'purchase_return';

export interface ReturnLineItem {
  productId: string;
  productName: string;
  unit: ProductUnit;
  unitType: 'base' | 'major';
  conversionFactor: number;
  quantity: number;
  baseQuantity: number;
  unitPrice: number;
  costPrice: number;
  total: number;
}

export interface ReturnInvoice {
  id: string;
  returnNumber: string;
  type: ReturnType;
  branchId: BranchId;
  date: string;
  originalInvoiceId?: string;
  originalInvoiceNumber?: string;
  partyId: string | null;
  partyName: string;
  paymentMethod: PaymentMethod;
  currency: CurrencyCode;
  items: ReturnLineItem[];
  subtotal: number;
  discount: number;
  total: number;
  totalCost: number;
  /** عكس صافي الربح (للمردودات) */
  profitImpact: number;
  notes?: string;
  createdByRole: RoleId;
}

export type TransferStatus = 'in_transit' | 'received';

export interface TransferLineItem {
  productId: string;
  productName: string;
  unit: ProductUnit;
  unitType: 'base' | 'major';
  conversionFactor: number;
  quantity: number;
  baseQuantity: number;
}

export interface BranchTransfer {
  id: string;
  transferNumber: string;
  fromBranch: BranchId;
  toBranch: BranchId;
  date: string;
  driverName: string;
  status: TransferStatus;
  items: TransferLineItem[];
  notes?: string;
  receivedAt?: string;
  createdByRole: RoleId;
}

export type PartyType = 'customer' | 'supplier';

export interface Party {
  id: string;
  type: PartyType;
  name: string;
  phone: string;
  branchId: BranchId;
  address?: string;
  currency?: CurrencyCode;
  openingBalance: number;
  openingBalanceByCurrency?: Record<CurrencyCode, number>;
  creditLimit: number; // primarily for customers (YER)
  notes?: string;
  createdAt: string;
}

export type VoucherType = 'receipt' | 'payment'; // سند قبض / سند صرف

export interface Voucher {
  id: string;
  voucherNumber: string;
  type: VoucherType;
  branchId: BranchId;
  partyId: string;
  partyName: string;
  partyType: PartyType;
  /** العملة الفعلية المدفوعة/المقبوضة في الصندوق */
  currency: CurrencyCode;
  amount: number;
  /** عملة الحساب المسدَّد (عند اختلاف العملات) */
  targetAccountCurrency?: CurrencyCode;
  exchangeRateUsed?: number;
  settledAmountInTargetCurrency?: number;
  /** فروق بيع وشراء العملات الناتجة عن اختلاف سعر الصرف عن السعر الافتراضي */
  exchangeDifference?: number;
  /** الخصم المسموح به (في قبض العميل) أو الخصم المكتسب (في صرف المورد) */
  discountAmount?: number;
  date: string;
  note: string;
  createdByRole: RoleId;
}

export type ExpenseCategory = 'إيجار' | 'نقل وشحن' | 'رواتب وأجور' | 'كهرباء ومولد' | 'نثريات وصيانة';

export interface Expense {
  id: string;
  branchId: BranchId;
  currency: CurrencyCode;
  category: ExpenseCategory;
  amount: number;
  date: string;
  note: string;
  createdByRole: RoleId;
}

export type RoleId = 'owner' | 'manager' | 'sales';

export interface PermissionSet {
  showCostAndProfit: boolean;
  editPricesDuringSale: boolean;
  deleteInvoices: boolean;
  viewCashBox: boolean;
  allowCreditSales: boolean;
  manageInventoryAndPurchases: boolean;
  manageCreditLimits: boolean;
  manageSettingsAndBackup: boolean;
}

export type RolePermissionsMap = Record<RoleId, PermissionSet>;

export interface FirebaseConfigData {
  enabled: boolean;
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  collectionPrefix: string;
  lastSyncedAt?: string;
}

export interface AppSettings {
  storeName: string;
  currency: string;
  defaultExchangeRate: number; // USD -> YER
  theme: 'light' | 'dark';
  activeBranch: BranchFilter;
  activeRole: RoleId;
  rolePins: Record<RoleId, string>;
  openingCashByBranch: Record<BranchId, number>;
  openingCashByBranchAndCurrency?: Record<BranchId, Record<CurrencyCode, number>>;
  firebase: FirebaseConfigData;
}

export interface StoreState {
  products: Product[];
  sales: SaleInvoice[];
  purchases: PurchaseInvoice[];
  returns: ReturnInvoice[];
  transfers: BranchTransfer[];
  parties: Party[];
  vouchers: Voucher[];
  expenses: Expense[];
  permissions: RolePermissionsMap;
  settings: AppSettings;
  lastModifiedAt: string;
}

export interface AIAnalyticsResult {
  executiveSummary: string;
  reorderRecommendations: Array<{
    productId: string;
    productName: string;
    branchName: string;
    currentStock: number;
    minStock: number;
    dailyVelocity: string;
    suggestedOrderQty: number;
    urgency: string;
    reason: string;
  }>;
  slowMovingActivation: Array<{
    productId: string;
    productName: string;
    branchName: string;
    currentStock: number;
    daysSinceLastSale: number;
    tiedCapital: number;
    suggestedOffer: string;
    actionNote: string;
  }>;
  debtCollectionPriority: Array<{
    partyId: string;
    partyName: string;
    branchName: string;
    phone: string;
    balance: number;
    daysOverdue: number;
    priorityLevel: string;
    collectionAdvice: string;
    whatsappMessage: string;
  }>;
}
