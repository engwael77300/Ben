import React, { useRef, useState } from 'react';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  Lock,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BranchId, CurrencyCode, PermissionSet, RoleId } from '../types';
import { ROLE_LABELS } from '../data/seedData';
import { testFirebaseConnection } from '../services/firebaseSync';
import { exportJsonBackup } from '../utils/exportShare';
import { SqliteImporterView } from './SqliteImporterView';
import { PWAInstallButton } from './PWAInstallButton';
import { usePWAInstall } from '../hooks/usePWAInstall';

const PERMISSION_LABELS: Array<{ key: keyof PermissionSet; label: string; desc: string }> = [
  {
    key: 'showCostAndProfit',
    label: 'إظهار سعر التكلفة والأرباح',
    desc: 'السماح برؤية أسعار الشراء وهوامش الربح وصافي الربح اليومي.',
  },
  {
    key: 'editPricesDuringSale',
    label: 'تعديل الأسعار أثناء البيع',
    desc: 'السماح بتغيير سعر الوحدة يدوياً داخل سلة نقطة البيع.',
  },
  {
    key: 'deleteInvoices',
    label: 'حذف الفواتير والمصروفات',
    desc: 'إلغاء الفواتير المعتمدة وإرجاع الكميات للمخزون.',
  },
  {
    key: 'viewCashBox',
    label: 'الاطلاع على الصندوق العام',
    desc: 'فتح شاشة الصندوق وتقرير الإغلاق اليومي والمصروفات.',
  },
  {
    key: 'allowCreditSales',
    label: 'البيع الآجل للعملاء',
    desc: 'السماح بإصدار فواتير آجلة وترحيلها لحساب العميل.',
  },
  {
    key: 'manageInventoryAndPurchases',
    label: 'إدارة المخزون والمشتريات والتحويلات',
    desc: 'إضافة وتعديل الأصناف وتسجيل فواتير المشتريات والتحويل بين الفروع.',
  },
  {
    key: 'manageCreditLimits',
    label: 'تحديد سقف الدين للعملاء',
    desc: 'تعديل الحد الائتماني الأقصى لكل عميل.',
  },
  {
    key: 'manageSettingsAndBackup',
    label: 'إعدادات النظام والنسخ الاحتياطي',
    desc: 'إدارة الربط السحابي وتصدير/مسح البيانات.',
  },
];

export function SettingsAndRbacView() {
  const {
    state,
    activePermissions,
    isSyncing,
    switchRole,
    updatePermissions,
    updateSettings,
    clearDemoData,
    restoreDemoData,
    importFullState,
    syncPushToCloud,
    syncPullFromCloud,
    notify,
  } = useStore();

  const [pinModalRole, setPinModalRole] = useState<RoleId | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [testingFb, setTestingFb] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fbDraft, setFbDraft] = useState(state.settings.firebase);
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();

  const handleRoleClick = (targetRole: RoleId) => {
    if (targetRole === state.settings.activeRole) return;
    const requiredPin = state.settings.rolePins[targetRole];
    if (requiredPin) {
      setPinInput('');
      setPinModalRole(targetRole);
      return;
    }
    switchRole(targetRole);
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinModalRole) return;
    const res = switchRole(pinModalRole, pinInput);
    if (!res.ok) {
      notify(res.error || 'رمز المرور غير صحيح', 'error');
      return;
    }
    setPinModalRole(null);
  };

  const handleSaveFirebase = async (testFirst: boolean) => {
    updateSettings({ firebase: fbDraft });
    if (!testFirst) {
      notify('تم حفظ إعدادات Firebase محلياً.');
      return;
    }
    setTestingFb(true);
    try {
      await testFirebaseConnection(fbDraft);
      updateSettings({ firebase: { ...fbDraft, enabled: true } });
      setFbDraft((prev) => ({ ...prev, enabled: true }));
      notify('تم الاتصال بقاعدة بيانات Firebase بنجاح وتفعيل المزامنة.');
    } catch (err: unknown) {
      notify((err as Error)?.message || 'فشل اختبار الاتصال بـ Firebase.', 'error');
    } finally {
      setTestingFb(false);
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.products) || !parsed.settings) {
        notify('ملف النسخة الاحتياطية غير صالح.', 'error');
        return;
      }
      importFullState(parsed);
    } catch {
      notify('تعذر قراءة ملف JSON.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateOpeningCash = (branchId: BranchId, curr: CurrencyCode, val: number) => {
    const currentMap = state.settings.openingCashByBranchAndCurrency || {
      ibb: { YER: state.settings.openingCashByBranch.ibb || 0, USD: 0 },
      qaida: { YER: state.settings.openingCashByBranch.qaida || 0, USD: 0 },
    };
    const nextMap = {
      ...currentMap,
      [branchId]: {
        ...currentMap[branchId],
        [curr]: val,
      },
    };
    updateSettings({
      openingCashByBranchAndCurrency: nextMap,
      openingCashByBranch: {
        ...state.settings.openingCashByBranch,
        [branchId]: curr === 'YER' ? val : state.settings.openingCashByBranch[branchId],
      },
    });
  };

  const isOwner = state.settings.activeRole === 'owner';

  const openingIbbYer =
    state.settings.openingCashByBranchAndCurrency?.ibb?.YER ??
    state.settings.openingCashByBranch.ibb;
  const openingIbbUsd = state.settings.openingCashByBranchAndCurrency?.ibb?.USD ?? 0;
  const openingQaidaYer =
    state.settings.openingCashByBranchAndCurrency?.qaida?.YER ??
    state.settings.openingCashByBranch.qaida;
  const openingQaidaUsd = state.settings.openingCashByBranchAndCurrency?.qaida?.USD ?? 0;

  return (
    <div className="space-y-6">
      {/* Role Switcher Card */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-extrabold text-lg text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <span>تبديل الدور الوظيفي ونظام الصلاحيات</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              الدور النشط حالياً: <strong>{ROLE_LABELS[state.settings.activeRole]}</strong> (رمز المالك الافتراضي: 1234)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(['owner', 'manager', 'sales'] as RoleId[]).map((role) => {
            const active = state.settings.activeRole === role;
            const hasPin = Boolean(state.settings.rolePins[role]);
            return (
              <button
                key={role}
                type="button"
                onClick={() => handleRoleClick(role)}
                className={`min-h-[56px] p-4 rounded-xl border text-right flex items-center justify-between transition-all ${
                  active
                    ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30 text-teal-800 dark:text-teal-300'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-teal-500'
                }`}
              >
                <div>
                  <div className="font-bold text-sm">{ROLE_LABELS[role]}</div>
                  <div className="text-[11px] text-slate-500">
                    {role === 'owner'
                      ? 'تحكم كامل بالنظام'
                      : role === 'manager'
                        ? 'إدارة فرع ومشتريات'
                        : 'بيع سريع وتحصيل'}
                  </div>
                </div>
                {hasPin && <Lock className="w-4 h-4 text-slate-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      </section>

      {/* Owner-Only Granular Permissions Matrix */}
      {isOwner ? (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div>
            <h3 className="font-extrabold text-base">لوحة تحكم المالك — تفعيل/إيقاف الصلاحيات بدقة</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              يتم تطبيق التغييرات فوراً على واجهة المدير وموظف المبيعات.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-xs">
                  <th className="py-2.5 px-2 text-right font-semibold">الصلاحية</th>
                  <th className="py-2.5 px-3 text-center font-semibold">المدير</th>
                  <th className="py-2.5 px-3 text-center font-semibold">موظف المبيعات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {PERMISSION_LABELS.map((perm) => (
                  <tr key={perm.key}>
                    <td className="py-3 px-2">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{perm.label}</div>
                      <div className="text-xs text-slate-500">{perm.desc}</div>
                    </td>
                    {(['manager', 'sales'] as const).map((r) => {
                      const enabled = state.permissions[r][perm.key];
                      return (
                        <td key={r} className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => updatePermissions(r, { [perm.key]: !enabled })}
                            className={`min-h-[36px] min-w-[68px] px-3 rounded-lg text-xs font-bold transition-colors ${
                              enabled
                                ? 'bg-teal-700 text-white'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {enabled ? 'مفعل' : 'معطل'}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Role PIN Configuration */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(['owner', 'manager', 'sales'] as RoleId[]).map((r) => (
              <div key={r}>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  رمز PIN لدور {ROLE_LABELS[r]} (اتركه فارغاً بدون قفل)
                </label>
                <input
                  type="text"
                  value={state.settings.rolePins[r]}
                  onChange={(e) =>
                    updateSettings({
                      rolePins: { ...state.settings.rolePins, [r]: e.target.value },
                    })
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
                />
              </div>
            ))}
          </div>
        </section>
      ) : (
        <div className="rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-600 dark:text-slate-400">
          تعديل مصفوفة الصلاحيات متاح حصراً عند التبديل إلى دور <strong>المالك</strong>.
        </div>
      )}

      {/* Store Settings, Daily Exchange Rate & Dual Opening Cash */}
      {activePermissions.manageSettingsAndBackup && (
        <>
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="font-extrabold text-base">
              إعدادات المتجر وسعر الصرف اليومي والأرصدة الافتتاحية للصناديق
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">اسم المتجر الرسمي</label>
                <input
                  type="text"
                  value={state.settings.storeName}
                  onChange={(e) => updateSettings({ storeName: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-teal-700 dark:text-teal-400 mb-1">
                  سعر الصرف الافتراضي اليومي (1 USD = ؟ YER)
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={state.settings.defaultExchangeRate}
                  onChange={(e) =>
                    updateSettings({ defaultExchangeRate: Math.max(1, Number(e.target.value) || 535) })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-teal-300 dark:border-teal-800 bg-slate-50 dark:bg-slate-950 text-sm font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">العملة الأساسية</label>
                <input
                  type="text"
                  value={state.settings.currency}
                  onChange={(e) => updateSettings({ currency: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  صندوق إب الافتتاحي (YER)
                </label>
                <input
                  type="number"
                  value={openingIbbYer}
                  onChange={(e) => updateOpeningCash('ibb', 'YER', Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  صندوق إب الافتتاحي (USD)
                </label>
                <input
                  type="number"
                  step="any"
                  value={openingIbbUsd}
                  onChange={(e) => updateOpeningCash('ibb', 'USD', Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  صندوق القاعدة الافتتاحي (YER)
                </label>
                <input
                  type="number"
                  value={openingQaidaYer}
                  onChange={(e) => updateOpeningCash('qaida', 'YER', Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  صندوق القاعدة الافتتاحي (USD)
                </label>
                <input
                  type="number"
                  step="any"
                  value={openingQaidaUsd}
                  onChange={(e) => updateOpeningCash('qaida', 'USD', Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
            </div>
          </section>

          {/* Dual Storage & Firebase Cloud Sync */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold text-base flex items-center gap-2">
                  <Cloud className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                  <span>التخزين المزدوج والمزامنة السحابية (Firebase Firestore)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  تُحفظ جميع البيانات تلقائياً في المتصفح (IndexedDB) للعمل دون إنترنت. أدخل مفاتيح مشروع Firebase أدناه فقط إذا رغبت بالمزامنة السحابية بين الأجهزة.
                </p>
              </div>
              <span className="text-xs font-bold text-teal-700 dark:text-teal-400 shrink-0">
                {state.settings.firebase.enabled ? 'المزامنة السحابية مفعلة' : 'وضع العمل المحلي (Offline-First)'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Firebase API Key</label>
                <input
                  type="text"
                  value={fbDraft.apiKey}
                  onChange={(e) => setFbDraft({ ...fbDraft, apiKey: e.target.value })}
                  placeholder="AIzaSy..."
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Project ID</label>
                <input
                  type="text"
                  value={fbDraft.projectId}
                  onChange={(e) => setFbDraft({ ...fbDraft, projectId: e.target.value })}
                  placeholder="my-plastic-erp"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Auth Domain</label>
                <input
                  type="text"
                  value={fbDraft.authDomain}
                  onChange={(e) => setFbDraft({ ...fbDraft, authDomain: e.target.value })}
                  placeholder="project.firebaseapp.com"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">App ID</label>
                <input
                  type="text"
                  value={fbDraft.appId}
                  onChange={(e) => setFbDraft({ ...fbDraft, appId: e.target.value })}
                  placeholder="1:123456:web:abcdef"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">اسم المجموعة (Collection)</label>
                <input
                  type="text"
                  value={fbDraft.collectionPrefix}
                  onChange={(e) => setFbDraft({ ...fbDraft, collectionPrefix: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={testingFb}
                onClick={() => handleSaveFirebase(true)}
                className="min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold"
              >
                {testingFb ? 'جاري الاختبار...' : 'حفظ واختبار الاتصال'}
              </button>
              <button
                type="button"
                disabled={isSyncing || !fbDraft.projectId}
                onClick={syncPushToCloud}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <CloudUpload className="w-4 h-4" />
                <span>رفع للسحابة</span>
              </button>
              <button
                type="button"
                disabled={isSyncing || !fbDraft.projectId}
                onClick={syncPullFromCloud}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <CloudDownload className="w-4 h-4" />
                <span>سحب من السحابة</span>
              </button>
            </div>
          </section>

          {/* SQLite Smart Importer */}
          <SqliteImporterView />

          {/* PWA Mobile App Installation */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-slate-100">
                تطبيق الهاتف والعمل دون إنترنت (PWA)
              </h3>
              <p className="text-xs text-slate-500">
                {isInstalled
                  ? 'التطبيق مثبّت ويعمل بوضع ملء الشاشة المستقل (Standalone) مع دعم كامل للعمل بدون إنترنت.'
                  : isInstallable || isIOS
                    ? 'يمكنك تثبيت «بلاستيك بن سعيد» على الشاشة الرئيسية لهاتفك ليفتح فوراً بملء الشاشة حتى عند انقطاع الإنترنت.'
                    : 'يتم تخزين ملفات النظام والبيانات محلياً (Service Worker + IndexedDB) لضمان فتح التطبيق فوراً دون إنترنت.'}
              </p>
            </div>
            <div className="shrink-0">
              {isInstalled ? (
                <span className="inline-flex items-center px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 text-xs font-extrabold border border-emerald-200 dark:border-emerald-900">
                  مثبّت على الجهاز
                </span>
              ) : (
                <PWAInstallButton variant="card" />
              )}
            </div>
          </section>

          {/* Backup & Sample Data Controls */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="font-extrabold text-base">النسخ الاحتياطي وإدارة البيانات التجريبية</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => {
                  exportJsonBackup(state);
                  notify('تم تحميل ملف النسخة الاحتياطية JSON.');
                }}
                className="min-h-[48px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>تصدير نسخة احتياطية JSON</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Upload className="w-4 h-4" />
                <span>استيراد نسخة JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportJson}
                className="hidden"
              />

              <button
                type="button"
                onClick={restoreDemoData}
                className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-4 h-4" />
                <span>استعادة البيانات التجريبية</span>
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="min-h-[48px] px-4 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-bold flex items-center justify-center gap-2 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>مسح البيانات التجريبية</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      clearDemoData();
                      setConfirmClear(false);
                    }}
                    className="flex-1 min-h-[48px] px-3 rounded-xl bg-red-600 text-white text-xs font-bold"
                  >
                    تأكيد المسح الكامل
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="min-h-[48px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  >
                    إلغاء
                  </button>
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* Role PIN Modal */}
      {pinModalRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <form
            onSubmit={handlePinSubmit}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <h3 className="font-extrabold text-base">
              أدخل رمز المرور (PIN) لدور {ROLE_LABELS[pinModalRole]}
            </h3>
            <input
              type="password"
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="رمز المرور..."
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-center text-lg font-mono tracking-widest"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPinModalRole(null)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 rounded-xl bg-teal-700 text-white text-xs font-bold"
              >
                دخول
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
