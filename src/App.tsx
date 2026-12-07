import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  Boxes,
  FileSpreadsheet,
  LayoutDashboard,
  Moon,
  RotateCcw,
  Settings,
  ShoppingCart,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { StoreProvider, useStore } from './context/StoreContext';
import { BranchFilter } from './types';
import { BRANCH_LABELS, ROLE_LABELS } from './data/seedData';
import { DashboardView, NavTab } from './components/DashboardView';
import { InventoryView } from './components/InventoryView';
import { InvoicesAndPurchasesView, QuickPosView } from './components/PosAndInvoicesView';
import { ReturnsView } from './components/ReturnsView';
import { BranchTransfersView } from './components/BranchTransfersView';
import { PartiesLedgerView } from './components/PartiesLedgerView';
import { CashboxExpensesView } from './components/CashboxExpensesView';
import { AiAnalyticsView } from './components/AiAnalyticsView';
import { SettingsAndRbacView } from './components/SettingsAndRbacView';
import { OFFICIAL_STORE_INFO, PbsHexCubeLogo } from './components/BrandLogo';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
  { id: 'pos', label: 'نقطة البيع', icon: ShoppingCart },
  { id: 'inventory', label: 'المخزون', icon: Boxes },
  { id: 'invoices', label: 'الفواتير والمشتريات', icon: FileSpreadsheet },
  { id: 'returns', label: 'المردودات', icon: RotateCcw },
  { id: 'transfers', label: 'تحويل الفروع', icon: ArrowLeftRight },
  { id: 'parties', label: 'الديون والسندات', icon: Users },
  { id: 'cashbox', label: 'الصناديق والمصروفات', icon: Banknote },
  { id: 'analytics', label: 'المحلل الذكي', icon: Sparkles },
  { id: 'settings', label: 'الإعدادات', icon: Settings },
];

const MOBILE_BOTTOM_TABS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
  { id: 'pos', label: 'بيع سريع', icon: ShoppingCart },
  { id: 'inventory', label: 'المخزون', icon: Boxes },
  { id: 'parties', label: 'الديون', icon: Users },
  { id: 'settings', label: 'المزيد', icon: Settings },
];

function AppShell() {
  const { state, toast, setActiveBranch, toggleTheme } = useStore();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <DashboardView onNavigate={setActiveTab} />;
      case 'pos':
        return <QuickPosView />;
      case 'inventory':
        return <InventoryView />;
      case 'invoices':
        return <InvoicesAndPurchasesView />;
      case 'returns':
        return <ReturnsView />;
      case 'transfers':
        return <BranchTransfersView />;
      case 'parties':
        return <PartiesLedgerView />;
      case 'cashbox':
        return <CashboxExpensesView />;
      case 'analytics':
        return <AiAnalyticsView />;
      case 'settings':
        return <SettingsAndRbacView />;
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar (260px) */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 h-screen">
        <div className="px-4 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
          <PbsHexCubeLogo size={38} className="shrink-0" />
          <div className="min-w-0">
            <div className="font-display font-extrabold text-base text-teal-700 dark:text-teal-400 truncate">
              {OFFICIAL_STORE_INFO.shortName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              للتجارة والتعبئة والتغليف
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[42px] flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>الصلاحية</span>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="font-bold text-teal-700 dark:text-teal-400 hover:underline"
            >
              {ROLE_LABELS[state.settings.activeRole]}
            </button>
          </div>
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>سعر الصرف اليومي</span>
            <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">
              {state.settings.defaultExchangeRate} ر.ي/$
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>التخزين</span>
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {state.settings.firebase.enabled ? 'محلي + Firebase' : 'محلي (Offline)'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Sticky Top Bar */}
        <header className="no-print sticky top-0 z-30 h-13 lg:h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-3">
          {/* Brand on mobile / Section title on desktop */}
          <div className="flex items-center gap-2 min-w-0">
            <PbsHexCubeLogo size={28} className="lg:hidden shrink-0" />
            <span className="lg:hidden font-display font-extrabold text-sm sm:text-base text-teal-700 dark:text-teal-400 whitespace-nowrap truncate">
              {OFFICIAL_STORE_INFO.shortName}
            </span>
            <span className="hidden lg:inline font-display font-bold text-base text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </span>
          </div>

          {/* Branch Switcher + Theme Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="تبديل الفرع"
              value={state.settings.activeBranch}
              onChange={(e) => setActiveBranch(e.target.value as BranchFilter)}
              className="min-h-[38px] lg:min-h-[40px] px-2.5 sm:px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100"
            >
              <option value="ibb">{BRANCH_LABELS.ibb}</option>
              <option value="qaida">{BRANCH_LABELS.qaida}</option>
              <option value="all">{BRANCH_LABELS.all}</option>
            </select>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="تبديل الوضع الليلي والنهاري"
              className="min-h-[38px] min-w-[38px] lg:min-h-[40px] lg:min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {state.settings.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>

        {/* Mobile Quick Sub-Nav */}
        <div className="no-print lg:hidden px-3 pt-2.5 flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'invoices', label: 'الفواتير والمشتريات' },
              { id: 'returns', label: 'المردودات' },
              { id: 'transfers', label: 'تحويل الفروع' },
              { id: 'cashbox', label: 'الصناديق والمصروفات' },
              { id: 'analytics', label: 'المحلل الذكي' },
            ] as Array<{ id: NavTab; label: string }>
          ).map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => setActiveTab(sub.id)}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border ${
                activeTab === sub.id
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {sub.label}
            </button>
          ))}
        </div>

        {/* Workspace Content */}
        <main className="flex-1 p-3 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {renderContent()}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation */}
      <nav className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 h-15 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center">
        {MOBILE_BOTTOM_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                active
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`no-print fixed bottom-20 lg:bottom-6 left-4 right-4 sm:left-6 sm:right-auto sm:max-w-sm z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold border ${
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
