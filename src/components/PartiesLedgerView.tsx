import React, { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  Edit3,
  FileText,
  MessageCircle,
  Printer,
  Search,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BranchId, CurrencyCode, Party, PartyType } from '../types';
import { BRANCH_LABELS } from '../data/seedData';
import {
  buildPartyLedger,
  computePartyBalancesByCurrency,
  formatDateTime,
  formatMoney,
  resolveEditableBranch,
} from '../utils/accounting';
import {
  buildDebtReminderText,
  buildStatementShareText,
  buildWhatsAppHref,
  exportToCsv,
} from '../utils/exportShare';
import { OFFICIAL_STORE_INFO, PbsHexCubeLogo } from './BrandLogo';

interface PartiesLedgerViewProps {
  initialPartyType?: PartyType;
  initialOpenVoucher?: 'receipt' | 'payment' | null;
  intentKey?: number;
}

export function PartiesLedgerView({
  initialPartyType = 'customer',
  initialOpenVoucher = null,
  intentKey = 0,
}: PartiesLedgerViewProps = {}) {
  const {
    state,
    activePermissions,
    addParty,
    updateParty,
    addVoucher,
    notify,
  } = useStore();
  const branch = state.settings.activeBranch;
  const defaultRate = state.settings.defaultExchangeRate || 535;

  const [partyType, setPartyType] = useState<PartyType>(initialPartyType);
  const [search, setSearch] = useState('');
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [voucherParty, setVoucherParty] = useState<Party | null>(null);
  const [statementParty, setStatementParty] = useState<Party | null>(null);
  const [statementCurrency, setStatementCurrency] = useState<CurrencyCode>('YER');
  const [statementPrintSize, setStatementPrintSize] = useState<'thermal' | 'a5' | 'a4'>('a4');

  const [partyForm, setPartyForm] = useState({
    name: '',
    phone: '',
    branchId: resolveEditableBranch(branch) as BranchId,
    address: '',
    openingYer: '0',
    openingUsd: '0',
    creditLimit: '150000',
    notes: '',
  });

  const [voucherForm, setVoucherForm] = useState({
    currency: 'YER' as CurrencyCode,
    targetAccountCurrency: 'YER' as CurrencyCode,
    exchangeRate: String(defaultRate),
    amount: '',
    discountAmount: '0',
    note: '',
    branchId: resolveEditableBranch(branch) as BranchId,
  });

  React.useEffect(() => {
    setPartyType(initialPartyType);
  }, [initialPartyType, intentKey]);

  React.useEffect(() => {
    if (!initialOpenVoucher) return;
    const targetPartyType: PartyType = initialOpenVoucher === 'receipt' ? 'customer' : 'supplier';
    setPartyType(targetPartyType);
    const candidate =
      state.parties.find((p) => p.type === targetPartyType && (branch === 'all' || p.branchId === branch)) ||
      state.parties.find((p) => p.type === targetPartyType) ||
      null;
    if (candidate) {
      setVoucherParty(candidate);
      setVoucherForm({
        currency: 'YER',
        targetAccountCurrency: 'YER',
        exchangeRate: String(defaultRate),
        amount: '',
        discountAmount: '0',
        note: '',
        branchId: resolveEditableBranch(branch),
      });
    }
  }, [initialOpenVoucher, intentKey]);

  const filteredParties = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.parties
      .filter((p) => p.type === partyType && (branch === 'all' || p.branchId === branch))
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.phone.includes(q))
      .map((p) => ({
        party: p,
        dual: computePartyBalancesByCurrency(
          p,
          state.sales,
          state.purchases,
          state.vouchers,
          state.returns,
        ),
      }));
  }, [branch, partyType, search, state.parties, state.purchases, state.returns, state.sales, state.vouchers]);

  const totalsByCurrency = useMemo(() => {
    return filteredParties.reduce(
      (acc, item) => ({
        YER: acc.YER + item.dual.YER.currentBalance,
        USD: acc.USD + item.dual.USD.currentBalance,
      }),
      { YER: 0, USD: 0 },
    );
  }, [filteredParties]);

  const openAddParty = () => {
    setEditingParty(null);
    setPartyForm({
      name: '',
      phone: '',
      branchId: resolveEditableBranch(branch),
      address: '',
      openingYer: '0',
      openingUsd: '0',
      creditLimit: partyType === 'customer' ? '150000' : '0',
      notes: '',
    });
    setPartyModalOpen(true);
  };

  const openEditParty = (p: Party) => {
    setEditingParty(p);
    const openYer =
      p.openingBalanceByCurrency?.YER ?? ((p.currency || 'YER') === 'YER' ? p.openingBalance : 0);
    const openUsd = p.openingBalanceByCurrency?.USD ?? (p.currency === 'USD' ? p.openingBalance : 0);
    setPartyForm({
      name: p.name,
      phone: p.phone,
      branchId: p.branchId,
      address: p.address || '',
      openingYer: String(openYer),
      openingUsd: String(openUsd),
      creditLimit: String(p.creditLimit),
      notes: p.notes || '',
    });
    setPartyModalOpen(true);
  };

  const handleSaveParty = (e: React.FormEvent) => {
    e.preventDefault();
    if (!partyForm.name.trim()) {
      notify('يرجى إدخال الاسم.', 'error');
      return;
    }
    const openYer = Number(partyForm.openingYer) || 0;
    const openUsd = Number(partyForm.openingUsd) || 0;
    const payload = {
      type: partyType,
      name: partyForm.name.trim(),
      phone: partyForm.phone.trim(),
      branchId: partyForm.branchId,
      address: partyForm.address.trim(),
      currency: 'YER' as CurrencyCode,
      openingBalance: openYer,
      openingBalanceByCurrency: { YER: openYer, USD: openUsd },
      creditLimit:
        partyType === 'customer' && activePermissions.manageCreditLimits
          ? Math.max(0, Number(partyForm.creditLimit) || 0)
          : editingParty?.creditLimit ?? (partyType === 'customer' ? 150000 : 0),
      notes: partyForm.notes.trim(),
    };
    if (editingParty) {
      updateParty(editingParty.id, payload);
    } else {
      addParty(payload);
    }
    setPartyModalOpen(false);
  };

  // Cross-currency calculation preview
  const voucherPreview = useMemo(() => {
    const rawAmount = Math.max(0, Number(voucherForm.amount) || 0);
    const rate = Math.max(1, Number(voucherForm.exchangeRate) || defaultRate);
    const isCross = voucherForm.currency !== voucherForm.targetAccountCurrency;
    let settled = rawAmount;
    let fxDiff = 0;

    if (isCross && rawAmount > 0) {
      if (voucherForm.currency === 'YER' && voucherForm.targetAccountCurrency === 'USD') {
        settled = Math.round((rawAmount / rate) * 100) / 100;
        fxDiff = Math.round(rawAmount - settled * defaultRate);
      } else if (voucherForm.currency === 'USD' && voucherForm.targetAccountCurrency === 'YER') {
        settled = Math.round(rawAmount * rate * 100) / 100;
        fxDiff = Math.round(settled - rawAmount * defaultRate);
      }
    }

    return { isCross, settled, fxDiff, rate };
  }, [defaultRate, voucherForm.amount, voucherForm.currency, voucherForm.exchangeRate, voucherForm.targetAccountCurrency]);

  const handleSaveVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    if (!voucherParty) return;
    const amount = Math.max(0, Number(voucherForm.amount) || 0);
    const discountAmount = Math.max(0, Number(voucherForm.discountAmount) || 0);
    if (amount <= 0 && discountAmount <= 0) {
      notify('يرجى إدخال مبلغ صحيح أو خصم.', 'error');
      return;
    }

    addVoucher({
      type: voucherParty.type === 'customer' ? 'receipt' : 'payment',
      branchId: voucherForm.branchId,
      partyId: voucherParty.id,
      partyName: voucherParty.name,
      partyType: voucherParty.type,
      currency: voucherForm.currency,
      targetAccountCurrency: voucherForm.targetAccountCurrency,
      exchangeRateUsed: voucherPreview.isCross ? voucherPreview.rate : undefined,
      settledAmountInTargetCurrency: voucherPreview.isCross ? voucherPreview.settled : amount,
      exchangeDifference: voucherPreview.isCross ? voucherPreview.fxDiff : 0,
      discountAmount,
      amount,
      date: new Date().toISOString(),
      note: voucherForm.note.trim() || (voucherParty.type === 'customer' ? 'سند قبض نقدي' : 'سند صرف نقدي'),
    });
    setVoucherParty(null);
  };

  const handleExportBalancesCsv = () => {
    const headers = [
      'الاسم',
      'الهاتف',
      'الفرع',
      'رصيد الريال اليمني YER',
      'رصيد الدولار USD',
      ...(partyType === 'customer' ? ['سقف الدين YER'] : []),
    ];
    const rows = filteredParties.map(({ party, dual }) => [
      party.name,
      party.phone,
      BRANCH_LABELS[party.branchId],
      dual.YER.currentBalance,
      dual.USD.currentBalance,
      ...(partyType === 'customer' ? [party.creditLimit] : []),
    ]);
    exportToCsv(`${partyType}-balances-${branch}.csv`, headers, rows);
    notify('تم تصدير كشف الأرصدة بالعملتين بصيغة Excel/CSV.');
  };

  const statementEntries = useMemo(() => {
    if (!statementParty) return [];
    return buildPartyLedger(
      statementParty,
      state.sales,
      state.purchases,
      state.vouchers,
      state.returns,
      statementCurrency,
    );
  }, [statementCurrency, statementParty, state.purchases, state.returns, state.sales, state.vouchers]);

  const statementDual = useMemo(() => {
    if (!statementParty) return null;
    return computePartyBalancesByCurrency(
      statementParty,
      state.sales,
      state.purchases,
      state.vouchers,
      state.returns,
    );
  }, [statementParty, state.purchases, state.returns, state.sales, state.vouchers]);

  const statementPrintClass =
    statementPrintSize === 'thermal'
      ? 'print-thermal-80'
      : statementPrintSize === 'a5'
        ? 'print-a5'
        : 'print-a4';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setPartyType('customer')}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-bold transition-colors whitespace-nowrap ${
                partyType === 'customer'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              العملاء (الديون)
            </button>
            <button
              type="button"
              onClick={() => setPartyType('supplier')}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-bold transition-colors whitespace-nowrap ${
                partyType === 'supplier'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              الموردون (المستحقات)
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 flex flex-wrap items-center gap-2 tabular-nums">
            <span>الإجمالي ({BRANCH_LABELS[branch]}):</span>
            <strong className="text-slate-900 dark:text-slate-100">
              {formatMoney(totalsByCurrency.YER, 'YER')}
            </strong>
            <span aria-hidden="true">·</span>
            <strong className="text-teal-700 dark:text-teal-400">
              {formatMoney(totalsByCurrency.USD, 'USD')}
            </strong>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportBalancesCsv}
            className="min-h-[44px] flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-semibold whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>تصدير Excel</span>
          </button>
          <button
            type="button"
            onClick={openAddParty}
            className="min-h-[44px] flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 text-sm font-bold whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>{partyType === 'customer' ? 'عميل جديد' : 'مورد جديد'}</span>
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`ابحث في ${partyType === 'customer' ? 'العملاء' : 'الموردين'} بالاسم أو رقم الجوال...`}
          className="w-full min-h-[46px] pr-10 pl-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
        />
      </div>

      {/* Party Cards Grid */}
      {filteredParties.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500">
          لا توجد حسابات مسجلة في هذا التصنيف.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredParties.map(({ party, dual }) => {
            const reminderCurr: CurrencyCode =
              dual.USD.currentBalance > 0 && dual.YER.currentBalance <= 0 ? 'USD' : 'YER';
            const reminderBal = dual[reminderCurr].currentBalance;
            const reminderText = buildDebtReminderText(
              party,
              reminderBal,
              OFFICIAL_STORE_INFO.fullName,
              reminderCurr,
            );
            const waHref = buildWhatsAppHref(party.phone, reminderText);
            const totalEquivYer = dual.YER.currentBalance + dual.USD.currentBalance * defaultRate;
            const isOverLimit =
              party.type === 'customer' &&
              party.creditLimit > 0 &&
              totalEquivYer >= party.creditLimit;

            return (
              <div
                key={party.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-base text-slate-900 dark:text-slate-100 truncate">
                        {party.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => openEditParty(party)}
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        title="تعديل البطاقة"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span>{BRANCH_LABELS[party.branchId]}</span>
                      {party.phone && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono" dir="ltr">
                            {party.phone}
                          </span>
                        </>
                      )}
                    </div>
                    {isOverLimit && (
                      <span className="text-[11px] text-red-600 dark:text-red-400 block font-semibold mt-1">
                        تجاوز سقف الدين ({formatMoney(party.creditLimit, 'YER')})
                      </span>
                    )}
                  </div>
                </div>

                {/* Split Currency Balances (YER & USD never merged) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-[11px] text-slate-500 block">رصيد بالريال اليمني (YER)</span>
                    <span
                      className={`text-base font-extrabold tabular-nums mt-0.5 block ${
                        dual.YER.currentBalance > 0
                          ? party.type === 'customer'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-red-600 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatMoney(dual.YER.currentBalance, 'YER')}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-[11px] text-slate-500 block">رصيد بالدولار الأمريكي (USD)</span>
                    <span
                      className={`text-base font-extrabold tabular-nums mt-0.5 block ${
                        dual.USD.currentBalance > 0
                          ? party.type === 'customer'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-red-600 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatMoney(dual.USD.currentBalance, 'USD')}
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const preferUsd = dual.USD.currentBalance > 0 && dual.YER.currentBalance <= 0;
                      const targetCurr: CurrencyCode = preferUsd ? 'USD' : 'YER';
                      setVoucherParty(party);
                      setVoucherForm({
                        currency: targetCurr,
                        targetAccountCurrency: targetCurr,
                        exchangeRate: String(defaultRate),
                        amount:
                          dual[targetCurr].currentBalance > 0
                            ? String(dual[targetCurr].currentBalance)
                            : '',
                        discountAmount: '0',
                        note: '',
                        branchId: party.branchId,
                      });
                    }}
                    className="min-h-[42px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 px-2 whitespace-nowrap"
                  >
                    <Wallet className="w-3.5 h-3.5 shrink-0" />
                    <span>{party.type === 'customer' ? 'سند قبض' : 'سند صرف'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStatementCurrency(
                        dual.USD.currentBalance !== 0 && dual.YER.currentBalance === 0 ? 'USD' : 'YER',
                      );
                      setStatementParty(party);
                    }}
                    className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 px-2 whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>كشف حساب</span>
                  </button>
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 px-2 whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>تذكير واتساب</span>
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Party Modal */}
      {partyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-extrabold text-lg">
                {editingParty
                  ? 'تعديل بيانات الحساب'
                  : partyType === 'customer'
                    ? 'إضافة عميل / محل تجاري'
                    : 'إضافة مورد جديد'}
              </h3>
              <button type="button" onClick={() => setPartyModalOpen(false)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveParty} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">الاسم *</label>
                <input
                  type="text"
                  required
                  value={partyForm.name}
                  onChange={(e) => setPartyForm({ ...partyForm, name: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">رقم الواتساب / الجوال</label>
                  <input
                    type="text"
                    value={partyForm.phone}
                    onChange={(e) => setPartyForm({ ...partyForm, phone: e.target.value })}
                    placeholder="96777xxxxxxx"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">الفرع</label>
                  <select
                    value={partyForm.branchId}
                    onChange={(e) => setPartyForm({ ...partyForm, branchId: e.target.value as BranchId })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  >
                    <option value="ibb">فرع إب - أبلان</option>
                    <option value="qaida">فرع القاعدة</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    رصيد سابق (ريال يمني YER)
                  </label>
                  <input
                    type="number"
                    value={partyForm.openingYer}
                    onChange={(e) => setPartyForm({ ...partyForm, openingYer: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    رصيد سابق (دولار USD)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={partyForm.openingUsd}
                    onChange={(e) => setPartyForm({ ...partyForm, openingUsd: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                  />
                </div>
              </div>
              {partyType === 'customer' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    سقف الدين المسموح (معادل بالريال اليمني YER)
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={!activePermissions.manageCreditLimits}
                    value={partyForm.creditLimit}
                    onChange={(e) => setPartyForm({ ...partyForm, creditLimit: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums disabled:opacity-50"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">العنوان / ملاحظات</label>
                <input
                  type="text"
                  value={partyForm.address}
                  onChange={(e) => setPartyForm({ ...partyForm, address: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPartyModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold"
                >
                  حفظ الحساب
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Voucher Modal (Multi-Currency + Cross-Currency Exchange + Discounts) */}
      {voucherParty && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-extrabold text-lg">
                {voucherParty.type === 'customer' ? 'تسجيل سند قبض من عميل' : 'تسجيل سند صرف لمورد'}
              </h3>
              <button type="button" onClick={() => setVoucherParty(null)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveVoucher} className="mt-4 space-y-3.5">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-bold">
                {voucherParty.name}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    عملة الدفع / الصندوق
                  </label>
                  <select
                    value={voucherForm.currency}
                    onChange={(e) =>
                      setVoucherForm({ ...voucherForm, currency: e.target.value as CurrencyCode })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-bold"
                  >
                    <option value="YER">ريال يمني (YER)</option>
                    <option value="USD">دولار أمريكي (USD)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    الخصم من حساب العملة
                  </label>
                  <select
                    value={voucherForm.targetAccountCurrency}
                    onChange={(e) =>
                      setVoucherForm({
                        ...voucherForm,
                        targetAccountCurrency: e.target.value as CurrencyCode,
                      })
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-bold"
                  >
                    <option value="YER">حساب YER</option>
                    <option value="USD">حساب USD</option>
                  </select>
                </div>
              </div>

              {voucherPreview.isCross && (
                <div className="rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900 p-3 space-y-2">
                  <div className="text-xs font-bold text-teal-800 dark:text-teal-300">
                    تسوية بعملة مختلفة — سعر الصرف (1 USD = ؟ YER)
                  </div>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={voucherForm.exchangeRate}
                    onChange={(e) => setVoucherForm({ ...voucherForm, exchangeRate: e.target.value })}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 text-sm font-bold tabular-nums"
                  />
                  <div className="text-xs text-slate-700 dark:text-slate-200 flex items-center justify-between tabular-nums">
                    <span>المعادل المسدَّد:</span>
                    <strong className="text-teal-700 dark:text-teal-400">
                      {formatMoney(voucherPreview.settled, voucherForm.targetAccountCurrency)}
                    </strong>
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center justify-between tabular-nums">
                    <span>فروق بيع وشراء العملات:</span>
                    <strong>{formatMoney(voucherPreview.fxDiff, 'YER')}</strong>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    المبلغ ({voucherForm.currency}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={voucherForm.amount}
                    onChange={(e) => setVoucherForm({ ...voucherForm, amount: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    {voucherParty.type === 'customer' ? 'الخصم المسموح به' : 'الخصم المكتسب'} (
                    {voucherForm.targetAccountCurrency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={voucherForm.discountAmount}
                    onChange={(e) => setVoucherForm({ ...voucherForm, discountAmount: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">الصندوق / الفرع</label>
                <select
                  value={voucherForm.branchId}
                  onChange={(e) => setVoucherForm({ ...voucherForm, branchId: e.target.value as BranchId })}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                >
                  <option value="ibb">فرع إب - أبلان</option>
                  <option value="qaida">فرع القاعدة</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">البيان / الملاحظة</label>
                <input
                  type="text"
                  value={voucherForm.note}
                  onChange={(e) => setVoucherForm({ ...voucherForm, note: e.target.value })}
                  placeholder="دفعة نقدية من الحساب..."
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVoucherParty(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold"
                >
                  اعتماد السند
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detailed Account Statement Modal with PBS Branding & Dual Currency Tabs */}
      {statementParty && statementDual && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
            <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-extrabold text-base sm:text-lg">كشف حساب — {statementParty.name}</h3>
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setStatementCurrency('YER')}
                    className={`px-2.5 py-1 rounded-md font-bold ${
                      statementCurrency === 'YER'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    YER
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatementCurrency('USD')}
                    className={`px-2.5 py-1 rounded-md font-bold ${
                      statementCurrency === 'USD'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    USD
                  </button>
                </div>
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-xs">
                  {(['thermal', 'a5', 'a4'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setStatementPrintSize(sz)}
                      className={`px-2 py-1 rounded-md font-semibold ${
                        statementPrintSize === sz
                          ? 'bg-white dark:bg-slate-700 shadow-sm'
                          : 'text-slate-500'
                      }`}
                    >
                      {sz === 'thermal' ? '80mm' : sz.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              <button type="button" onClick={() => setStatementParty(null)} className="p-2">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className={`mt-4 space-y-4 ${statementPrintClass}`}>
              <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-950 space-y-4">
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.04]"
                >
                  <PbsHexCubeLogo size={200} />
                </div>

                {/* Official Letterhead */}
                <div className="relative flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-start gap-3">
                    <PbsHexCubeLogo size={42} className="shrink-0" />
                    <div>
                      <div className="font-extrabold text-sm sm:text-base text-teal-700 dark:text-teal-400">
                        {OFFICIAL_STORE_INFO.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {statementParty.branchId === 'ibb'
                          ? OFFICIAL_STORE_INFO.ibbAddress
                          : OFFICIAL_STORE_INFO.qaidaAddress}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono" dir="ltr">
                        {OFFICIAL_STORE_INFO.phones}
                      </div>
                    </div>
                  </div>
                  <div className="text-left">
                    <div className="text-xs text-slate-500">
                      الرصيد الحالي ({statementCurrency})
                    </div>
                    <div className="text-xl font-extrabold text-teal-700 dark:text-teal-400 tabular-nums">
                      {formatMoney(statementDual[statementCurrency].currentBalance, statementCurrency)}
                    </div>
                  </div>
                </div>

                <div className="relative flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <div>
                    <strong className="text-sm text-slate-900 dark:text-slate-100">{statementParty.name}</strong>
                    <span className="mx-2">·</span>
                    <span>{BRANCH_LABELS[statementParty.branchId]}</span>
                  </div>
                  <span>{statementParty.phone || 'بدون هاتف'}</span>
                </div>

                <div className="relative overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-2.5 px-3 text-right">التاريخ</th>
                        <th className="py-2.5 px-3 text-right">المرجع</th>
                        <th className="py-2.5 px-3 text-right">البيان</th>
                        <th className="py-2.5 px-3 text-center">عليه</th>
                        <th className="py-2.5 px-3 text-center">له (سداد)</th>
                        <th className="py-2.5 px-3 text-left">الرصيد</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {statementEntries.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-xs text-slate-400">
                            لا توجد حركات مسجلة بعملة {statementCurrency}.
                          </td>
                        </tr>
                      ) : (
                        statementEntries.map((ev) => (
                          <tr key={ev.id}>
                            <td className="py-2.5 px-3 tabular-nums text-slate-500 whitespace-nowrap">
                              {formatDateTime(ev.date)}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-semibold whitespace-nowrap">
                              {ev.reference}
                            </td>
                            <td className="py-2.5 px-3">{ev.description}</td>
                            <td className="py-2.5 px-3 text-center tabular-nums text-amber-700 dark:text-amber-400 font-semibold">
                              {ev.debit > 0 ? ev.debit.toLocaleString('en-US') : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-center tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                              {ev.credit > 0 ? ev.credit.toLocaleString('en-US') : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-left tabular-nums font-bold">
                              {ev.runningBalance.toLocaleString('en-US')}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="no-print grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                <a
                  href={buildWhatsAppHref(
                    statementParty.phone,
                    buildStatementShareText(
                      statementParty,
                      statementDual[statementCurrency].currentBalance,
                      statementEntries,
                      OFFICIAL_STORE_INFO.fullName,
                      statementCurrency,
                    ),
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white text-xs font-bold px-3"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>مشاركة واتساب</span>
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    const text = buildStatementShareText(
                      statementParty,
                      statementDual[statementCurrency].currentBalance,
                      statementEntries,
                      OFFICIAL_STORE_INFO.fullName,
                      statementCurrency,
                    );
                    await navigator.clipboard.writeText(text);
                    notify('تم نسخ كشف الحساب المنسق.');
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold px-3"
                >
                  <Copy className="w-4 h-4" />
                  <span>نسخ النص</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportToCsv(
                      `statement-${statementParty.name}-${statementCurrency}.csv`,
                      ['التاريخ', 'المرجع', 'البيان', 'عليه', 'له', 'الرصيد'],
                      statementEntries.map((e) => [
                        formatDateTime(e.date),
                        e.reference,
                        e.description,
                        e.debit,
                        e.credit,
                        e.runningBalance,
                      ]),
                    );
                    notify('تم تصدير كشف الحساب بصيغة CSV.');
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold px-3"
                >
                  <Download className="w-4 h-4" />
                  <span>تصدير Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-teal-700 text-white text-xs font-bold px-3"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
