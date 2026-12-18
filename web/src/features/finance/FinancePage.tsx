import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  Plus,
  Receipt,
  Wallet,
} from 'lucide-react';
import { api, getErrorMessage } from '../../api/client';
import type {
  CashFlowSummaryDto,
  ChildDto,
  ClassDto,
  ContractDto,
  InstallmentDto,
  InstallmentStatus,
  PaymentMethod,
  PaymentTransactionDto,
  UserDto,
} from '../../api/types';
import { useAuthStore } from '../../store/authStore';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  Spinner,
  formatDate,
  formatDateTime,
  inputClass,
  labelClass,
} from '../../components/Ui';

function formatTL(value: number): string {
  return `${value.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ₺`;
}

const INSTALLMENT_META: Record<
  InstallmentStatus,
  { label: string; tone: 'amber' | 'emerald' | 'rose' | 'sky' }
> = {
  Pending: { label: 'Bekliyor', tone: 'amber' },
  Paid: { label: 'Ödendi', tone: 'emerald' },
  Overdue: { label: 'Gecikti', tone: 'rose' },
  Partial: { label: 'Kısmi', tone: 'sky' },
};

const METHOD_LABELS: Record<PaymentMethod, string> = {
  Cash: 'Nakit',
  Card: 'Kart',
  Transfer: 'Havale',
};

function todayInputValue(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function FinancePage() {
  const role = useAuthStore((s) => s.user?.role);
  if (role === 'Parent') return <ParentFinanceView />;
  return <DirectorFinanceView />;
}

function DirectorFinanceView() {
  const [tab, setTab] = useState<'contracts' | 'transactions'>('contracts');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [summary, setSummary] = useState<CashFlowSummaryDto | null>(null);
  const [contracts, setContracts] = useState<ContractDto[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransactionDto[]>([]);
  const [students, setStudents] = useState<UserDto[]>([]);
  const [classes, setClasses] = useState<ClassDto[]>([]);

  const [filterStudentId, setFilterStudentId] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Create contract modal
  const [createOpen, setCreateOpen] = useState(false);
  const [cStudentId, setCStudentId] = useState('');
  const [cClassId, setCClassId] = useState('');
  const [cCourseLabel, setCCourseLabel] = useState('');
  const [cTotal, setCTotal] = useState(12000);
  const [cDiscount, setCDiscount] = useState(0);
  const [cDownPayment, setCDownPayment] = useState(0);
  const [cInstallmentCount, setCInstallmentCount] = useState(6);
  const [cFirstDueDate, setCFirstDueDate] = useState(todayInputValue);
  const [cNote, setCNote] = useState('');

  // Pay installment modal
  const [payTarget, setPayTarget] = useState<{ contract: ContractDto; installment: InstallmentDto } | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Cash');
  const [payNote, setPayNote] = useState('');

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadFinance = useCallback(async (studentId: string) => {
    setError(null);
    try {
      const qs = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
      const [sumRes, conRes, txRes] = await Promise.all([
        api.get<CashFlowSummaryDto>('/finance/summary'),
        api.get<ContractDto[]>(`/finance/contracts${qs}`),
        api.get<PaymentTransactionDto[]>('/finance/transactions'),
      ]);
      setSummary(sumRes.data);
      setContracts(conRes.data);
      setTransactions(txRes.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<UserDto[]>('/users').catch(() => ({ data: [] as UserDto[] })),
      api.get<ClassDto[]>('/classes').catch(() => ({ data: [] as ClassDto[] })),
      loadFinance(''),
    ]).then(([uRes, cRes]) => {
      if (!active) return;
      setStudents(uRes.data.filter((u) => u.role === 'Student'));
      setClasses(cRes.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [loadFinance]);

  function handleFilterChange(nextStudentId: string) {
    setFilterStudentId(nextStudentId);
    void loadFinance(nextStudentId);
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function openCreateModal() {
    setFormError(null);
    setCStudentId(students[0]?.id ?? '');
    setCClassId('');
    setCCourseLabel('');
    setCTotal(12000);
    setCDiscount(0);
    setCDownPayment(0);
    setCInstallmentCount(6);
    setCFirstDueDate(todayInputValue());
    setCNote('');
    setCreateOpen(true);
  }

  async function handleCreateContract(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/finance/contracts', {
        studentId: cStudentId,
        classId: cClassId || null,
        courseLabel: cCourseLabel.trim() || null,
        totalAmount: Number(cTotal),
        discountAmount: Number(cDiscount),
        downPayment: Number(cDownPayment),
        installmentCount: Number(cInstallmentCount),
        firstDueDate: new Date(`${cFirstDueDate}T00:00:00Z`).toISOString(),
        note: cNote.trim() || null,
      });
      setCreateOpen(false);
      await loadFinance(filterStudentId);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function openPayModal(contract: ContractDto, installment: InstallmentDto) {
    const remaining = Math.max(0, Number((installment.amount - installment.paidAmount).toFixed(2)));
    setFormError(null);
    setPayTarget({ contract, installment });
    setPayAmount(remaining);
    setPayMethod('Cash');
    setPayNote('');
  }

  async function handlePay(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.post<PaymentTransactionDto>(
        `/finance/installments/${payTarget.installment.id}/pay`,
        {
          amount: Number(payAmount),
          method: payMethod,
          note: payNote.trim() || null,
        },
      );
      setPayTarget(null);
      await loadFinance(filterStudentId);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const netPreview = Math.max(0, Number(cTotal) - Number(cDiscount));
  const financedPreview = Math.max(0, netPreview - Number(cDownPayment));
  const perInstallment = Number(cInstallmentCount) > 0 ? financedPreview / Number(cInstallmentCount) : 0;

  return (
    <div>
      <PageHeader
        title="Finans & Taksitler"
        subtitle="Öğrenci sözleşmeleri, taksit planları ve tahsilat geçmişini yönetin"
        actions={
          <Button onClick={openCreateModal}>
            <Plus className="h-4 w-4" /> Yeni Sözleşme
          </Button>
        }
      />

      {error && <Alert className="mb-4">{error}</Alert>}

      {loading ? (
        <Spinner />
      ) : (
        <>
          {summary && (
            <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-500">Bu Ay Tahsil Edilen</p>
                    <p className="mt-1 text-xl font-bold text-emerald-700">
                      {formatTL(summary.collectedThisMonth)}
                    </p>
                  </div>
                  <Banknote className="h-6 w-6 text-emerald-600" />
                </div>
              </Card>
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-500">Bekleyen Toplam</p>
                    <p className="mt-1 text-xl font-bold text-slate-900">
                      {formatTL(summary.pendingTotal)}
                    </p>
                  </div>
                  <Clock className="h-6 w-6 text-amber-500" />
                </div>
              </Card>
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-500">Geciken Toplam</p>
                    <p className="mt-1 text-xl font-bold text-rose-600">
                      {formatTL(summary.overdueTotal)}
                    </p>
                  </div>
                  <AlertTriangle className="h-6 w-6 text-rose-600" />
                </div>
              </Card>
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-500">Geciken Taksit</p>
                    <p className="mt-1 text-xl font-bold text-rose-600">
                      {summary.overdueInstallmentCount}
                    </p>
                  </div>
                  <CreditCard className="h-6 w-6 text-indigo-600" />
                </div>
              </Card>
            </div>
          )}

          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setTab('contracts')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  tab === 'contracts'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Wallet className="h-3.5 w-3.5" /> Sözleşmeler & Taksitler
              </button>
              <button
                type="button"
                onClick={() => setTab('transactions')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  tab === 'transactions'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Receipt className="h-3.5 w-3.5" /> Tahsilat Geçmişi
              </button>
            </div>

            {tab === 'contracts' && (
              <div className="w-full sm:w-64">
                <select
                  className={inputClass}
                  value={filterStudentId}
                  onChange={(e) => handleFilterChange(e.target.value)}
                >
                  <option value="">Tüm Öğrenciler</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {tab === 'contracts' ? (
            contracts.length === 0 ? (
              <EmptyState
                title="Sözleşme bulunamadı"
                description="Yeni bir öğrenci sözleşmesi oluşturarak taksit planı başlatın."
                icon={<Wallet className="h-8 w-8" />}
              />
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="w-10 px-3 py-3" />
                        <th className="px-4 py-3">Öğrenci</th>
                        <th className="px-4 py-3">Kurs / Sınıf</th>
                        <th className="px-4 py-3 text-right">Net Tutar</th>
                        <th className="px-4 py-3 text-right">Ödenen</th>
                        <th className="px-4 py-3 text-right">Kalan</th>
                        <th className="px-4 py-3">Taksit</th>
                        <th className="px-4 py-3">Tarih</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {contracts.map((c) => {
                        const open = Boolean(expandedIds[c.id]);
                        return (
                          <Fragment key={c.id}>
                            <tr
                              onClick={() => toggleExpand(c.id)}
                              className="cursor-pointer hover:bg-slate-50/80"
                            >
                              <td className="px-3 py-3 text-slate-400">
                                {open ? (
                                  <ChevronDown className="h-4 w-4" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" />
                                )}
                              </td>
                              <td className="px-4 py-3 font-medium text-slate-900">
                                {c.studentName}
                              </td>
                              <td className="px-4 py-3 text-slate-600">
                                {c.courseLabel || c.className || '—'}
                              </td>
                              <td className="px-4 py-3 text-right font-medium text-slate-900">
                                {formatTL(c.netAmount)}
                              </td>
                              <td className="px-4 py-3 text-right font-medium text-emerald-700">
                                {formatTL(c.paidTotal)}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-rose-600">
                                {formatTL(c.remainingTotal)}
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-600">
                                {c.installmentCount} taksit
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-500">
                                {formatDate(c.createdAtUtc)}
                              </td>
                            </tr>
                            {open && (
                              <tr className="bg-slate-50/60">
                                <td colSpan={8} className="px-6 py-4">
                                  {c.note && (
                                    <p className="mb-3 text-xs text-slate-600">
                                      <span className="font-semibold">Not:</span> {c.note}
                                    </p>
                                  )}
                                  <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                                    <table className="w-full text-left text-xs">
                                      <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                                        <tr>
                                          <th className="px-3 py-2">#</th>
                                          <th className="px-3 py-2">Vade Tarihi</th>
                                          <th className="px-3 py-2 text-right">Tutar</th>
                                          <th className="px-3 py-2 text-right">Ödenen</th>
                                          <th className="px-3 py-2 text-right">Kalan</th>
                                          <th className="px-3 py-2">Durum</th>
                                          <th className="px-3 py-2 text-right">İşlem</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {c.installments.map((inst) => {
                                          const meta = INSTALLMENT_META[inst.status];
                                          const rem = Math.max(0, inst.amount - inst.paidAmount);
                                          return (
                                            <tr key={inst.id}>
                                              <td className="px-3 py-2 font-medium text-slate-700">
                                                {inst.installmentNo}
                                              </td>
                                              <td className="px-3 py-2 text-slate-700">
                                                {formatDate(inst.dueDateUtc)}
                                              </td>
                                              <td className="px-3 py-2 text-right font-medium text-slate-900">
                                                {formatTL(inst.amount)}
                                              </td>
                                              <td className="px-3 py-2 text-right text-emerald-700">
                                                {formatTL(inst.paidAmount)}
                                              </td>
                                              <td className="px-3 py-2 text-right font-medium text-slate-700">
                                                {formatTL(rem)}
                                              </td>
                                              <td className="px-3 py-2">
                                                <Badge tone={meta.tone}>{meta.label}</Badge>
                                              </td>
                                              <td className="px-3 py-2 text-right">
                                                {inst.status !== 'Paid' ? (
                                                  <Button
                                                    size="sm"
                                                    onClick={() => openPayModal(c, inst)}
                                                  >
                                                    Tahsil Et
                                                  </Button>
                                                ) : (
                                                  <span className="text-slate-400">Tamamlandı</span>
                                                )}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )
          ) : transactions.length === 0 ? (
            <EmptyState
              title="Tahsilat kaydı yok"
              description="Henüz yapılmış bir ödeme tahsilatı bulunmuyor."
              icon={<Receipt className="h-8 w-8" />}
            />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Makbuz No</th>
                      <th className="px-4 py-3">Tarih</th>
                      <th className="px-4 py-3">Öğrenci</th>
                      <th className="px-4 py-3">Yöntem</th>
                      <th className="px-4 py-3 text-right">Tutar</th>
                      <th className="px-4 py-3">Tahsil Eden</th>
                      <th className="px-4 py-3">Not</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                          {tx.receiptNo}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {formatDateTime(tx.paidAtUtc)}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">{tx.studentName}</td>
                        <td className="px-4 py-3">
                          <Badge tone="slate">{METHOD_LABELS[tx.method]}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                          {formatTL(tx.amount)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{tx.collectedByName}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">{tx.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni Sözleşme Oluştur"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreateContract} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Öğrenci</label>
              <select
                className={inputClass}
                required
                value={cStudentId}
                onChange={(e) => setCStudentId(e.target.value)}
              >
                <option value="">Seçiniz</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Sınıf (İsteğe bağlı)</label>
              <select
                className={inputClass}
                value={cClassId}
                onChange={(e) => setCClassId(e.target.value)}
              >
                <option value="">Sınıf yok</option>
                {classes.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    {cl.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={labelClass}>Kurs / Paket Açıklaması (İsteğe bağlı)</label>
            <input
              className={inputClass}
              placeholder="Örn. B1 İngilizce Genel Kursu"
              value={cCourseLabel}
              onChange={(e) => setCCourseLabel(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Toplam Tutar (₺)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                className={inputClass}
                value={cTotal}
                onChange={(e) => setCTotal(Number(e.target.value))}
              />
            </div>
            <div>
              <label className={labelClass}>İndirim (₺)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                className={inputClass}
                value={cDiscount}
                onChange={(e) => setCDiscount(Number(e.target.value))}
              />
            </div>
            <div>
              <label className={labelClass}>Peşinat (₺)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                className={inputClass}
                value={cDownPayment}
                onChange={(e) => setCDownPayment(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Taksit Sayısı</label>
              <input
                type="number"
                min={1}
                max={36}
                required
                className={inputClass}
                value={cInstallmentCount}
                onChange={(e) => setCInstallmentCount(Number(e.target.value))}
              />
            </div>
            <div>
              <label className={labelClass}>İlk Vade Tarihi</label>
              <input
                type="date"
                required
                className={inputClass}
                value={cFirstDueDate}
                onChange={(e) => setCFirstDueDate(e.target.value)}
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
            Net Tutar: <span className="font-semibold">{formatTL(netPreview)}</span> · Taksitlendirilecek:{' '}
            <span className="font-semibold">{formatTL(financedPreview)}</span> · Aylık Yaklaşık:{' '}
            <span className="font-semibold">{formatTL(perInstallment)}</span>
          </div>

          <div>
            <label className={labelClass}>Not (İsteğe bağlı)</label>
            <textarea
              rows={2}
              className={inputClass}
              value={cNote}
              onChange={(e) => setCNote(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              İptal
            </Button>
            <Button type="submit" loading={saving}>
              Sözleşme Oluştur
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Tahsil Et — ${payTarget?.contract.studentName ?? ''}`}
      >
        <form onSubmit={handlePay} className="space-y-3">
          {formError && <Alert>{formError}</Alert>}
          {payTarget && (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              {payTarget.installment.installmentNo}. Taksit · Vade:{' '}
              <span className="font-semibold text-slate-800">
                {formatDate(payTarget.installment.dueDateUtc)}
              </span>{' '}
              · Kalan:{' '}
              <span className="font-semibold text-slate-800">
                {formatTL(Math.max(0, payTarget.installment.amount - payTarget.installment.paidAmount))}
              </span>
            </div>
          )}
          <div>
            <label className={labelClass}>Tahsil Edilecek Tutar (₺)</label>
            <input
              type="number"
              min={0.01}
              step="0.01"
              required
              className={inputClass}
              value={payAmount}
              onChange={(e) => setPayAmount(Number(e.target.value))}
            />
          </div>
          <div>
            <label className={labelClass}>Ödeme Yöntemi</label>
            <select
              className={inputClass}
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
            >
              <option value="Cash">Nakit</option>
              <option value="Card">Kart</option>
              <option value="Transfer">Havale</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Not (İsteğe bağlı)</label>
            <input
              className={inputClass}
              placeholder="Örn. Dekont #1234"
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setPayTarget(null)}>
              İptal
            </Button>
            <Button type="submit" loading={saving}>
              Tahsilatı Kaydet
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function ParentFinanceView() {
  const [children, setChildren] = useState<ChildDto[]>([]);
  const [studentId, setStudentId] = useState('');
  const [contracts, setContracts] = useState<ContractDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingContracts, setLoadingContracts] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<ChildDto[]>('/users/my-children')
      .then((res) => {
        setChildren(res.data);
        if (res.data.length > 0) setStudentId(res.data[0].id);
      })
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!studentId) {
      setContracts([]);
      return;
    }
    setLoadingContracts(true);
    setError(null);
    api
      .get<ContractDto[]>(`/finance/students/${studentId}`)
      .then((res) => setContracts(res.data))
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoadingContracts(false));
  }, [studentId]);

  const totalNet = contracts.reduce((sum, c) => sum + c.netAmount, 0);
  const totalPaid = contracts.reduce((sum, c) => sum + c.paidTotal, 0);
  const totalRemaining = contracts.reduce((sum, c) => sum + c.remainingTotal, 0);

  return (
    <div>
      <PageHeader
        title="Ödemeler & Taksitler"
        subtitle="Öğrencinizin kurs sözleşmelerini ve taksit durumlarını takip edin"
        actions={
          children.length > 1 ? (
            <select
              className={`${inputClass} w-56`}
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
            >
              {children.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.fullName}
                </option>
              ))}
            </select>
          ) : undefined
        }
      />

      {error && <Alert className="mb-4">{error}</Alert>}

      {loading ? (
        <Spinner />
      ) : children.length === 0 ? (
        <EmptyState
          title="Bağlı öğrenci bulunamadı"
          description="Hesabınıza tanımlı öğrenci kaydı henüz yok."
          icon={<Wallet className="h-8 w-8" />}
        />
      ) : loadingContracts ? (
        <Spinner />
      ) : contracts.length === 0 ? (
        <EmptyState
          title="Ödeme planı yok"
          description="Seçili öğrenci için kayıtlı sözleşme bulunmuyor."
          icon={<Wallet className="h-8 w-8" />}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card className="p-4">
              <p className="text-xs text-slate-500">Toplam Net Tutar</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{formatTL(totalNet)}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Ödenen Toplam</p>
              <p className="mt-1 text-xl font-bold text-emerald-700">{formatTL(totalPaid)}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Kalan Toplam</p>
              <p className="mt-1 text-xl font-bold text-rose-600">{formatTL(totalRemaining)}</p>
            </Card>
          </div>

          {contracts.map((c) => (
            <Card key={c.id} className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    {c.courseLabel || c.className || 'Kurs Sözleşmesi'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {c.studentName} · Oluşturulma: {formatDate(c.createdAtUtc)}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-slate-600">
                    Ödenen: <strong className="text-emerald-700">{formatTL(c.paidTotal)}</strong>
                  </span>
                  <span className="text-slate-600">
                    Kalan: <strong className="text-rose-600">{formatTL(c.remainingTotal)}</strong>
                  </span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">Taksit</th>
                      <th className="px-4 py-2.5">Vade Tarihi</th>
                      <th className="px-4 py-2.5 text-right">Tutar</th>
                      <th className="px-4 py-2.5 text-right">Ödenen</th>
                      <th className="px-4 py-2.5 text-right">Kalan</th>
                      <th className="px-4 py-2.5">Durum</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {c.installments.map((inst) => {
                      const meta = INSTALLMENT_META[inst.status];
                      return (
                        <tr key={inst.id}>
                          <td className="px-4 py-2.5 font-medium text-slate-800">
                            {inst.installmentNo}. Taksit
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">
                            {formatDate(inst.dueDateUtc)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium text-slate-900">
                            {formatTL(inst.amount)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-emerald-700">
                            {formatTL(inst.paidAmount)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-700">
                            {formatTL(Math.max(0, inst.amount - inst.paidAmount))}
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge tone={meta.tone}>{meta.label}</Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
