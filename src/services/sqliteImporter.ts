import initSqlJsAsm from 'sql.js/dist/sql-asm.js';
import type { Database, SqlJsStatic } from 'sql.js';
import {
  BranchId,
  ExpenseCategory,
  Party,
  PartyType,
  PaymentMethod,
  Product,
  ProductUnit,
  StoreState,
} from '../types';

export type AccountTrack = 'customer' | 'supplier' | 'cashbox' | 'expense' | 'ambiguous';

export interface TableDiagnostic {
  name: string;
  rowCount: number;
  columns: string[];
  sampleRows: Array<Record<string, unknown>>;
}

export interface ParsedAccount {
  sourceId: string;
  name: string;
  phone: string;
  address: string;
  groupName: string;
  parentName: string;
  ancestryPath: string;
  rawType: string;
  track: AccountTrack;
  classifiedBy: 'tree_keyword' | 'ai' | 'manual' | 'unresolved';
  aiConfidence?: number;
  aiReason?: string;
  currency: 'YER' | 'USD';
  balance: number;
  creditLimit: number;
  warehouseHint: string;
  duplicateMatch?: { kind: 'existing_app' | 'in_file'; existingId?: string; existingName: string };
}

export interface ParsedItem {
  sourceId: string;
  name: string;
  code: string;
  barcode: string;
  groupName: string;
  unit: ProductUnit | '';
  costPrice: number;
  lastPurchaseCost: number;
  wholesalePrice: number;
  retailPrice: number;
  quantity: number;
  minStock: number;
  warehouseHint: string;
  currency: 'YER' | 'USD';
  missingUnit: boolean;
  missingPrice: boolean;
  duplicateMatch?: { kind: 'existing_app' | 'in_file'; existingId?: string; existingName: string };
}

export interface ParsedBillOrTxn {
  sourceId: string;
  reference: string;
  kind: 'sale' | 'purchase' | 'receipt' | 'payment' | 'opening' | 'stock_adjust';
  partySourceId: string;
  partyName: string;
  paymentMethod: PaymentMethod;
  currency: 'YER' | 'USD';
  date: string;
  total: number;
  paidAmount: number;
  warehouseHint: string;
  note: string;
  items: Array<{
    itemSourceId: string;
    itemName: string;
    unit: ProductUnit;
    quantity: number;
    unitPrice: number;
    total: number;
  }>;
}

export interface SqliteAnalysisReport {
  fileName: string;
  fileSizeBytes: number;
  tableDiagnostics: TableDiagnostic[];
  filteredSystemAccounts: string[];
  accounts: ParsedAccount[];
  items: ParsedItem[];
  movements: ParsedBillOrTxn[];
  aiUsed: boolean;
  aiPromotedCount: number;
  aiWarning?: string;
  hasUsdRecords: boolean;
  summaryCounts: {
    customers: number;
    suppliers: number;
    cashboxes: number;
    expenses: number;
    products: number;
    movements: number;
    ambiguous: number;
  };
}

export interface ImporterGlobalOptions {
  targetBranch: 'ibb' | 'qaida' | 'distribute_by_warehouse';
  currencyMode: 'keep_original' | 'convert_to_yer';
  exchangeRate: number;
  defaultUnit: ProductUnit;
  duplicatePolicy: 'merge_balance' | 'update_info_keep_balance' | 'create_new' | 'skip';
  useLastPurchaseCostWhenMissing: boolean;
}

const SYSTEM_TREE_EXACT = [
  'أصول',
  'الأصول',
  'التزامات',
  'الالتزامات',
  'خصوم',
  'الخصوم',
  'حقوق الملكية',
  'رأس المال',
  'الأرباح والخسائر',
  'أرباح وخسائر',
  'المبيعات',
  'مبيعات',
  'المشتريات',
  'مشتريات',
  'تكاليف النشاط',
  'تكلفة النشاط',
  'تكلفة المبيعات',
  'الخصم المسموح به',
  'الخصم المكتسب',
  'بضاعة أول المدة',
  'بضاعة اول المدة',
  'فوارق العملات',
  'فروق العملات',
  'فروق العملة',
  'حسابات ختامية',
  'الحسابات الختامية',
  'المتاجرة',
  'الميزانية',
  'الميزانية العمومية',
  'الإيرادات',
];

const TREE_FOLDER_HEADERS = [
  'العملاء',
  'عملاء',
  'الذمم المدينة',
  'ذمم مدينة',
  'الموردون',
  'الموردين',
  'موردون',
  'الذمم الدائنة',
  'ذمم دائنة',
  'الصناديق',
  'الصناديق والبنوك',
  'البنوك',
  'المصروفات',
  'المصاريف',
  'المصاريف التشغيلية',
  'المصروفات العمومية',
];

const CUSTOMER_KEYWORDS = [
  'بقاله',
  'مغسله',
  'بوفيه',
  'كافيتريا',
  'مطعم',
  'بسطه',
  'ثلاجه',
  'بهارات',
  'حلويات',
  'مقوت',
  'مصنع',
  'الركن',
  'سوبرماركت',
  'مخبز',
  'افران',
  'محل',
  'تموينات',
  'مركز',
  'تاجر',
  'تجاره',
  'عميل',
  'زبون',
];

const SUPPLIER_KEYWORDS = ['مورد', 'توريد', 'وكاله', 'شركه توريد', 'مصنع توريد'];

const CASHBOX_KEYWORDS = ['نقدي', 'صندوق', 'خزينه', 'بنك', 'صراف', 'كاش', 'عهده نقديه'];

const EXPENSE_KEYWORDS = [
  'مصروف',
  'مصاريف',
  'ايجار',
  'كهرباء',
  'ماء',
  'مياه',
  'وجبات',
  'غداء',
  'عشاء',
  'فطور',
  'خرج المحل',
  'صدقه',
  'زكاه',
  'اجور نقل',
  'مواصلات',
  'شحن',
  'رسوم',
  'ضرائب',
  'رواتب',
  'نثريات',
  'صيانه',
  'انترنت',
  'اتصالات',
  'قرطاسيه',
];

const VALID_UNITS: ProductUnit[] = ['حبة', 'باكت', 'بندل', 'شدة', 'كيس', 'كرتون', 'كيلو', 'ربطة'];

function normalizeArabic(text: unknown): string {
  return String(text ?? '')
    .trim()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function normalizeUnit(raw: unknown): ProductUnit | '' {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const direct = VALID_UNITS.find((u) => u === s);
  if (direct) return direct;
  const norm = normalizeArabic(s);
  if (norm.includes('حب') || norm.includes('قطعه') || norm.includes('pcs')) return 'حبة';
  if (norm.includes('باكت') || norm.includes('بكت') || norm.includes('pack')) return 'باكت';
  if (norm.includes('بندل') || norm.includes('bundle')) return 'بندل';
  if (norm.includes('شده') || norm.includes('شد')) return 'شدة';
  if (norm.includes('كيس') || norm.includes('bag')) return 'كيس';
  if (norm.includes('كرتون') || norm.includes('carton') || norm.includes('ctn')) return 'كرتون';
  if (norm.includes('كيلو') || norm.includes('كجم') || norm.includes('kg')) return 'كيلو';
  if (norm.includes('ربط')) return 'ربطة';
  return '';
}

function normalizeCurrency(raw: unknown): 'YER' | 'USD' {
  const s = normalizeArabic(raw);
  if (s.includes('usd') || s.includes('دولار') || s.includes('$') || s === '2') {
    return 'USD';
  }
  return 'YER';
}

function inferBranchFromWarehouse(hint: string): BranchId {
  const norm = normalizeArabic(hint);
  if (norm.includes('قاعده') || norm.includes('qaida') || norm === '2') {
    return 'qaida';
  }
  return 'ibb';
}

function verifySqliteHeader(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 16) return false;
  const bytes = new Uint8Array(buffer, 0, 15);
  let header = '';
  for (let i = 0; i < bytes.length; i++) {
    header += String.fromCharCode(bytes[i]);
  }
  return header === 'SQLite format 3';
}

const CDN_SQL_ASM_URL = 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-asm.js';

type SqlJsInitFn = (config?: Record<string, unknown>) => Promise<SqlJsStatic>;

let cachedSqlEnginePromise: Promise<SqlJsStatic> | null = null;
let cachedEngineMode: 'asm-local' | 'asm-cdn' = 'asm-local';
let cdnScriptLoadPromise: Promise<SqlJsInitFn> | null = null;

function resolveInitFn(mod: unknown): SqlJsInitFn | null {
  if (typeof mod === 'function') {
    return mod as SqlJsInitFn;
  }
  if (
    mod &&
    typeof mod === 'object' &&
    'default' in mod &&
    typeof (mod as { default?: unknown }).default === 'function'
  ) {
    return (mod as { default: SqlJsInitFn }).default;
  }
  return null;
}

function loadSqlAsmFromCdn(): Promise<SqlJsInitFn> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('بيئة المتصفح غير متاحة لتحميل محرك SQLite.'));
  }

  if (typeof window.initSqlJs === 'function') {
    return Promise.resolve(window.initSqlJs);
  }

  if (cdnScriptLoadPromise) {
    return cdnScriptLoadPromise;
  }

  cdnScriptLoadPromise = new Promise<SqlJsInitFn>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${CDN_SQL_ASM_URL}"]`,
    );

    const onReady = () => {
      if (typeof window.initSqlJs === 'function') {
        resolve(window.initSqlJs);
      } else {
        cdnScriptLoadPromise = null;
        reject(new Error('تم تحميل سكربت sql-asm.js الاحتياطي ولكن الدالة initSqlJs غير متوفرة.'));
      }
    };

    const onError = () => {
      cdnScriptLoadPromise = null;
      reject(new Error('تعذر تحميل سكربت sql-asm.js الاحتياطي من الشبكة.'));
    };

    if (existingScript) {
      if (typeof window.initSqlJs === 'function') {
        resolve(window.initSqlJs);
        return;
      }
      existingScript.addEventListener('load', onReady, { once: true });
      existingScript.addEventListener('error', onError, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = CDN_SQL_ASM_URL;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onload = onReady;
    script.onerror = onError;
    document.head.appendChild(script);
  });

  return cdnScriptLoadPromise;
}

async function getSqlEngine(): Promise<SqlJsStatic> {
  if (cachedSqlEnginePromise) {
    return cachedSqlEnginePromise;
  }

  cachedSqlEnginePromise = (async () => {
    // Primary: pure-JS asm build bundled inside sql.js (zero .wasm fetch requests)
    try {
      const localInit = resolveInitFn(initSqlJsAsm);
      if (localInit) {
        const engine = await localInit();
        cachedEngineMode = 'asm-local';
        return engine;
      }
    } catch {
      // Fall through cleanly to CDN pure-JS fallback
    }

    // Fallback: dynamically load sql-asm.js from cdnjs without any WASM request
    const cdnInit = await loadSqlAsmFromCdn();
    const engine = await cdnInit();
    cachedEngineMode = 'asm-cdn';
    return engine;
  })().catch((err) => {
    cachedSqlEnginePromise = null;
    throw err;
  });

  return cachedSqlEnginePromise;
}

export async function verifySqlEngineReady(): Promise<{ mode: 'asm-local' | 'asm-cdn' }> {
  const SQL = await getSqlEngine();
  const db = new SQL.Database();
  try {
    db.run('CREATE TABLE _engine_probe (id INTEGER PRIMARY KEY, label TEXT);');
    db.run("INSERT INTO _engine_probe (id, label) VALUES (1, 'bin-saeed-ok');");
    const stmt = db.prepare('SELECT id, label FROM _engine_probe WHERE id = 1');
    let verified = false;
    if (stmt.step()) {
      const row = stmt.getAsObject() as { id?: number; label?: string };
      verified = Number(row.id) === 1 && row.label === 'bin-saeed-ok';
    }
    stmt.free();
    if (!verified) {
      throw new Error('فشل اختبار الاستعلام التلقائي لمحرك SQLite في الذاكرة.');
    }
    return { mode: cachedEngineMode };
  } finally {
    db.close();
  }
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function getTableColumns(db: Database, tableName: string): string[] {
  const cols: string[] = [];
  const stmt = db.prepare(`PRAGMA table_info(${quoteIdent(tableName)})`);
  while (stmt.step()) {
    const row = stmt.getAsObject() as { name?: string };
    if (row.name) cols.push(row.name);
  }
  stmt.free();
  return cols;
}

function getTableRowCount(db: Database, tableName: string): number {
  const stmt = db.prepare(`SELECT COUNT(*) AS cnt FROM ${quoteIdent(tableName)}`);
  let cnt = 0;
  if (stmt.step()) {
    const row = stmt.getAsObject() as { cnt?: number };
    cnt = Number(row.cnt || 0);
  }
  stmt.free();
  return cnt;
}

function readTableRows(db: Database, tableName: string, limit?: number): Array<Record<string, unknown>> {
  try {
    const sql = limit
      ? `SELECT * FROM ${quoteIdent(tableName)} LIMIT ${limit}`
      : `SELECT * FROM ${quoteIdent(tableName)}`;
    const stmt = db.prepare(sql);
    const rows: Array<Record<string, unknown>> = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as Record<string, unknown>);
    }
    stmt.free();
    return rows;
  } catch {
    return [];
  }
}

function pickField(
  row: Record<string, unknown>,
  columns: string[],
  candidates: string[],
  fallback: unknown = '',
): unknown {
  for (const cand of candidates) {
    if (cand in row && row[cand] !== null && row[cand] !== undefined && row[cand] !== '') {
      return row[cand];
    }
    const caseInsensitive = columns.find((c) => c.toLowerCase() === cand.toLowerCase());
    if (
      caseInsensitive &&
      row[caseInsensitive] !== null &&
      row[caseInsensitive] !== undefined &&
      row[caseInsensitive] !== ''
    ) {
      return row[caseInsensitive];
    }
  }
  return fallback;
}

function stage1IsSystemAccount(
  name: string,
  row: Record<string, unknown>,
  columns: string[],
  parentIdsWithChildren: Set<string>,
): boolean {
  const id = String(pickField(row, columns, ['id', 'customer_id', 'account_id']));
  const isSystem = Number(pickField(row, columns, ['is_system', 'system', 'is_root'], 0)) === 1;
  const isParentFlag = Number(pickField(row, columns, ['is_parent', 'is_group', 'is_tree'], 0)) === 1;
  const bal = Number(pickField(row, columns, ['balance', 'opening_balance', 'current_balance'], 0)) || 0;
  const norm = normalizeArabic(name);

  if (!norm) return true;
  if (isSystem || isParentFlag) return true;

  if (SYSTEM_TREE_EXACT.some((kw) => normalizeArabic(kw) === norm)) {
    return true;
  }

  if (
    TREE_FOLDER_HEADERS.some((kw) => normalizeArabic(kw) === norm) &&
    (parentIdsWithChildren.has(id) || bal === 0)
  ) {
    return true;
  }

  if (id && parentIdsWithChildren.has(id) && bal === 0) {
    return true;
  }

  return false;
}

function stage2ClassifyAccount(
  name: string,
  ancestryPath: string,
  groupName: string,
  rawType: string,
): AccountTrack {
  const normName = normalizeArabic(name);
  const normAncestry = normalizeArabic(`${ancestryPath} ${groupName} ${rawType}`);

  // Explicit cashbox / bank
  if (
    normName === 'نقدي' ||
    normName.startsWith('نقدي ') ||
    CASHBOX_KEYWORDS.some((kw) => normName.includes(normalizeArabic(kw))) ||
    normAncestry.includes('صناديق') ||
    normAncestry.includes('صندوق') ||
    normAncestry.includes('بنوك') ||
    normAncestry.includes('خزينه') ||
    normAncestry.includes('cash')
  ) {
    return 'cashbox';
  }

  // Explicit expense tree or expense keywords
  if (
    normAncestry.includes('مصروف') ||
    normAncestry.includes('مصاريف') ||
    normAncestry.includes('expense') ||
    EXPENSE_KEYWORDS.some((kw) => normName.includes(normalizeArabic(kw)))
  ) {
    return 'expense';
  }

  // Explicit supplier tree or keywords
  if (
    normAncestry.includes('مورد') ||
    normAncestry.includes('ذمم دائنه') ||
    normAncestry.includes('supplier') ||
    normAncestry.includes('vendor') ||
    SUPPLIER_KEYWORDS.some((kw) => normName.includes(normalizeArabic(kw)))
  ) {
    return 'supplier';
  }

  // Explicit customer tree or commercial business keywords
  if (
    normAncestry.includes('عملاء') ||
    normAncestry.includes('عميل') ||
    normAncestry.includes('ذمم مدينه') ||
    normAncestry.includes('customer') ||
    normAncestry.includes('client') ||
    CUSTOMER_KEYWORDS.some((kw) => normName.includes(normalizeArabic(kw)))
  ) {
    return 'customer';
  }

  return 'ambiguous';
}

export async function parseAndAnalyzeSqliteFile(
  buffer: ArrayBuffer,
  fileName: string,
  existingState: StoreState,
): Promise<SqliteAnalysisReport> {
  if (!verifySqliteHeader(buffer)) {
    throw new Error('الملف المرفوع لا يطابق ترويسة قواعد البيانات القياسية (SQLite format 3).');
  }

  const SQL = await getSqlEngine();
  const db = new SQL.Database(new Uint8Array(buffer));

  try {
    const tableStmt = db.prepare(
      `SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`,
    );
    const detectedTables: string[] = [];
    while (tableStmt.step()) {
      const row = tableStmt.getAsObject() as { name?: string };
      if (row.name) detectedTables.push(row.name);
    }
    tableStmt.free();

    const tableDiagnostics: TableDiagnostic[] = detectedTables.map((tbl) => ({
      name: tbl,
      rowCount: getTableRowCount(db, tbl),
      columns: getTableColumns(db, tbl),
      sampleRows: readTableRows(db, tbl, 20),
    }));

    const diagMap = new Map<string, TableDiagnostic>();
    tableDiagnostics.forEach((d) => diagMap.set(d.name.toLowerCase(), d));

    const findTable = (candidates: string[]) =>
      detectedTables.find((t) => candidates.includes(t.toLowerCase()));

    const customersTbl = findTable(['customers', 'accounts', 'parties']);
    const itemsTbl = findTable(['items', 'products']);
    const unitsTbl = findTable(['units']);
    const unitItemTbl = findTable(['unit_item', 'item_units', 'unit_items']);
    const groupsTbl = findTable(['groups', 'categories', 'item_groups']);
    const billsTbl = findTable(['bills', 'invoices']);
    const billItemsTbl = findTable(['bill_items', 'bill_details', 'invoice_items']);
    const txnsTbl = findTable(['transactions', 'vouchers', 'journal', 'entries']);
    const closingTbl = findTable(['current_closing_balance', 'closing_balances', 'balances']);
    const currencyTbl = findTable(['currency', 'currencies']);
    const branchesTbl = findTable(['branches', 'stores', 'warehouses']);

    const getCols = (tbl?: string) => (tbl ? diagMap.get(tbl.toLowerCase())?.columns || [] : []);

    const customerRows = customersTbl ? readTableRows(db, customersTbl) : [];
    const itemRows = itemsTbl ? readTableRows(db, itemsTbl) : [];
    const unitRows = unitsTbl ? readTableRows(db, unitsTbl) : [];
    const unitItemRows = unitItemTbl ? readTableRows(db, unitItemTbl) : [];
    const groupRows = groupsTbl ? readTableRows(db, groupsTbl) : [];
    const billRows = billsTbl ? readTableRows(db, billsTbl) : [];
    const billItemRows = billItemsTbl ? readTableRows(db, billItemsTbl) : [];
    const txnRows = txnsTbl ? readTableRows(db, txnsTbl) : [];
    const closingRows = closingTbl ? readTableRows(db, closingTbl) : [];
    const currencyRows = currencyTbl ? readTableRows(db, currencyTbl) : [];
    const branchRows = branchesTbl ? readTableRows(db, branchesTbl) : [];

    // Lookup tables
    const currencyCols = getCols(currencyTbl);
    const currencyMap = new Map<string, 'YER' | 'USD'>();
    currencyRows.forEach((c) => {
      const cid = String(pickField(c, currencyCols, ['id', 'currency_id']));
      const label = String(pickField(c, currencyCols, ['code', 'symbol', 'name', 'currency_name']));
      if (cid) currencyMap.set(cid, normalizeCurrency(label));
    });

    const branchCols = getCols(branchesTbl);
    const branchMap = new Map<string, string>();
    branchRows.forEach((b) => {
      const bid = String(pickField(b, branchCols, ['id', 'branch_id', 'store_id']));
      const bname = String(pickField(b, branchCols, ['name', 'branch_name', 'title']));
      if (bid && bname) branchMap.set(bid, bname);
    });

    const unitCols = getCols(unitsTbl);
    const unitMap = new Map<string, string>();
    unitRows.forEach((u) => {
      const uid = String(pickField(u, unitCols, ['id', 'unit_id']));
      const uname = String(pickField(u, unitCols, ['name', 'unit_name', 'title']));
      if (uid && uname) unitMap.set(uid, uname);
    });

    const groupCols = getCols(groupsTbl);
    const groupMap = new Map<string, string>();
    groupRows.forEach((g) => {
      const gid = String(pickField(g, groupCols, ['id', 'group_id']));
      const gname = String(pickField(g, groupCols, ['name', 'group_name', 'title']));
      if (gid && gname) groupMap.set(gid, gname);
    });

    // Build customer tree map for multi-level ancestry resolution
    const custCols = getCols(customersTbl);
    const rawAccountById = new Map<string, { name: string; parentId: string }>();
    const parentIdsWithChildren = new Set<string>();
    customerRows.forEach((c, idx) => {
      const cid = String(pickField(c, custCols, ['id', 'customer_id', 'account_id'], `acc-${idx + 1}`));
      const cname = String(pickField(c, custCols, ['name', 'customer_name', 'account_name', 'title'])).trim();
      const pid = String(pickField(c, custCols, ['parent_id', 'parent', 'parent_account_id', 'tree_id'], ''));
      rawAccountById.set(cid, { name: cname, parentId: pid });
      if (pid && pid !== '0') parentIdsWithChildren.add(pid);
    });

    const getAncestryPath = (startId: string): { parentName: string; ancestryPath: string } => {
      const visited = new Set<string>();
      const chain: string[] = [];
      let curr = rawAccountById.get(startId)?.parentId || '';
      const immediateParent = curr ? rawAccountById.get(curr)?.name || '' : '';
      while (curr && curr !== '0' && !visited.has(curr)) {
        visited.add(curr);
        const node = rawAccountById.get(curr);
        if (!node) break;
        if (node.name) chain.push(node.name);
        curr = node.parentId;
      }
      return { parentName: immediateParent, ancestryPath: chain.join(' / ') };
    };

    const closingCols = getCols(closingTbl);
    const closingBalanceByAccount = new Map<string, { balance: number; currency: 'YER' | 'USD' }>();
    closingRows.forEach((cb) => {
      const accId = String(pickField(cb, closingCols, ['customer_id', 'account_id', 'id']));
      const bal = Number(pickField(cb, closingCols, ['balance', 'closing_balance', 'amount'], 0)) || 0;
      const curId = String(pickField(cb, closingCols, ['currency_id']));
      const curRaw = pickField(cb, closingCols, ['currency', 'currency_code'], 'YER');
      const cur = curId && currencyMap.has(curId) ? currencyMap.get(curId)! : normalizeCurrency(curRaw);
      if (accId) closingBalanceByAccount.set(accId, { balance: bal, currency: cur });
    });

    // Stage 1 & Stage 2 for Accounts
    const filteredSystemAccounts: string[] = [];
    const seenAccNames = new Map<string, string>();
    const existingPartyNames = new Map<string, Party>();
    existingState.parties.forEach((p) => existingPartyNames.set(normalizeArabic(p.name), p));

    const accounts: ParsedAccount[] = [];
    customerRows.forEach((row, idx) => {
      const sourceId = String(pickField(row, custCols, ['id', 'customer_id', 'account_id'], `acc-${idx + 1}`));
      const name = String(pickField(row, custCols, ['name', 'customer_name', 'account_name', 'title'])).trim();
      if (!name) return;

      if (stage1IsSystemAccount(name, row, custCols, parentIdsWithChildren)) {
        filteredSystemAccounts.push(name);
        return;
      }

      const { parentName, ancestryPath } = getAncestryPath(sourceId);
      const groupId = String(pickField(row, custCols, ['group_id', 'category_id']));
      const groupName = String(pickField(row, custCols, ['group_name'])) || groupMap.get(groupId) || '';
      const rawType = String(pickField(row, custCols, ['type', 'account_type', 'kind', 'role']));
      const track = stage2ClassifyAccount(name, ancestryPath, groupName, rawType);

      const cb = closingBalanceByAccount.get(sourceId);
      const rawBalance = cb
        ? cb.balance
        : Number(pickField(row, custCols, ['balance', 'opening_balance', 'current_balance', 'amount'], 0)) || 0;

      const curId = String(pickField(row, custCols, ['currency_id']));
      const curRaw = pickField(row, custCols, ['currency', 'currency_code'], 'YER');
      const currency = cb
        ? cb.currency
        : curId && currencyMap.has(curId)
          ? currencyMap.get(curId)!
          : normalizeCurrency(curRaw);

      const branchIdHint = String(pickField(row, custCols, ['branch_id', 'store_id', 'warehouse_id']));
      const warehouseHint =
        String(pickField(row, custCols, ['branch', 'warehouse', 'store_name'])) ||
        branchMap.get(branchIdHint) ||
        '';

      const normName = normalizeArabic(name);
      const existingAppMatch = existingPartyNames.get(normName);
      const inFileMatch = seenAccNames.get(normName);
      if (!inFileMatch) seenAccNames.set(normName, sourceId);

      const duplicateMatch = existingAppMatch
        ? { kind: 'existing_app' as const, existingId: existingAppMatch.id, existingName: existingAppMatch.name }
        : inFileMatch
          ? { kind: 'in_file' as const, existingId: inFileMatch, existingName: name }
          : undefined;

      accounts.push({
        sourceId,
        name,
        phone: String(pickField(row, custCols, ['phone', 'mobile', 'tel'], '')),
        address: String(pickField(row, custCols, ['address', 'city', 'region'], '')),
        groupName,
        parentName,
        ancestryPath,
        rawType,
        track,
        classifiedBy: track === 'ambiguous' ? 'unresolved' : 'tree_keyword',
        currency,
        balance: rawBalance,
        creditLimit: Number(pickField(row, custCols, ['credit_limit', 'max_debt'], 0)) || 0,
        warehouseHint,
        duplicateMatch,
      });
    });

    // Stage 3: Batch AI Classification for the remaining ambiguous accounts
    let aiUsed = false;
    let aiPromotedCount = 0;
    let aiWarning: string | undefined;

    const ambiguousAccounts = accounts.filter((a) => a.track === 'ambiguous');
    if (ambiguousAccounts.length > 0) {
      try {
        const healthRes = await fetch('/api/health');
        const healthJson = (await healthRes.json()) as { geminiConfigured?: boolean };
        if (healthJson?.geminiConfigured) {
          const batchPayload = ambiguousAccounts.map((a) => ({
            sourceId: a.sourceId,
            name: a.name,
            parentName: a.ancestryPath || a.parentName,
            groupName: a.groupName,
            balance: a.balance,
            currency: a.currency,
          }));
          const aiRes = await fetch('/api/analytics/classify-accounts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accounts: batchPayload }),
          });
          if (aiRes.ok) {
            aiUsed = true;
            const aiData = (await aiRes.json()) as {
              classifications?: Array<{
                sourceId: string;
                track: string;
                confidence: number;
                reason?: string;
              }>;
            };
            const aiMap = new Map(
              (aiData.classifications || []).map((c) => [String(c.sourceId), c]),
            );
            accounts.forEach((acc) => {
              if (acc.track !== 'ambiguous') return;
              const match = aiMap.get(acc.sourceId);
              if (
                match &&
                match.confidence >= 0.65 &&
                (match.track === 'customer' ||
                  match.track === 'supplier' ||
                  match.track === 'expense' ||
                  match.track === 'cashbox')
              ) {
                acc.track = match.track;
                acc.classifiedBy = 'ai';
                acc.aiConfidence = match.confidence;
                acc.aiReason = match.reason;
                aiPromotedCount++;
              }
            });
          } else {
            const errData = (await aiRes.json().catch(() => ({}))) as { error?: string };
            aiWarning = errData?.error || 'تعذر تشغيل التصنيف الذكي التلقائي عبر Gemini.';
          }
        }
      } catch {
        aiWarning = 'تعذر الوصول إلى خادم التصنيف الذكي؛ تم عرض الحالات المتبقية للمراجعة اليدوية.';
      }
    }

    // Parse Bills + BillItems + Transactions
    const billCols = getCols(billsTbl);
    const billItemCols = getCols(billItemsTbl);
    const txnCols = getCols(txnsTbl);

    const billItemsByBillId = new Map<string, Array<Record<string, unknown>>>();
    billItemRows.forEach((bi) => {
      const bid = String(pickField(bi, billItemCols, ['bill_id', 'invoice_id']));
      if (!bid) return;
      const arr = billItemsByBillId.get(bid) || [];
      arr.push(bi);
      billItemsByBillId.set(bid, arr);
    });

    const lastPurchaseCostMap = new Map<string, number>();
    const movements: ParsedBillOrTxn[] = [];

    const classifyMoveKind = (
      raw: unknown,
    ): 'sale' | 'purchase' | 'receipt' | 'payment' | 'opening' | 'stock_adjust' => {
      const n = normalizeArabic(raw);
      if (n.includes('بيع') || n.includes('sale') || n.includes('sell')) return 'sale';
      if (n.includes('شراء') || n.includes('مشتريات') || n.includes('purchase') || n.includes('buy')) return 'purchase';
      if (n.includes('قبض') || n.includes('receipt') || n.includes('تحصيل')) return 'receipt';
      if (n.includes('توريد') || n.includes('صرف مخزني') || n.includes('تسويه') || n.includes('adjust')) {
        return 'stock_adjust';
      }
      if (n.includes('صرف') || n.includes('مصروف') || n.includes('payment') || n.includes('expense')) return 'payment';
      if (n.includes('افتتاح') || n.includes('opening')) return 'opening';
      return 'sale';
    };

    const parsePayMethod = (raw: unknown): PaymentMethod => {
      const n = normalizeArabic(raw);
      if (n.includes('اجل') || n.includes('ذمم') || n.includes('credit') || n.includes('حساب')) {
        return 'credit';
      }
      return 'cash';
    };

    billRows.forEach((b, idx) => {
      const sourceId = String(pickField(b, billCols, ['id', 'bill_id', 'invoice_id'], `bill-${idx + 1}`));
      const kind = classifyMoveKind(pickField(b, billCols, ['type', 'bill_type', 'kind'], 'بيع'));
      const partySourceId = String(pickField(b, billCols, ['customer_id', 'account_id', 'party_id'], ''));
      const partyName =
        String(pickField(b, billCols, ['customer_name', 'party_name'])) ||
        rawAccountById.get(partySourceId)?.name ||
        (kind === 'purchase' ? 'مورد مستورد' : 'عميل نقدي');
      const total = Math.abs(Number(pickField(b, billCols, ['total', 'net_total', 'amount'], 0)) || 0);
      const paymentMethod = parsePayMethod(pickField(b, billCols, ['payment_type', 'payment_method', 'pay_type'], 'نقد'));
      const paidAmount =
        paymentMethod === 'cash'
          ? total
          : Math.max(0, Number(pickField(b, billCols, ['paid', 'paid_amount'], 0)) || 0);

      const curId = String(pickField(b, billCols, ['currency_id']));
      const curRaw = pickField(b, billCols, ['currency', 'currency_code'], 'YER');
      const currency = curId && currencyMap.has(curId) ? currencyMap.get(curId)! : normalizeCurrency(curRaw);

      const bHintId = String(pickField(b, billCols, ['branch_id', 'store_id', 'warehouse_id']));
      const warehouseHint =
        String(pickField(b, billCols, ['warehouse', 'store_name', 'branch'])) ||
        branchMap.get(bHintId) ||
        '';

      const childLines = billItemsByBillId.get(sourceId) || [];
      const itemsList: ParsedBillOrTxn['items'] = [];

      if (childLines.length > 0) {
        childLines.forEach((line) => {
          const itemId = String(pickField(line, billItemCols, ['item_id', 'product_id']));
          const qty = Math.abs(Number(pickField(line, billItemCols, ['quantity', 'qty'], 1)) || 1);
          const uPrice = Math.abs(Number(pickField(line, billItemCols, ['price', 'unit_price', 'cost_price'], 0)) || 0);
          const uid = String(pickField(line, billItemCols, ['unit_id']));
          const uName = String(pickField(line, billItemCols, ['unit', 'unit_name'])) || unitMap.get(uid) || '';
          if (kind === 'purchase' && itemId && uPrice > 0) lastPurchaseCostMap.set(itemId, uPrice);
          itemsList.push({
            itemSourceId: itemId,
            itemName: String(pickField(line, billItemCols, ['item_name'], `صنف #${itemId}`)),
            unit: normalizeUnit(uName) || 'حبة',
            quantity: qty,
            unitPrice: uPrice,
            total: qty * uPrice,
          });
        });
      } else {
        const itemId = String(pickField(b, billCols, ['item_id', 'product_id'], ''));
        if (itemId) {
          const qty = Math.abs(Number(pickField(b, billCols, ['quantity', 'qty'], 1)) || 1);
          const uPrice = Math.abs(Number(pickField(b, billCols, ['price', 'unit_price', 'cost_price'], total)) || 0);
          if (kind === 'purchase' && uPrice > 0) lastPurchaseCostMap.set(itemId, uPrice);
          itemsList.push({
            itemSourceId: itemId,
            itemName: String(pickField(b, billCols, ['item_name'], `صنف #${itemId}`)),
            unit: normalizeUnit(pickField(b, billCols, ['unit', 'unit_name'])) || 'حبة',
            quantity: qty,
            unitPrice: uPrice,
            total: total || qty * uPrice,
          });
        }
      }

      movements.push({
        sourceId,
        reference: String(pickField(b, billCols, ['bill_number', 'invoice_no', 'reference'], `SQL-B-${idx + 1}`)),
        kind,
        partySourceId,
        partyName,
        paymentMethod,
        currency,
        date: String(pickField(b, billCols, ['date', 'bill_date', 'created_at'], new Date().toISOString())),
        total,
        paidAmount,
        warehouseHint,
        note: String(pickField(b, billCols, ['note', 'notes', 'description'], '')),
        items: itemsList,
      });
    });

    txnRows.forEach((t, idx) => {
      const sourceId = String(pickField(t, txnCols, ['id', 'txn_id'], `txn-${idx + 1}`));
      const kind = classifyMoveKind(pickField(t, txnCols, ['type', 'txn_type', 'kind'], 'قبض'));
      const partySourceId = String(pickField(t, txnCols, ['customer_id', 'account_id', 'party_id'], ''));
      const partyName =
        String(pickField(t, txnCols, ['customer_name', 'account_name'])) ||
        rawAccountById.get(partySourceId)?.name ||
        'حساب مستورد';
      const amount = Math.abs(Number(pickField(t, txnCols, ['amount', 'total', 'value'], 0)) || 0);
      const itemId = String(pickField(t, txnCols, ['item_id', 'product_id'], ''));
      const uCost = Math.abs(Number(pickField(t, txnCols, ['unit_cost', 'cost_price', 'price'], 0)) || 0);
      if (kind === 'purchase' && itemId && uCost > 0) lastPurchaseCostMap.set(itemId, uCost);

      const curId = String(pickField(t, txnCols, ['currency_id']));
      const curRaw = pickField(t, txnCols, ['currency', 'currency_code'], 'YER');
      const currency = curId && currencyMap.has(curId) ? currencyMap.get(curId)! : normalizeCurrency(curRaw);

      const bHintId = String(pickField(t, txnCols, ['branch_id', 'store_id', 'warehouse_id']));
      const warehouseHint =
        String(pickField(t, txnCols, ['warehouse', 'store_name', 'branch'])) ||
        branchMap.get(bHintId) ||
        '';

      movements.push({
        sourceId,
        reference: String(pickField(t, txnCols, ['reference', 'voucher_no'], `SQL-T-${idx + 1}`)),
        kind,
        partySourceId,
        partyName,
        paymentMethod: parsePayMethod(pickField(t, txnCols, ['payment_type', 'payment_method'], 'نقد')),
        currency,
        date: String(pickField(t, txnCols, ['date', 'txn_date', 'created_at'], new Date().toISOString())),
        total: amount,
        paidAmount: amount,
        warehouseHint,
        note: String(pickField(t, txnCols, ['note', 'notes', 'description'], '')),
        items: itemId
          ? [
              {
                itemSourceId: itemId,
                itemName: String(pickField(t, txnCols, ['item_name'], `صنف #${itemId}`)),
                unit: normalizeUnit(pickField(t, txnCols, ['unit', 'unit_name'])) || 'حبة',
                quantity: Math.abs(Number(pickField(t, txnCols, ['quantity', 'qty'], 1)) || 1),
                unitPrice: uCost,
                total: amount,
              },
            ]
          : [],
      });
    });

    // Parse Items + units + unit_item + groups
    const itemCols = getCols(itemsTbl);
    const uiCols = getCols(unitItemTbl);
    const unitItemByItemId = new Map<string, Record<string, unknown>>();
    unitItemRows.forEach((ui) => {
      const iid = String(pickField(ui, uiCols, ['item_id', 'product_id']));
      if (iid && !unitItemByItemId.has(iid)) unitItemByItemId.set(iid, ui);
    });

    const existingProductNames = new Map<string, Product>();
    existingState.products.forEach((p) => existingProductNames.set(normalizeArabic(p.name), p));
    const seenItemNames = new Map<string, string>();

    const items: ParsedItem[] = [];
    itemRows.forEach((row, idx) => {
      const sourceId = String(pickField(row, itemCols, ['id', 'item_id', 'product_id'], `itm-${idx + 1}`));
      const name = String(pickField(row, itemCols, ['name', 'item_name', 'product_name', 'title'])).trim();
      if (!name) return;

      const ui = unitItemByItemId.get(sourceId);
      const unitId = String(
        pickField(row, itemCols, ['unit_id', 'default_unit_id'], ui ? pickField(ui, uiCols, ['unit_id']) : ''),
      );
      const rawUnitName =
        String(pickField(row, itemCols, ['unit', 'unit_name'])) ||
        (ui ? String(pickField(ui, uiCols, ['unit_name'])) : '') ||
        unitMap.get(unitId) ||
        '';
      const normalizedUnit = normalizeUnit(rawUnitName);

      const groupId = String(pickField(row, itemCols, ['group_id', 'category_id']));
      const groupName =
        String(pickField(row, itemCols, ['group_name', 'category'])) || groupMap.get(groupId) || 'عام';

      const costPrice =
        Number(
          pickField(
            row,
            itemCols,
            ['cost_price', 'buy_price', 'purchase_price'],
            ui ? pickField(ui, uiCols, ['cost_price', 'buy_price'], 0) : 0,
          ),
        ) || 0;
      const wholesalePrice =
        Number(
          pickField(
            row,
            itemCols,
            ['wholesale_price', 'sell_price_wholesale', 'price_wholesale'],
            ui ? pickField(ui, uiCols, ['wholesale_price', 'sell_price'], 0) : 0,
          ),
        ) || 0;
      const retailPrice =
        Number(
          pickField(
            row,
            itemCols,
            ['retail_price', 'sell_price', 'price'],
            ui ? pickField(ui, uiCols, ['retail_price', 'sell_price', 'price'], 0) : 0,
          ),
        ) || 0;

      const curId = String(pickField(row, itemCols, ['currency_id']));
      const curRaw = pickField(row, itemCols, ['currency', 'currency_code'], 'YER');
      const currency = curId && currencyMap.has(curId) ? currencyMap.get(curId)! : normalizeCurrency(curRaw);

      const bHintId = String(pickField(row, itemCols, ['branch_id', 'store_id', 'warehouse_id']));
      const warehouseHint =
        String(pickField(row, itemCols, ['warehouse', 'store_name', 'branch'])) ||
        branchMap.get(bHintId) ||
        '';

      const normName = normalizeArabic(name);
      const existingAppProd = existingProductNames.get(normName);
      const inFileProd = seenItemNames.get(normName);
      if (!inFileProd) seenItemNames.set(normName, sourceId);

      const duplicateMatch = existingAppProd
        ? { kind: 'existing_app' as const, existingId: existingAppProd.id, existingName: existingAppProd.name }
        : inFileProd
          ? { kind: 'in_file' as const, existingId: inFileProd, existingName: name }
          : undefined;

      items.push({
        sourceId,
        name,
        code: String(pickField(row, itemCols, ['code', 'item_code'], `IMP-${idx + 1}`)),
        barcode: String(
          pickField(row, itemCols, ['barcode', 'bar_code'], ui ? pickField(ui, uiCols, ['barcode'], '') : ''),
        ),
        groupName,
        unit: normalizedUnit,
        costPrice,
        lastPurchaseCost: lastPurchaseCostMap.get(sourceId) || 0,
        wholesalePrice: wholesalePrice || retailPrice,
        retailPrice: retailPrice || wholesalePrice,
        quantity: Number(pickField(row, itemCols, ['quantity', 'qty', 'stock', 'balance'], 0)) || 0,
        minStock: Number(pickField(row, itemCols, ['min_stock', 'min_qty'], 10)) || 10,
        warehouseHint,
        currency,
        missingUnit: !normalizedUnit,
        missingPrice: costPrice <= 0 || (wholesalePrice <= 0 && retailPrice <= 0),
        duplicateMatch,
      });
    });

    const hasUsdRecords =
      accounts.some((a) => a.currency === 'USD') ||
      items.some((i) => i.currency === 'USD') ||
      movements.some((m) => m.currency === 'USD');

    const summaryCounts = {
      customers: accounts.filter((a) => a.track === 'customer').length,
      suppliers: accounts.filter((a) => a.track === 'supplier').length,
      cashboxes: accounts.filter((a) => a.track === 'cashbox').length,
      expenses: accounts.filter((a) => a.track === 'expense').length,
      products: items.length,
      movements: movements.length,
      ambiguous: accounts.filter((a) => a.track === 'ambiguous').length,
    };

    return {
      fileName,
      fileSizeBytes: buffer.byteLength,
      tableDiagnostics,
      filteredSystemAccounts,
      accounts,
      items,
      movements,
      aiUsed,
      aiPromotedCount,
      aiWarning,
      hasUsdRecords,
      summaryCounts,
    };
  } finally {
    db.close();
  }
}

export function applyImportAndBuildStoreState(
  report: SqliteAnalysisReport,
  accountTrackOverrides: Record<string, AccountTrack | 'ignore'>,
  options: ImporterGlobalOptions,
  existingState: StoreState,
): StoreState {
  const now = new Date().toISOString();
  const convertUsd = options.currencyMode === 'convert_to_yer';
  const usdRate = Math.max(1, options.exchangeRate || 535);

  const convertAmount = (val: number, curr: 'YER' | 'USD'): number => {
    if (curr === 'USD' && convertUsd) return Math.round(val * usdRate);
    return Math.round(val);
  };

  const resolveBranch = (hint: string): BranchId => {
    if (options.targetBranch === 'qaida') return 'qaida';
    if (options.targetBranch === 'distribute_by_warehouse') {
      return inferBranchFromWarehouse(hint);
    }
    return 'ibb';
  };

  const nextProducts = [...existingState.products];
  const nextParties = [...existingState.parties];
  const nextSales = [...existingState.sales];
  const nextPurchases = [...existingState.purchases];
  const nextVouchers = [...existingState.vouchers];
  const nextExpenses = [...existingState.expenses];
  const nextOpeningCash = { ...existingState.settings.openingCashByBranch };

  const sourceItemMap = new Map<string, Product>();
  const sourcePartyMap = new Map<string, Party>();

  // 1. Apply Items
  report.items.forEach((it) => {
    if (it.duplicateMatch && options.duplicatePolicy === 'skip') return;

    const branchId = resolveBranch(it.warehouseHint);
    const resolvedUnit: ProductUnit = it.unit || options.defaultUnit || 'حبة';
    const baseCost =
      it.costPrice > 0
        ? it.costPrice
        : options.useLastPurchaseCostWhenMissing && it.lastPurchaseCost > 0
          ? it.lastPurchaseCost
          : 0;

    const resolvedCost = convertAmount(baseCost, it.currency);
    const resolvedWholesale = convertAmount(it.wholesalePrice, it.currency);
    const resolvedRetail = convertAmount(it.retailPrice, it.currency);

    const existingIdx = nextProducts.findIndex(
      (p) => normalizeArabic(p.name) === normalizeArabic(it.name),
    );

    if (existingIdx >= 0 && options.duplicatePolicy !== 'create_new') {
      const target = nextProducts[existingIdx];
      const updated: Product = {
        ...target,
        unit: resolvedUnit || target.unit,
        groupName: it.groupName || target.groupName,
        costPrice: resolvedCost > 0 ? resolvedCost : target.costPrice,
        wholesalePrice: resolvedWholesale > 0 ? resolvedWholesale : target.wholesalePrice,
        retailPrice: resolvedRetail > 0 ? resolvedRetail : target.retailPrice,
        stockByBranch: {
          ...target.stockByBranch,
          [branchId]:
            options.duplicatePolicy === 'update_info_keep_balance'
              ? target.stockByBranch[branchId]
              : (target.stockByBranch[branchId] || 0) + it.quantity,
        },
        updatedAt: now,
      };
      nextProducts[existingIdx] = updated;
      sourceItemMap.set(it.sourceId, updated);
    } else {
      const created: Product = {
        id: `prd-imp-${it.sourceId}-${Math.random().toString(36).slice(2, 5)}`,
        name:
          options.duplicatePolicy === 'create_new' && existingIdx >= 0
            ? `${it.name} (مستورد)`
            : it.name,
        code: it.code,
        barcode: it.barcode,
        category: it.groupName || 'عام',
        groupName: it.groupName,
        unit: resolvedUnit,
        costPrice: resolvedCost,
        wholesalePrice: resolvedWholesale,
        retailPrice: resolvedRetail,
        minStock: it.minStock,
        stockByBranch: {
          ibb: branchId === 'ibb' ? it.quantity : 0,
          qaida: branchId === 'qaida' ? it.quantity : 0,
        },
        createdAt: now,
        updatedAt: now,
      };
      nextProducts.unshift(created);
      sourceItemMap.set(it.sourceId, created);
    }
  });

  // 2. Apply Accounts
  report.accounts.forEach((acc) => {
    const override = accountTrackOverrides[acc.sourceId];
    if (override === 'ignore') return;

    const effectiveTrack: AccountTrack =
      override && override !== 'ambiguous' ? override : acc.track;

    if (effectiveTrack === 'ambiguous') return; // skip remaining unassigned on 1-click import
    if (acc.duplicateMatch && options.duplicatePolicy === 'skip') return;

    const branchId = resolveBranch(acc.warehouseHint);
    const resolvedBalance = convertAmount(acc.balance, acc.currency);

    if (effectiveTrack === 'cashbox') {
      nextOpeningCash[branchId] = (nextOpeningCash[branchId] || 0) + resolvedBalance;
      return;
    }

    if (effectiveTrack === 'expense') {
      if (resolvedBalance > 0) {
        nextExpenses.unshift({
          id: `exp-imp-${acc.sourceId}-${Math.random().toString(36).slice(2, 5)}`,
          branchId,
          currency: convertUsd ? 'YER' : acc.currency,
          category: 'نثريات وصيانة' as ExpenseCategory,
          amount: resolvedBalance,
          date: now,
          note: `مستورد من دليل الحسابات: ${acc.name}`,
          createdByRole: existingState.settings.activeRole,
        });
      }
      return;
    }

    const partyType: PartyType = effectiveTrack === 'supplier' ? 'supplier' : 'customer';
    const existingIdx = nextParties.findIndex(
      (p) => p.type === partyType && normalizeArabic(p.name) === normalizeArabic(acc.name),
    );

    if (existingIdx >= 0 && options.duplicatePolicy !== 'create_new') {
      const target = nextParties[existingIdx];
      const updated: Party = {
        ...target,
        phone: acc.phone || target.phone,
        address: acc.address || target.address,
        currency: convertUsd ? 'YER' : acc.currency,
        openingBalance:
          options.duplicatePolicy === 'update_info_keep_balance'
            ? target.openingBalance
            : target.openingBalance + resolvedBalance,
      };
      nextParties[existingIdx] = updated;
      sourcePartyMap.set(acc.sourceId, updated);
    } else {
      const created: Party = {
        id: `${partyType === 'customer' ? 'cus' : 'sup'}-imp-${acc.sourceId}-${Math.random().toString(36).slice(2, 5)}`,
        type: partyType,
        name:
          options.duplicatePolicy === 'create_new' && existingIdx >= 0
            ? `${acc.name} (مستورد)`
            : acc.name,
        phone: acc.phone,
        branchId,
        address: acc.address,
        currency: convertUsd ? 'YER' : acc.currency,
        openingBalance: resolvedBalance,
        creditLimit: acc.creditLimit,
        notes: acc.groupName ? `مستورد (${acc.groupName})` : 'مستورد من SQLite',
        createdAt: now,
      };
      nextParties.unshift(created);
      sourcePartyMap.set(acc.sourceId, created);
    }
  });

  // 3. Apply Bills & Movements
  report.movements.forEach((m) => {
    const branchId = resolveBranch(m.warehouseHint);
    const party = sourcePartyMap.get(m.partySourceId);
    const total = convertAmount(m.total, m.currency);
    const paid = convertAmount(m.paidAmount, m.currency);
    const currencyTag = convertUsd ? 'YER' : m.currency;

    if (m.kind === 'sale') {
      const mappedItems = m.items.map((it) => {
        const prod = sourceItemMap.get(it.itemSourceId);
        const unitPrice = convertAmount(it.unitPrice, m.currency);
        const itemTotal = convertAmount(it.total, m.currency);
        const costPrice = prod?.costPrice || 0;
        return {
          productId: prod?.id || it.itemSourceId,
          productName: prod?.name || it.itemName,
          unit: prod?.unit || it.unit,
          quantity: it.quantity,
          unitPrice,
          costPrice,
          total: itemTotal,
          profit: itemTotal - costPrice * it.quantity,
        };
      });
      const totalCost = mappedItems.reduce((s, x) => s + x.costPrice * x.quantity, 0);
      nextSales.unshift({
        id: `sal-imp-${m.sourceId}-${Math.random().toString(36).slice(2, 5)}`,
        invoiceNumber: m.reference,
        branchId,
        date: m.date,
        customerId: party?.id || null,
        customerName: party?.name || m.partyName,
        priceTier: 'wholesale',
        paymentMethod: m.paymentMethod,
        currency: currencyTag,
        items: mappedItems,
        subtotal: total,
        discount: 0,
        total,
        paidAmount: paid,
        remainingAmount: Math.max(0, total - paid),
        totalCost,
        netProfit: total - totalCost,
        notes: m.note,
        createdByRole: existingState.settings.activeRole,
      });
    } else if (m.kind === 'purchase') {
      const mappedItems = m.items.map((it) => {
        const prod = sourceItemMap.get(it.itemSourceId);
        return {
          productId: prod?.id || it.itemSourceId,
          productName: prod?.name || it.itemName,
          unit: prod?.unit || it.unit,
          quantity: it.quantity,
          unitCost: convertAmount(it.unitPrice, m.currency),
          total: convertAmount(it.total, m.currency),
        };
      });
      nextPurchases.unshift({
        id: `pur-imp-${m.sourceId}-${Math.random().toString(36).slice(2, 5)}`,
        invoiceNumber: m.reference,
        branchId,
        date: m.date,
        supplierId: party?.id || null,
        supplierName: party?.name || m.partyName,
        paymentMethod: m.paymentMethod,
        currency: currencyTag,
        items: mappedItems,
        total,
        paidAmount: paid,
        remainingAmount: Math.max(0, total - paid),
        notes: m.note,
        createdByRole: existingState.settings.activeRole,
      });
    } else if (m.kind === 'receipt' || m.kind === 'payment') {
      if (party) {
        nextVouchers.unshift({
          id: `vch-imp-${m.sourceId}-${Math.random().toString(36).slice(2, 5)}`,
          voucherNumber: m.reference,
          type: m.kind,
          branchId,
          partyId: party.id,
          partyName: party.name,
          partyType: party.type,
          currency: currencyTag,
          targetAccountCurrency: party.currency || currencyTag,
          amount: total,
          date: m.date,
          note: m.note || (m.kind === 'receipt' ? 'سند قبض مستورد' : 'سند صرف مستورد'),
          createdByRole: existingState.settings.activeRole,
        });
      } else if (m.kind === 'payment' && total > 0) {
        nextExpenses.unshift({
          id: `exp-imp-${m.sourceId}-${Math.random().toString(36).slice(2, 5)}`,
          branchId,
          currency: currencyTag,
          category: 'نثريات وصيانة',
          amount: total,
          date: m.date,
          note: m.note || m.partyName,
          createdByRole: existingState.settings.activeRole,
        });
      }
    } else if (m.kind === 'stock_adjust') {
      m.items.forEach((it) => {
        const prod = sourceItemMap.get(it.itemSourceId);
        if (!prod) return;
        const pIdx = nextProducts.findIndex((p) => p.id === prod.id);
        if (pIdx < 0) return;
        const sign = normalizeArabic(m.note).includes('صرف') ? -1 : 1;
        nextProducts[pIdx] = {
          ...nextProducts[pIdx],
          stockByBranch: {
            ...nextProducts[pIdx].stockByBranch,
            [branchId]: Math.max(0, (nextProducts[pIdx].stockByBranch[branchId] || 0) + sign * it.quantity),
          },
        };
      });
    }
  });

  const existingOpeningByCurr = existingState.settings.openingCashByBranchAndCurrency || {
    ibb: { YER: nextOpeningCash.ibb, USD: 0 },
    qaida: { YER: nextOpeningCash.qaida, USD: 0 },
  };

  return {
    ...existingState,
    products: nextProducts,
    parties: nextParties,
    sales: nextSales,
    purchases: nextPurchases,
    returns: existingState.returns || [],
    transfers: existingState.transfers || [],
    vouchers: nextVouchers,
    expenses: nextExpenses,
    settings: {
      ...existingState.settings,
      openingCashByBranch: nextOpeningCash,
      openingCashByBranchAndCurrency: {
        ibb: { YER: nextOpeningCash.ibb, USD: existingOpeningByCurr.ibb?.USD || 0 },
        qaida: { YER: nextOpeningCash.qaida, USD: existingOpeningByCurr.qaida?.USD || 0 },
      },
    },
    lastModifiedAt: now,
  };
}

export async function generateSampleAccountingDbBlob(): Promise<Blob> {
  const SQL = await getSqlEngine();
  const db = new SQL.Database();

  db.run(`
    CREATE TABLE branches (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE currency (id INTEGER PRIMARY KEY, code TEXT, name TEXT);
    CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT, parent_id INTEGER, type TEXT, phone TEXT, address TEXT, group_name TEXT, balance REAL, currency_id INTEGER, branch_id INTEGER, is_system INTEGER);
    CREATE TABLE groups (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE units (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT, code TEXT, barcode TEXT, group_id INTEGER, unit_id INTEGER, cost_price REAL, wholesale_price REAL, retail_price REAL, quantity REAL, min_stock REAL, branch_id INTEGER, currency_id INTEGER);
    CREATE TABLE unit_item (id INTEGER PRIMARY KEY, item_id INTEGER, unit_id INTEGER, cost_price REAL, sell_price REAL);
    CREATE TABLE bills (id INTEGER PRIMARY KEY, bill_number TEXT, type TEXT, customer_id INTEGER, item_id INTEGER, quantity REAL, price REAL, total REAL, paid REAL, payment_type TEXT, currency_id INTEGER, date TEXT, branch_id INTEGER, note TEXT);
    CREATE TABLE transactions (id INTEGER PRIMARY KEY, reference TEXT, type TEXT, customer_id INTEGER, amount REAL, currency_id INTEGER, date TEXT, branch_id INTEGER, note TEXT);
    CREATE TABLE current_closing_balance (id INTEGER PRIMARY KEY, customer_id INTEGER, balance REAL, currency_id INTEGER);
  `);

  db.run(`INSERT INTO branches VALUES (1, 'فرع إب - أبلان'), (2, 'فرع القاعدة');`);
  db.run(`INSERT INTO currency VALUES (1, 'YER', 'ريال يمني'), (2, 'USD', 'دولار أمريكي');`);

  // System tree + folder nodes + realistic Yemeni wholesale entities + 3 ambiguous personal names
  db.run(`INSERT INTO customers VALUES
    (1, 'الأصول', 0, 'tree', '', '', 'النظام', 0, 1, 1, 1),
    (2, 'الالتزامات', 0, 'tree', '', '', 'النظام', 0, 1, 1, 1),
    (3, 'حقوق الملكية', 0, 'tree', '', '', 'النظام', 0, 1, 1, 1),
    (4, 'رأس المال', 3, 'tree', '', '', 'النظام', 0, 1, 1, 1),
    (5, 'الأرباح والخسائر', 0, 'tree', '', '', 'النظام', 0, 1, 1, 1),
    (6, 'المبيعات', 0, 'tree', '', '', 'النظام', 0, 1, 1, 1),
    (7, 'المشتريات', 0, 'tree', '', '', 'النظام', 0, 1, 1, 1),
    (8, 'تكاليف النشاط', 0, 'tree', '', '', 'النظام', 0, 1, 1, 1),
    (9, 'الخصم المسموح به', 0, 'tree', '', '', 'النظام', 0, 1, 1, 1),
    (10, 'بضاعة أول المدة', 0, 'tree', '', '', 'النظام', 0, 1, 1, 1),
    (11, 'فوارق العملات', 0, 'tree', '', '', 'النظام', 0, 1, 1, 1),
    (12, 'العملاء', 1, 'tree', '', '', 'العملاء', 0, 1, 1, 0),
    (13, 'الموردون', 2, 'tree', '', '', 'الموردون', 0, 1, 1, 0),
    (14, 'المصروفات', 0, 'tree', '', '', 'المصروفات', 0, 1, 1, 0),
    (20, 'بقالة الوفاء - أبلان', 12, '', '967773456782', 'إب - أبلان', '', 35000, 1, 1, 0),
    (21, 'مغسلة النهضة الحديثة', 12, '', '967774455112', 'إب', '', 14500, 1, 1, 0),
    (22, 'بوفيه ومطعم الوادي', 12, '', '967778899001', 'القاعدة', '', 120, 2, 2, 0),
    (23, 'الركن الذهبي للبهارات', 0, '', '967771234009', 'إب', '', 28000, 1, 1, 0),
    (24, 'ثلاجة ومخابز السلام', 0, '', '967775500119', 'القاعدة', '', 42000, 1, 2, 0),
    (25, 'مصنع الخليج للتغليف', 13, '', '967770223344', 'الحديدة', '', 95000, 1, 1, 0),
    (26, 'نقدي', 1, '', '', 'إب', '', 45000, 1, 1, 0),
    (27, 'إيجار المحل الرئيسي', 14, '', '', 'إب', '', 30000, 1, 1, 0),
    (28, 'وجبات وخرج المحل', 0, '', '', 'إب', '', 6500, 1, 1, 0),
    (29, 'كهرباء ومياه الفرع', 0, '', '', 'القاعدة', '', 8000, 1, 2, 0),
    (30, 'عبدالله قاسم الشراعي', 0, '', '967771122000', 'إب', '', 18000, 1, 1, 0),
    (31, 'صالح محمد الحبيشي', 0, '', '967772233445', 'القاعدة', '', 25000, 1, 2, 0),
    (32, 'أبو عادل الصبري', 0, '', '967779988776', 'إب', '', 12000, 1, 1, 0);
  `);

  db.run(`INSERT INTO groups VALUES (1, 'بن سعيد'), (2, 'الفهد'), (3, 'السلام'), (4, 'الخليج'), (5, 'الواحة');`);
  db.run(`INSERT INTO units VALUES (1, 'حبة'), (2, 'باكت'), (3, 'بندل'), (4, 'شدة'), (5, 'كيس'), (6, 'كرتون'), (7, 'كيلو');`);

  db.run(`INSERT INTO items VALUES
    (101, 'أكياس علاقي الفهد مقاس كبير', 'FHD-201', '6292001002011', 2, 4, 3400, 3900, 4300, 22, 10, 1, 1),
    (102, 'سفرة السلام رول 120×120', 'SLM-301', '6292001003018', 3, 3, 0, 5200, 5800, 18, 8, 2, 1),
    (103, 'أطباق فوم الواحة 2 خانة', 'WAH-401', '6292001004015', 5, 6, 6200, 7100, 7800, 14, 6, 1, 1),
    (104, 'أكواب ورقية الخليج 9 أونص', 'KHJ-501', '6292001005012', 4, 2, 1450, 1750, 2000, 40, 15, 2, 1);
  `);

  db.run(`INSERT INTO bills VALUES
    (501, 'SQL-PUR-1', 'شراء', 25, 102, 20, 4500, 90000, 90000, 'نقد', 1, '2026-12-01T10:00:00Z', 2, 'توريد سفرة السلام'),
    (502, 'SQL-SAL-1', 'بيع', 22, 101, 5, 8, 40, 0, 'آجل', 2, '2026-12-03T14:30:00Z', 2, 'فاتورة مطعم بالدولار');
  `);

  db.run(`INSERT INTO transactions VALUES
    (601, 'SQL-RV-1', 'قبض', 20, 15000, 1, '2026-12-04T11:00:00Z', 1, 'تحصيل دفعة نقدية'),
    (602, 'SQL-PV-1', 'صرف', 25, 20000, 1, '2026-12-05T13:15:00Z', 1, 'دفعة لمصنع الخليج');
  `);

  db.run(`INSERT INTO current_closing_balance VALUES (1, 20, 35000, 1), (2, 22, 120, 2), (3, 25, 95000, 1);`);

  const binary = db.export();
  db.close();
  const copy = new Uint8Array(binary.length);
  copy.set(binary);
  return new Blob([copy.buffer], { type: 'application/x-sqlite3' });
}
