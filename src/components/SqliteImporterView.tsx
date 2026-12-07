import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  Eye,
  FileUp,
  History,
  RotateCcw,
  Sparkles,
  TableProperties,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { ProductUnit } from '../types';
import { formatDateTime } from '../utils/accounting';
import { exportJsonBackup, triggerDownload } from '../utils/exportShare';
import {
  AccountTrack,
  applyImportAndBuildStoreState,
  generateSampleAccountingDbBlob,
  ImporterGlobalOptions,
  parseAndAnalyzeSqliteFile,
  SqliteAnalysisReport,
  TableDiagnostic,
  verifySqlEngineReady,
} from '../services/sqliteImporter';

const ALL_UNITS: ProductUnit[] = ['حبة', 'باكت', 'بندل', 'شدة', 'كيس', 'كرتون', 'كيلو', 'ربطة'];

export function SqliteImporterView() {
  const { state, rollbackSnapshot, commitSqliteImport, rollbackLastImport, notify } = useStore();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [parsing, setParsing] = useState(false);
  const [generatingSample, setGeneratingSample] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [engineStatus, setEngineStatus] = useState<'checking' | 'ready' | 'error'>('checking');
  const [engineError, setEngineError] = useState<string | null>(null);
  const [report, setReport] = useState<SqliteAnalysisReport | null>(null);
  const [previewTable, setPreviewTable] = useState<TableDiagnostic | null>(null);

  // Batch selection & overrides ONLY for remaining ambiguous accounts
  const [accountOverrides, setAccountOverrides] = useState<Record<string, AccountTrack | 'ignore'>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [options, setOptions] = useState<ImporterGlobalOptions>({
    targetBranch: 'distribute_by_warehouse',
    currencyMode: 'keep_original',
    exchangeRate: 535,
    defaultUnit: 'حبة',
    duplicatePolicy: 'merge_balance',
    useLastPurchaseCostWhenMissing: true,
  });

  const runEngineSelfTest = useCallback(async () => {
    setEngineStatus('checking');
    setEngineError(null);
    try {
      await verifySqlEngineReady();
      setEngineStatus('ready');
    } catch (err: unknown) {
      setEngineStatus('error');
      setEngineError((err as Error)?.message || 'تعذر تهيئة محرك SQLite المحلي.');
    }
  }, []);

  useEffect(() => {
    void runEngineSelfTest();
  }, [runEngineSelfTest]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParsing(true);
    try {
      const buffer = await file.arrayBuffer();
      const analyzed = await parseAndAnalyzeSqliteFile(buffer, file.name, state);
      setEngineStatus('ready');
      setEngineError(null);
      setReport(analyzed);
      setAccountOverrides({});
      setSelectedIds([]);
      setPreviewTable(null);
      notify(`تم فحص قاعدة البيانات "${file.name}" وتصنيف السجلات تلقائياً.`);
    } catch (err: unknown) {
      notify(
        (err as Error)?.message || 'تعذر قراءة ملف SQLite. تأكد أن الملف بصيغة .db أو .sqlite صالحة.',
        'error',
      );
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadSampleDb = async () => {
    setGeneratingSample(true);
    try {
      const blob = await generateSampleAccountingDbBlob();
      setEngineStatus('ready');
      setEngineError(null);
      triggerDownload(blob, 'bin-saeed-accounting-sample.db');
      notify('تم تحميل قاعدة بيانات SQLite تجريبية للاختبار.');
    } catch (err: unknown) {
      notify(`تعذر إنشاء الملف التجريبي: ${(err as Error)?.message}`, 'error');
    } finally {
      setGeneratingSample(false);
    }
  };

  const unresolvedAccounts = useMemo(() => {
    if (!report) return [];
    return report.accounts.filter((a) => {
      if (a.track !== 'ambiguous') return false;
      return !accountOverrides[a.sourceId];
    });
  }, [accountOverrides, report]);

  const resolvedOverrideAccounts = useMemo(() => {
    if (!report) return [];
    return report.accounts.filter((a) => a.track === 'ambiguous' && Boolean(accountOverrides[a.sourceId]));
  }, [accountOverrides, report]);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === unresolvedAccounts.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(unresolvedAccounts.map((a) => a.sourceId));
    }
  };

  const applyBatchTrack = (targetTrack: AccountTrack | 'ignore') => {
    if (selectedIds.length === 0) {
      notify('حدد حساباً واحداً على الأقل أولاً.', 'info');
      return;
    }
    setAccountOverrides((prev) => {
      const next = { ...prev };
      selectedIds.forEach((id) => {
        next[id] = targetTrack;
      });
      return next;
    });
    setSelectedIds([]);
    notify(`تم تصنيف ${selectedIds.length} حسابات بنجاح.`);
  };

  const dynamicTotals = useMemo(() => {
    if (!report) return null;
    let customers = report.summaryCounts.customers;
    let suppliers = report.summaryCounts.suppliers;
    let expenses = report.summaryCounts.expenses;
    let cashboxes = report.summaryCounts.cashboxes;

    resolvedOverrideAccounts.forEach((a) => {
      const ov = accountOverrides[a.sourceId];
      if (ov === 'customer') customers++;
      else if (ov === 'supplier') suppliers++;
      else if (ov === 'expense') expenses++;
      else if (ov === 'cashbox') cashboxes++;
    });

    return {
      customers,
      suppliers,
      expenses,
      cashboxes,
      products: report.summaryCounts.products,
      movements: report.summaryCounts.movements,
    };
  }, [accountOverrides, report, resolvedOverrideAccounts]);

  const handleCommitAll = async () => {
    if (!report) return;
    setCommitting(true);
    try {
      const nextState = applyImportAndBuildStoreState(report, accountOverrides, options, state);
      await commitSqliteImport(nextState, report.fileName);
      setReport(null);
      setAccountOverrides({});
      setSelectedIds([]);
    } catch (err: unknown) {
      notify((err as Error)?.message || 'حدث خطأ أثناء اعتماد الاستيراد.', 'error');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-extrabold text-base sm:text-lg text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Database className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <span>مستورد قواعد البيانات الذكي (SQLite Smart Importer)</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            قراءة فورية لملفات .db و .sqlite، فحص الجداول والأعمدة تلقائياً، وتصنيف ذكي بـ 3 مراحل مع اعتماد بضغطة واحدة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={engineStatus === 'checking' || generatingSample || parsing}
            onClick={handleDownloadSampleDb}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{generatingSample ? 'جاري التجهيز...' : 'ملف SQLite تجريبي (.db)'}</span>
          </button>

          <button
            type="button"
            disabled={engineStatus === 'checking' || parsing || generatingSample}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 whitespace-nowrap"
          >
            <FileUp className="w-4 h-4" />
            <span>
              {engineStatus === 'checking'
                ? 'جاري تجهيز المحرك...'
                : parsing
                  ? 'جاري التحليل والتصنيف...'
                  : 'رفع ملف SQLite (.db / .sqlite)'}
            </span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".db,.sqlite,.sqlite3"
            onChange={handleFileUpload}
            className="hidden"
          />
        </div>
      </div>

      {engineStatus === 'error' && engineError && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-red-700 dark:text-red-300 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>تعذر تشغيل محرك SQLite: {engineError}</span>
          </div>
          <button
            type="button"
            onClick={() => void runEngineSelfTest()}
            className="min-h-[36px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold whitespace-nowrap self-start sm:self-auto"
          >
            إعادة فحص المحرك
          </button>
        </div>
      )}

      {/* Prominent Rollback Banner */}
      {rollbackSnapshot && (
        <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <History className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs">
              <div className="font-bold text-slate-900 dark:text-slate-100">
                نقطة أمان متاحة لاستعادة الوضع قبل استيراد «{rollbackSnapshot.sourceFileName}»
              </div>
              <div className="text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
                تم حفظ النسخة الاحتياطية التلقائية في: {formatDateTime(rollbackSnapshot.savedAt)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => exportJsonBackup(rollbackSnapshot.previousState)}
              className="min-h-[40px] px-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs font-semibold whitespace-nowrap"
            >
              تنزيل النسخة الاحتياطية
            </button>
            <button
              type="button"
              onClick={rollbackLastImport}
              className="min-h-[40px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>تراجع عن آخر استيراد</span>
            </button>
          </div>
        </div>
      )}

      {/* Analysis Results */}
      {report && dynamicTotals && (
        <div className="space-y-5 pt-3 border-t border-slate-100 dark:border-slate-800">
          {/* 1. Top Diagnostic Bar of Detected Tables & Row Counts + Preview Button */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <TableProperties className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>
                  تشخيص قاعدة البيانات: {report.fileName} ({report.tableDiagnostics.length} جدول مكتشف)
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReport(null);
                  setPreviewTable(null);
                }}
                className="text-xs text-slate-500 hover:text-red-600 flex items-center gap-1"
              >
                <X className="w-4 h-4" />
                <span>إغلاق</span>
              </button>
            </div>

            {report.tableDiagnostics.length === 0 ? (
              <div className="text-xs text-red-600">لم يتم العثور على أي جداول داخل هذا الملف.</div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {report.tableDiagnostics.map((tbl) => (
                  <button
                    key={tbl.name}
                    type="button"
                    onClick={() => setPreviewTable(previewTable?.name === tbl.name ? null : tbl)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors ${
                      previewTable?.name === tbl.name
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-teal-500'
                    }`}
                  >
                    <span className="font-mono">{tbl.name}</span>
                    <span className="tabular-nums opacity-80">({tbl.rowCount})</span>
                    <Eye className="w-3.5 h-3.5 opacity-75" />
                  </button>
                ))}
              </div>
            )}

            {report.filteredSystemAccounts.length > 0 && (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                تم استبعاد {report.filteredSystemAccounts.length} حساباً شجرياً نظامياً تلقائياً (
                {report.filteredSystemAccounts.slice(0, 7).join('، ')}
                {report.filteredSystemAccounts.length > 7 ? '...' : ''}).
              </div>
            )}

            {report.aiUsed && report.aiPromotedCount > 0 && (
              <div className="text-xs text-teal-700 dark:text-teal-400 font-semibold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  صنّف الذكاء الاصطناعي {report.aiPromotedCount} حسابات تلقائياً في المرحلة الثالثة.
                </span>
              </div>
            )}

            {report.aiWarning && (
              <div className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{report.aiWarning}</span>
              </div>
            )}
          </div>

          {/* Interactive Table Data Preview Drawer */}
          {previewTable && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="font-bold">
                  معاينة بيانات الجدول: <span className="font-mono">{previewTable.name}</span> (أول{' '}
                  {previewTable.sampleRows.length} من أصل {previewTable.rowCount} سجل)
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewTable(null)}
                  className="text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  إخفاء المعاينة
                </button>
              </div>
              {previewTable.sampleRows.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">هذا الجدول فارغ.</div>
              ) : (
                <div className="overflow-x-auto max-h-64">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                        {previewTable.columns.map((col) => (
                          <th key={col} className="py-2 px-3 text-right font-mono font-semibold whitespace-nowrap">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {previewTable.sampleRows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {previewTable.columns.map((col) => (
                            <td key={col} className="py-2 px-3 whitespace-nowrap max-w-[200px] truncate">
                              {String(row[col] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 2. Simplified Summary Banner + Big Green 1-Click Commit Button */}
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/25 p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-extrabold text-base">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>
                    تم التعرف تلقائياً على: {dynamicTotals.customers} عميلاً، {dynamicTotals.suppliers} مورداً،{' '}
                    {dynamicTotals.products} صنفاً، {dynamicTotals.expenses} بنود مصروفات،{' '}
                    {dynamicTotals.movements} حركة
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  يُحفظ تلقائياً نسخة احتياطية كاملة قبل الدمج، مع إمكانية التراجع بضغطة واحدة.
                </p>
              </div>

              <button
                type="button"
                disabled={committing}
                onClick={handleCommitAll}
                className="min-h-[50px] px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-sm sm:text-base whitespace-nowrap shrink-0 shadow-sm"
              >
                {committing ? 'جاري التوريد...' : 'اعتماد واستيراد الكل فوراً'}
              </button>
            </div>

            {/* Compact Global Import Settings */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-emerald-200/70 dark:border-emerald-900/60">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  توجيه الفرع
                </label>
                <select
                  value={options.targetBranch}
                  onChange={(e) =>
                    setOptions({
                      ...options,
                      targetBranch: e.target.value as ImporterGlobalOptions['targetBranch'],
                    })
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  <option value="distribute_by_warehouse">توزيع تلقائي حسب المخزن</option>
                  <option value="ibb">فرع إب - أبلان</option>
                  <option value="qaida">فرع القاعدة</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  تعارض الأسماء المكررة
                </label>
                <select
                  value={options.duplicatePolicy}
                  onChange={(e) =>
                    setOptions({
                      ...options,
                      duplicatePolicy: e.target.value as ImporterGlobalOptions['duplicatePolicy'],
                    })
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  <option value="merge_balance">دمج وتحديث الرصيد/الكمية</option>
                  <option value="update_info_keep_balance">تحديث البيانات مع إبقاء الرصيد</option>
                  <option value="create_new">إنشاء سجل جديد منفصل</option>
                  <option value="skip">تخطي المكرر</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  وحدة افتراضية عند النقص
                </label>
                <select
                  value={options.defaultUnit}
                  onChange={(e) =>
                    setOptions({ ...options, defaultUnit: e.target.value as ProductUnit })
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  {ALL_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              {report.hasUsdRecords ? (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    العملات (YER / USD)
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={options.currencyMode}
                      onChange={(e) =>
                        setOptions({
                          ...options,
                          currencyMode: e.target.value as ImporterGlobalOptions['currencyMode'],
                        })
                      }
                      className="flex-1 min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    >
                      <option value="keep_original">بكل عملة أصلية</option>
                      <option value="convert_to_yer">تحويل للريال بسعر:</option>
                    </select>
                    {options.currencyMode === 'convert_to_yer' && (
                      <input
                        type="number"
                        min="1"
                        value={options.exchangeRate}
                        onChange={(e) =>
                          setOptions({ ...options, exchangeRate: Number(e.target.value) || 535 })
                        }
                        className="w-20 min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-center tabular-nums"
                      />
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-end">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 min-h-[38px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.useLastPurchaseCostWhenMissing}
                      onChange={(e) =>
                        setOptions({ ...options, useLastPurchaseCostWhenMissing: e.target.checked })
                      }
                      className="w-4 h-4 accent-teal-700"
                    />
                    <span>اعتماد التكلفة من آخر شراء عند النقص</span>
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* 3. Needs Your Review List (ONLY the few unresolved accounts with Checkboxes + Batch Buttons) */}
          {unresolvedAccounts.length > 0 && (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50/30 dark:bg-amber-950/10 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">
                    تحتاج مراجعتك ({unresolvedAccounts.length} حسابات فقط لم تُحسم تلقائياً)
                  </h4>
                  <p className="text-xs text-slate-500">
                    حدد الحسابات من المربعات ثم اختر التصنيف الجماعي دفعة واحدة.
                  </p>
                </div>

                {/* Batch Action Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyBatchTrack('customer')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold whitespace-nowrap"
                  >
                    تعيين المحدد كـ عملاء
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBatchTrack('supplier')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 text-xs font-bold whitespace-nowrap"
                  >
                    تعيين المحدد كـ موردين
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBatchTrack('expense')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold whitespace-nowrap"
                  >
                    كمصروفات
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBatchTrack('ignore')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 bg-white dark:bg-slate-900 text-xs font-semibold whitespace-nowrap"
                  >
                    تجاهل المحدد
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                <label className="px-4 py-2.5 flex items-center gap-3 bg-slate-50 dark:bg-slate-950 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={
                      unresolvedAccounts.length > 0 &&
                      selectedIds.length === unresolvedAccounts.length
                    }
                    onChange={toggleSelectAll}
                    className="w-4 h-4 accent-teal-700"
                  />
                  <span>تحديد الكل ({unresolvedAccounts.length})</span>
                </label>

                {unresolvedAccounts.map((acc) => {
                  const checked = selectedIds.includes(acc.sourceId);
                  return (
                    <label
                      key={acc.sourceId}
                      className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectId(acc.sourceId)}
                          className="w-4 h-4 accent-teal-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                            {acc.name}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {acc.ancestryPath || acc.groupName || 'بدون شجرة محددة'}
                            {acc.phone ? ` · ${acc.phone}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="text-left text-xs font-bold tabular-nums shrink-0">
                        {acc.balance.toLocaleString('en-US')} {acc.currency}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
