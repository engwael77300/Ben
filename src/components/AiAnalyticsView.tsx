import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowUpCircle,
  MessageCircle,
  PackageSearch,
  RefreshCw,
  Sparkles,
  TrendingDown,
  Users,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { AIAnalyticsResult } from '../types';
import { BRANCH_LABELS } from '../data/seedData';
import { computePartyBalance, formatMoney, getProductBranchStock } from '../utils/accounting';
import { buildWhatsAppHref } from '../utils/exportShare';

export function AiAnalyticsView() {
  const { state, notify } = useStore();
  const branch = state.settings.activeBranch;
  const currency = state.settings.currency;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AIAnalyticsResult | null>(null);
  const [activeReportTab, setActiveReportTab] = useState<'all' | 'reorder' | 'slow' | 'debt'>('all');

  const runAnalysis = async (focus: 'all' | 'reorder' | 'slow' | 'debt') => {
    setActiveReportTab(focus);
    setLoading(true);
    setError(null);

    try {
      const nowMs = Date.now();
      const filteredSales = state.sales.filter((s) => branch === 'all' || s.branchId === branch);

      // Compute velocity & last sale date per product
      const productsSummary = state.products.map((p) => {
        const stock = getProductBranchStock(p, branch);
        const itemSales = filteredSales.flatMap((s) =>
          s.items
            .filter((it) => it.productId === p.id)
            .map((it) => ({ date: s.date, qty: it.quantity })),
        );
        const totalSold30d = itemSales
          .filter((x) => nowMs - new Date(x.date).getTime() <= 30 * 86400000)
          .reduce((sum, x) => sum + x.qty, 0);
        const lastSaleDate = itemSales.map((x) => x.date).sort().pop();
        const daysSinceLastSale = lastSaleDate
          ? Math.max(0, Math.floor((nowMs - new Date(lastSaleDate).getTime()) / 86400000))
          : 60;

        return {
          productId: p.id,
          productName: p.name,
          category: p.category,
          unit: p.unit,
          branchName: BRANCH_LABELS[branch],
          currentStock: stock,
          minStock: p.minStock,
          costPrice: p.costPrice,
          wholesalePrice: p.wholesalePrice,
          soldLast30Days: totalSold30d,
          daysSinceLastSale,
          tiedCapital: stock * p.costPrice,
        };
      });

      const salesSummary = {
        totalInvoices: filteredSales.length,
        totalRevenue: filteredSales.reduce((sum, s) => sum + s.total, 0),
        totalProfit: filteredSales.reduce((sum, s) => sum + s.netProfit, 0),
      };

      const debtsSummary = state.parties
        .filter((p) => p.type === 'customer' && (branch === 'all' || p.branchId === branch))
        .map((p) => {
          const bal = computePartyBalance(
            p,
            state.sales,
            state.purchases,
            state.vouchers,
            state.returns,
          );
          const daysOverdue = Math.max(
            0,
            Math.floor((nowMs - new Date(bal.lastActivityDate).getTime()) / 86400000),
          );
          return {
            partyId: p.id,
            partyName: p.name,
            branchName: BRANCH_LABELS[p.branchId],
            phone: p.phone,
            balance: bal.currentBalance,
            creditLimit: p.creditLimit,
            daysOverdue,
          };
        })
        .filter((d) => d.balance > 0);

      const focusLabelMap = {
        all: 'تقرير شامل: إعادة الطلب + تنشيط الأصناف الراكدة + أولويات تحصيل الديون',
        reorder: 'توصيات إعادة الطلب العاجلة للأصناف القريبة من النفاد',
        slow: 'تحليل الأصناف الراكدة واقتراح عروض تصريف سريعة',
        debt: 'ترتيب أولويات تحصيل الديون وصياغة رسائل تذكير ودية',
      };

      const res = await fetch('/api/analytics/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branchLabel: BRANCH_LABELS[branch],
          currency,
          reportFocus: focusLabelMap[focus],
          productsSummary,
          salesSummary,
          debtsSummary,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'تعذر إتمام التحليل الذكي.');
      }

      setResult(data as AIAnalyticsResult);
      notify('تم توليد التقرير الذكي بنجاح.');
    } catch (err: unknown) {
      const message = (err as Error)?.message || 'حدث خطأ أثناء الاتصال بالمحلل الذكي.';
      setError(message);
      notify(message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Action Trigger Panel */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                المحلل الذكي المدمج ({BRANCH_LABELS[branch]})
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              تحليل فوري لحركة المخزون، الأصناف الراكدة، وأولويات تحصيل ديون العملاء عبر محرك Gemini AI.
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => runAnalysis('all')}
            className="min-h-[48px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'جاري التحليل...' : 'تشغيل التحليل الشامل'}</span>
          </button>
        </div>

        {/* 3 Specialized Report Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={() => runAnalysis('reorder')}
            className={`min-h-[48px] px-4 rounded-xl border text-right flex items-center gap-3 transition-colors ${
              activeReportTab === 'reorder' && result
                ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-teal-500'
            }`}
          >
            <ArrowUpCircle className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
            <div>
              <div className="font-bold text-sm">أ) توصيات إعادة الطلب</div>
              <div className="text-[11px] text-slate-500">الأصناف القريبة من النفاد وسرعة السحب</div>
            </div>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => runAnalysis('slow')}
            className={`min-h-[48px] px-4 rounded-xl border text-right flex items-center gap-3 transition-colors ${
              activeReportTab === 'slow' && result
                ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-teal-500'
            }`}
          >
            <TrendingDown className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <div className="font-bold text-sm">ب) تنشيط الأصناف الراكدة</div>
              <div className="text-[11px] text-slate-500">اقتراح عروض تصريف سريعة</div>
            </div>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => runAnalysis('debt')}
            className={`min-h-[48px] px-4 rounded-xl border text-right flex items-center gap-3 transition-colors ${
              activeReportTab === 'debt' && result
                ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-teal-500'
            }`}
          >
            <Users className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" />
            <div>
              <div className="font-bold text-sm">ج) أولويات تحصيل الديون</div>
              <div className="text-[11px] text-slate-500">ترتيب المتأخرين حسب المبلغ والمدة</div>
            </div>
          </button>
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div className="rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-4 flex items-start gap-3 text-sm text-red-700 dark:text-red-300">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">تعذر تشغيل المحلل الذكي</div>
            <p className="mt-1 text-xs">{error}</p>
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-44 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
            <div className="h-44 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
          </div>
        </div>
      )}

      {/* Empty Initial State */}
      {!loading && !result && !error && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
          <PackageSearch className="w-10 h-10 text-teal-600 dark:text-teal-400 mx-auto" />
          <h3 className="font-bold text-base">جاهز لتحليل بيانات متجر بن سعيد</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            اضغط على «تشغيل التحليل الشامل» أو اختر أي تقرير من الأعلى لتحليل بيانات المخزون والمبيعات والديون الفعلية الآن.
          </p>
        </div>
      )}

      {/* AI Results */}
      {!loading && result && (
        <div className="space-y-6">
          {result.executiveSummary && (
            <div className="rounded-2xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900 p-5">
              <div className="text-xs font-bold text-teal-700 dark:text-teal-400 mb-1">
                الخلاصة التنفيذية الذكية
              </div>
              <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                {result.executiveSummary}
              </p>
            </div>
          )}

          {/* Report A: Reorder Recommendations */}
          {(activeReportTab === 'all' || activeReportTab === 'reorder') && (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-slate-100">
                أ) توصيات إعادة الطلب ({result.reorderRecommendations?.length || 0})
              </h3>
              {!result.reorderRecommendations?.length ? (
                <p className="text-xs text-slate-500">لا توجد نواقص عاجلة لإعادة الطلب حالياً.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {result.reorderRecommendations.map((item, idx) => (
                    <div
                      key={`${item.productId}-${idx}`}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-sm">{item.productName}</div>
                        <span className="text-xs font-bold text-amber-700 dark:text-amber-400 shrink-0">
                          {item.urgency}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
                        <span>الرصيد: {item.currentStock}</span>
                        <span aria-hidden="true">·</span>
                        <span>الحد: {item.minStock}</span>
                        <span aria-hidden="true">·</span>
                        <span>السحب: {item.dailyVelocity}</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{item.reason}</p>
                      <div className="pt-1 text-xs font-extrabold text-teal-700 dark:text-teal-400 tabular-nums">
                        الكمية المقترح طلبها: {item.suggestedOrderQty}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Report B: Slow Moving Activation */}
          {(activeReportTab === 'all' || activeReportTab === 'slow') && (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-slate-100">
                ب) تنشيط الأصناف الراكدة ({result.slowMovingActivation?.length || 0})
              </h3>
              {!result.slowMovingActivation?.length ? (
                <p className="text-xs text-slate-500">حركة الأصناف نشطة ولا توجد بضاعة راكدة مقلقة.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {result.slowMovingActivation.map((item, idx) => (
                    <div
                      key={`${item.productId}-${idx}`}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-sm">{item.productName}</div>
                        <span className="text-xs text-slate-500 tabular-nums shrink-0">
                          راكد منذ {item.daysSinceLastSale} يوم
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        المخزون: {item.currentStock} · رأس المال المجمد: {formatMoney(item.tiedCapital, currency)}
                      </div>
                      <div className="text-xs font-bold text-teal-700 dark:text-teal-400">
                        العرض المقترح: {item.suggestedOffer}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{item.actionNote}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Report C: Debt Collection Priority */}
          {(activeReportTab === 'all' || activeReportTab === 'debt') && (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-slate-100">
                ج) أولويات تحصيل الديون ({result.debtCollectionPriority?.length || 0})
              </h3>
              {!result.debtCollectionPriority?.length ? (
                <p className="text-xs text-slate-500">لا توجد ديون متأخرة تستدعي التحصيل.</p>
              ) : (
                <div className="space-y-3">
                  {result.debtCollectionPriority.map((item, idx) => (
                    <div
                      key={`${item.partyId}-${idx}`}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm">{item.partyName}</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-xs font-bold text-red-600 dark:text-red-400">
                            {item.priorityLevel}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {item.branchName} · مدة التأخير: {item.daysOverdue} يوم · المطلوب:{' '}
                          <strong className="text-slate-900 dark:text-slate-100">
                            {formatMoney(item.balance, currency)}
                          </strong>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">{item.collectionAdvice}</p>
                      </div>

                      <a
                        href={buildWhatsAppHref(item.phone || '', item.whatsappMessage || '')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>إرسال التذكير</span>
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
