import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  BarChart3,
  Bell,
  Boxes,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  LayoutDashboard,
  Menu,
  MessageCircle,
  Moon,
  ReceiptText,
  RotateCcw,
  Settings,
  Share2,
  ShoppingCart,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { StoreProvider, useStore } from './context/StoreContext';
import { BranchFilter } from './types';
import { BRANCH_LABELS, ROLE_LABELS } from './data/seedData';
import { DashboardView, NavIntent, NavTab } from './components/DashboardView';
import { InventoryView } from './components/InventoryView';
import { InvoicesAndPurchasesView } from './components/PosAndInvoicesView';
import { UnifiedInvoiceView, UnifiedInvoiceMode } from './components/UnifiedInvoiceView';
import { ReturnsView } from './components/ReturnsView';
import { BranchTransfersView } from './components/BranchTransfersView';
import { PartiesLedgerView } from './components/PartiesLedgerView';
import { CashboxExpensesView } from './components/CashboxExpensesView';
import { ReportsView, ReportTabType } from './components/ReportsView';
import { AiAnalyticsView } from './components/AiAnalyticsView';
import { SettingsAndRbacView } from './components/SettingsAndRbacView';
import { OFFICIAL_STORE_INFO, PbsHexCubeLogo } from './components/BrandLogo';
import { InvoiceReceiptModal } from './components/InvoiceReceiptModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  computeCashSummaryByCurrency,
  computePartyBalancesByCurrency,
  formatMoney,
  formatStockDualUnit,
  getIsoDateKey,
  getProductBranchStock,
} from './utils/accounting';
import { buildDebtReminderText, buildWhatsAppHref } from './utils/exportShare';

const BRANCH_CYCLE: Array<{ id: BranchFilter; label: string }> = [
  { id: 'ibb', label: 'فرع إب - أبلان' },
  { id: 'qaida', label: 'فرع القاعدة' },
  { id: 'all', label: 'المخزن الرئيسي' },
];

const DRAWER_LINKS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'الشاشة الرئيسية', icon: LayoutDashboard },
  { id: 'pos', label: 'فاتورة مبيعات / شراء موحدة', icon: ShoppingCart },
  { id: 'invoices', label: 'سجل الفواتير والمشتريات', icon: FileSpreadsheet },
  { id: 'inventory', label: 'المخزون والأصناف', icon: Boxes },
  { id: 'parties', label: 'الحسابات والديون والسندات', icon: Users },
  { id: 'returns', label: 'سجل المردودات', icon: RotateCcw },
  { id: 'transfers', label: 'التحويل بين الفروع', icon: ArrowLeftRight },
  { id: 'cashbox', label: 'الصناديق والمصروفات', icon: Banknote },
  { id: 'reports', label: 'التقارير المالية والمخزنية', icon: BarChart3 },
  { id: 'analytics', label: 'المحلل الذكي Gemini AI', icon: Sparkles },
  { id: 'settings', label: 'الإعدادات والنسخ و SQLite', icon: Settings },
];

function AppShell() {
  const { state, toast, setActiveBranch, toggleTheme, notify } = useStore();

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [navIntent, setNavIntent] = useState<NavIntent>({});
  const [intentKey, setIntentKey] = useState(0);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [whatsappOpen, setWhatsappOpen] = useState(false);
  const [lastInvoiceModalOpen, setLastInvoiceModalOpen] = useState(false);
  const isOnline = useOnlineStatus();

  const branch = state.settings.activeBranch;
  const activeBranchInfo =
    BRANCH_CYCLE.find((b) => b.id === branch) || BRANCH_CYCLE[0];

  const navigateTo = (tab: NavTab, intent: NavIntent = {}) => {
    setActiveTab(tab);
    setNavIntent(intent);
    setIntentKey((k) => k + 1);
    setDrawerOpen(false);
  };

  // Smart Notifications: Low stock products + High-balance customers
  const lowStockAlerts = useMemo(
    () =>
      state.products
        .map((p) => ({ product: p, qty: getProductBranchStock(p, branch) }))
        .filter(({ product, qty }) => qty <= product.minStock),
    [branch, state.products],
  );

  const dueDebtAlerts = useMemo(() => {
    return state.parties
      .filter((p) => p.type === 'customer' && (branch === 'all' || p.branchId === branch))
      .map((party) => {
        const dual = computePartyBalancesByCurrency(
          party,
          state.sales,
          state.purchases,
          state.vouchers,
          state.returns,
        );
        return {
          party,
          yerBal: dual.YER.currentBalance,
          usdBal: dual.USD.currentBalance,
        };
      })
      .filter(
        ({ party, yerBal, usdBal }) =>
          yerBal > 0 && (party.creditLimit > 0 ? yerBal >= party.creditLimit * 0.75 : yerBal >= 25000) ||
          usdBal > 0,
      )
      .sort((a, b) => b.yerBal - a.yerBal);
  }, [branch, state.parties, state.purchases, state.returns, state.sales, state.vouchers]);

  const totalAlertCount = lowStockAlerts.length + dueDebtAlerts.length;

  const latestSaleInvoice = useMemo(() => {
    const scoped = state.sales.filter((s) => branch === 'all' || s.branchId === branch);
    return scoped[0] || state.sales[0] || null;
  }, [branch, state.sales]);

  const cycleBranch = (step: -1 | 1) => {
    const idx = BRANCH_CYCLE.findIndex((b) => b.id === branch);
    const currentIdx = idx === -1 ? 0 : idx;
    const nextIdx = (currentIdx + step + BRANCH_CYCLE.length) % BRANCH_CYCLE.length;
    setActiveBranch(BRANCH_CYCLE[nextIdx].id);
  };

  const handleQuickShareSummary = async () => {
    const todayKey = getIsoDateKey(new Date().toISOString());
    const todaySales = state.sales.filter(
      (s) => (branch === 'all' || s.branchId === branch) && getIsoDateKey(s.date) === todayKey,
    );
    const todayYer = todaySales
      .filter((s) => (s.currency || 'YER') === 'YER')
      .reduce((sum, s) => sum + s.total, 0);
    const cashDual = computeCashSummaryByCurrency(state, branch);

    const summaryText = [
      `🏢 ${OFFICIAL_STORE_INFO.fullName}`,
      `📍 ${BRANCH_LABELS[branch]}`,
      `📊 ملخص اليوم: ${todaySales.length} فواتير بمبلغ ${formatMoney(todayYer, 'YER')}`,
      `💵 الصناديق: ${formatMoney(cashDual.YER.netCashInDrawer, 'YER')} | ${formatMoney(cashDual.USD.netCashInDrawer, 'USD')}`,
      `⚠️ أصناف تحت الحد الأدنى: ${lowStockAlerts.length}`,
      `📞 ${OFFICIAL_STORE_INFO.phones}`,
    ].join('\n');

    if (navigator.share) {
      try {
        await navigator.share({
          title: OFFICIAL_STORE_INFO.shortName,
          text: summaryText,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(summaryText);
      notify('تم نسخ ملخص النشاط اليومي للمشاركة.');
    } catch {
      notify('تعذر النسخ التلقائي إلى الحافظة.', 'error');
    }
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <DashboardView onNavigate={navigateTo} />;
      case 'pos':
        return (
          <UnifiedInvoiceView
            key={`pos-${intentKey}`}
            initialMode={(navIntent.invoiceMode as UnifiedInvoiceMode) || 'sale'}
            initialIsReturn={Boolean(navIntent.isReturn)}
            onBack={() => navigateTo('dashboard')}
            onOpenArchive={(archiveTab) => {
              if (archiveTab === 'returns') {
                navigateTo('returns');
              } else {
                navigateTo('invoices', { invoiceTab: archiveTab });
              }
            }}
          />
        );
      case 'inventory':
        return (
          <InventoryView
            initialOnlyLowStock={Boolean(navIntent.inventoryLowStock)}
            initialOpenAdd={Boolean(navIntent.inventoryOpenAdd)}
            intentKey={intentKey}
          />
        );
      case 'invoices':
        return (
          <InvoicesAndPurchasesView
            initialTab={navIntent.invoiceTab || 'sales'}
            intentKey={intentKey}
            onNewInvoice={(mode) => navigateTo('pos', { invoiceMode: mode, isReturn: false })}
          />
        );
      case 'returns':
        return <ReturnsView />;
      case 'transfers':
        return <BranchTransfersView />;
      case 'parties':
        return (
          <PartiesLedgerView
            initialPartyType={navIntent.partyType || 'customer'}
            initialOpenVoucher={navIntent.openVoucher || null}
            intentKey={intentKey}
          />
        );
      case 'cashbox':
        return (
          <CashboxExpensesView
            initialOpenExpense={Boolean(navIntent.openExpense)}
            intentKey={intentKey}
          />
        );
      case 'reports':
        return (
          <ReportsView
            initialTab={(navIntent.reportTab as ReportTabType) || 'pnl'}
            onOpenAi={() => navigateTo('analytics')}
            onOpenParties={() => navigateTo('parties')}
            onBack={() => navigateTo('dashboard')}
          />
        );
      case 'analytics':
        return <AiAnalyticsView />;
      case 'settings':
        return <SettingsAndRbacView />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0F172A] text-slate-900 dark:text-slate-100">
      {/* 1. Top Header Bar (Glassmorphic 2027) */}
      <header className="no-print sticky top-0 z-30 h-12 sm:h-14 bg-[#F8FAFC]/85 dark:bg-[#0F172A]/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-2.5">
        {/* Right Side (RTL Start): Hamburger Menu (≡) + PBS Cube Logo + Store Name */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="فتح القائمة الجانبية"
            className="min-h-[42px] min-w-[42px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-teal-600 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-right"
          >
            <PbsHexCubeLogo size={34} className="shrink-0" />
            <span className="font-display font-extrabold text-sm sm:text-base text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
              {OFFICIAL_STORE_INFO.shortName}
            </span>
          </button>
        </div>

        {/* Left Side (RTL End): Install Prompt (when available), Notifications, Quick Share, WhatsApp, Theme Toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={() => setAlertsOpen(true)}
            aria-label="الإشعارات والتنبيهات الذكية"
            title="الإشعارات والتنبيهات الذكية"
            className="relative min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-teal-600 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
          >
            <Bell className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            {totalAlertCount > 0 && (
              <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums shadow-sm">
                {totalAlertCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleQuickShareSummary}
            aria-label="مشاركة سريعة"
            title="مشاركة ملخص اليوم السريعة"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-teal-600 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
          >
            <Share2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => setWhatsappOpen(true)}
            aria-label="واتساب وإرسال الكشوفات"
            title="واتساب للتواصل وإرسال الكشوفات"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-400 flex items-center justify-center transition-colors"
          >
            <MessageCircle className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="تبديل الوضع الليلي والنهاري"
            title="تبديل الوضع الليلي والنهاري"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-teal-600 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
          >
            {state.settings.theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 w-full max-w-6xl mx-auto p-3 sm:p-6 pb-20">
        <PWAInstallButton variant="banner" />
        {renderContent()}
      </main>

      {/* 4. Bottom Sticky Branch Bar */}
      <footer className="no-print fixed bottom-0 left-0 right-0 z-30 h-12 sm:h-14 bg-[#F8FAFC]/90 dark:bg-[#0F172A]/90 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 px-2.5 sm:px-6">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-2">
          {/* Right (RTL Start): Shortcut to Last Invoice */}
          <button
            type="button"
            onClick={() => {
              if (latestSaleInvoice) {
                setLastInvoiceModalOpen(true);
              } else {
                navigateTo('pos', { invoiceMode: 'sale' });
              }
            }}
            className="min-h-[40px] px-2.5 sm:px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-teal-600 text-xs font-bold flex items-center gap-1.5 text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 transition-colors"
          >
            <ReceiptText className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <span>{latestSaleInvoice ? 'آخر فاتورة' : 'فاتورة جديدة'}</span>
          </button>

          {/* Center: Interactive Branch / Warehouse Switcher (< فرع إب - أبلان >) */}
          <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-0.5 shadow-xs max-w-[230px] sm:max-w-xs">
            <button
              type="button"
              onClick={() => cycleBranch(-1)}
              aria-label="الفرع السابق"
              className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => cycleBranch(1)}
              className="px-2 py-1 text-xs sm:text-sm font-extrabold text-teal-700 dark:text-teal-400 whitespace-nowrap truncate"
              title="اضغط للتبديل بين الفروع والمخزن الرئيسي"
            >
              {activeBranchInfo.label}
            </button>

            <button
              type="button"
              onClick={() => cycleBranch(1)}
              aria-label="الفرع التالي"
              className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          {/* Left (RTL End): Settings, Backup & SQLite Importer */}
          <button
            type="button"
            onClick={() => navigateTo('settings')}
            className={`min-h-[40px] px-2.5 sm:px-3.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'settings'
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-teal-600 text-slate-800 dark:text-slate-100'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>الإعدادات</span>
          </button>
        </div>
      </footer>

      {/* Slide-Over Navigation Drawer (≡) */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-80 max-w-[86vw] h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl">
            <div className="px-4 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <PbsHexCubeLogo size={36} className="shrink-0" />
                <div className="min-w-0">
                  <div className="font-display font-extrabold text-sm text-teal-700 dark:text-teal-400 truncate">
                    {OFFICIAL_STORE_INFO.shortName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {ROLE_LABELS[state.settings.activeRole]} · {activeBranchInfo.label}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
                aria-label="إغلاق القائمة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {DRAWER_LINKS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-xs">
              <PWAInstallButton variant="drawer" onAfterInstall={() => setDrawerOpen(false)} />
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span>سعر الصرف اليومي</span>
                <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                  {state.settings.defaultExchangeRate} ر.ي/$
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span>المزامنة والتخزين</span>
                <span className="font-bold text-teal-700 dark:text-teal-400">
                  {state.settings.firebase.enabled ? 'محلي + Firebase' : 'محلي (Offline)'}
                </span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Smart Notifications & Alerts Modal */}
      {alertsOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2 font-display font-extrabold text-base">
                <Bell className="w-5 h-5 text-red-600" />
                <span>التنبيهات الذكية ({totalAlertCount})</span>
              </div>
              <button
                type="button"
                onClick={() => setAlertsOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {totalAlertCount === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                لا توجد نواقص مخزون أو ديون متأخرة تستدعي التنبيه حالياً.
              </div>
            ) : (
              <div className="space-y-4">
                {lowStockAlerts.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-extrabold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4" />
                        <span>أصناف وصلت للحد الأدنى ({lowStockAlerts.length})</span>
                      </h4>
                      <button
                        type="button"
                        onClick={() => {
                          setAlertsOpen(false);
                          navigateTo('inventory', { inventoryLowStock: true });
                        }}
                        className="text-xs font-bold text-teal-700 dark:text-teal-400 hover:underline"
                      >
                        عرض الكل
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                      {lowStockAlerts.slice(0, 5).map(({ product, qty }) => (
                        <div key={product.id} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                          <span className="font-semibold truncate">{product.name}</span>
                          <span className="font-bold text-red-600 dark:text-red-400 tabular-nums shrink-0">
                            {formatStockDualUnit(qty, product)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {dueDebtAlerts.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-extrabold text-rose-700 dark:text-rose-400">
                        ديون مستحقة ومتابعة ({dueDebtAlerts.length})
                      </h4>
                      <button
                        type="button"
                        onClick={() => {
                          setAlertsOpen(false);
                          navigateTo('parties', { partyType: 'customer' });
                        }}
                        className="text-xs font-bold text-teal-700 dark:text-teal-400 hover:underline"
                      >
                        فتح الديون
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                      {dueDebtAlerts.slice(0, 5).map(({ party, yerBal, usdBal }) => (
                        <div key={party.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold truncate">{party.name}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-bold tabular-nums text-amber-700 dark:text-amber-400">
                              {yerBal > 0 ? formatMoney(yerBal, 'YER') : formatMoney(usdBal, 'USD')}
                            </span>
                            {party.phone && (
                              <a
                                href={buildWhatsAppHref(
                                  party.phone,
                                  buildDebtReminderText(
                                    party,
                                    yerBal > 0 ? yerBal : usdBal,
                                    OFFICIAL_STORE_INFO.fullName,
                                    yerBal > 0 ? 'YER' : 'USD',
                                  ),
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                              >
                                واتساب
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick WhatsApp Communication & Statements Modal */}
      {whatsappOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2 font-display font-extrabold text-base text-emerald-700 dark:text-emerald-400">
                <MessageCircle className="w-5 h-5" />
                <span>التواصل وإرسال الكشوفات عبر واتساب</span>
              </div>
              <button
                type="button"
                onClick={() => setWhatsappOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <a
                href={buildWhatsAppHref(
                  '967773006364',
                  `السلام عليكم، تواصل من نظام ${OFFICIAL_STORE_INFO.shortName} (${activeBranchInfo.label})`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>مراسلة إدارة المحل (773006364)</span>
              </a>

              <button
                type="button"
                onClick={() => {
                  setWhatsappOpen(false);
                  navigateTo('parties', { partyType: 'customer' });
                }}
                className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold"
              >
                اختيار عميل لإرسال كشف حساب أو تذكير دين
              </button>

              {latestSaleInvoice && (
                <button
                  type="button"
                  onClick={() => {
                    setWhatsappOpen(false);
                    setLastInvoiceModalOpen(true);
                  }}
                  className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold"
                >
                  مشاركة آخر فاتورة ({latestSaleInvoice.invoiceNumber})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Last Invoice Modal */}
      {lastInvoiceModalOpen && latestSaleInvoice && (
        <InvoiceReceiptModal
          invoice={latestSaleInvoice}
          onClose={() => setLastInvoiceModalOpen(false)}
        />
      )}

      {/* Offline Status Pill (only visible when offline) */}
      {!isOnline && (
        <div
          role="status"
          className="no-print fixed bottom-16 right-4 z-40 flex items-center gap-2 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white shadow-lg"
        >
          <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
          <span>وضع عدم الاتصال — البيانات محفوظة محلياً</span>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`no-print fixed bottom-16 left-4 right-4 sm:left-6 sm:right-auto sm:max-w-sm z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold border ${
            toast.type === 'error'
              ? 'bg-red-600 text-white border-red-700'
              : toast.type === 'info'
                ? 'bg-slate-800 text-white border-slate-700'
                : 'bg-teal-700 text-white border-teal-800'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <AppShell />
    </StoreProvider>
  );
}
