import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Patient {
  id: string;
  mrn: string;
  fullName: string;
}

interface Invoice {
  id: string;
  number: string;
  total: string;
  paid: string; insurerShare: string; insurerName: string | null;
  status: 'unpaid' | 'partial' | 'paid' | 'void';
  patient: Patient;
  createdAt: string;
}

interface Item {
  description: string;
  quantity: number;
  unitPrice: number;
}

const statusNames = { unpaid: 'غير مدفوعة', partial: 'مدفوعة جزئياً', paid: 'مدفوعة', void: 'ملغية' };
const statusColors = { unpaid: '#dc2626', partial: '#d97706', paid: '#16a34a', void: '#64748b' };
const input = { padding: 8, width: '100%', boxSizing: 'border-box' as const };

function errorText(err: unknown) {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
}

function printInvoice(inv: Invoice) {
  const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  const total = Number(inv.total);
  const insurer = Number(inv.insurerShare);
  const patientShare = total - insurer;
  const paid = Number(inv.paid);
  const remaining = Math.max(0, patientShare - paid);
  const rows: [string, string][] = [
    ['الإجمالي', total.toFixed(2)],
    ['نصيب التأمين' + (inv.insurerName ? ' (' + esc(inv.insurerName) + ')' : ''), insurer.toFixed(2)],
    ['المطلوب من المريض', patientShare.toFixed(2)],
    ['المدفوع', paid.toFixed(2)],
    ['المتبقي', remaining.toFixed(2)],
  ];
  const w = window.open('', '_blank', 'width=700,height=800');
  if (!w) return;
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(inv.number)}</title>
<style>body{font-family:sans-serif;padding:32px}table{width:100%;border-collapse:collapse;margin-top:16px}td{padding:10px;border-bottom:1px solid #cbd5e1}td:last-child{text-align:left;font-weight:600}</style></head><body>
<h2>فاتورة ${esc(inv.number)}</h2>
<p>المريض: ${esc(inv.patient.fullName)} (${esc(inv.patient.mrn)})</p>
<p>التاريخ: ${new Date(inv.createdAt).toLocaleDateString('ar-EG')}</p>
<table>${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
</body></html>`);
  w.document.close();
  w.focus();
  w.print();
}
export default function Invoices() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [patientId, setPatientId] = useState('');
  const [items, setItems] = useState<Item[]>([{ description: '', quantity: 1, unitPrice: 0 }]);
  const [payAmounts, setPayAmounts] = useState<Record<string, string>>({});

  async function load() {
    try {
      const [i, p] = await Promise.all([api.get('/invoices'), api.get('/patients')]);
      setInvoices(i.data);
      setPatients(p.data);
    } catch {
      setError('تعذّر تحميل البيانات');
    }
  }

  useEffect(() => {
    load();
  }, []);

  function updateItem(idx: number, patch: Partial<Item>) {
    setItems(items.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }

  const draftTotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      const res = await api.post('/invoices', { patientId, items });
      setMsg(`تم إنشاء الفاتورة ${res.data.number}`);
      setItems([{ description: '', quantity: 1, unitPrice: 0 }]);
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function handlePay(id: string) {
    setError('');
    setMsg('');
    try {
      await api.post(`/invoices/${id}/payments`, { amount: Number(payAmounts[id]) });
      setPayAmounts({ ...payAmounts, [id]: '' });
      setMsg('تم تسجيل الدفعة');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>الفواتير</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24, gridTemplateColumns: '1fr 2fr' }}>
        <form onSubmit={handleCreate} style={{ background: 'white', padding: 20, borderRadius: 12, alignSelf: 'start' }}>
          <h3 style={{ marginTop: 0 }}>فاتورة جديدة</h3>
          <label>المريض</label>
          <select style={input} value={patientId} onChange={(e) => setPatientId(e.target.value)} required>
            <option value="">اختر مريض</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>{p.mrn} - {p.fullName}</option>
            ))}
          </select>

          <h4>البنود</h4>
          {items.map((it, idx) => (
            <div key={idx} style={{ display: 'grid', gridTemplateColumns: '3fr 1fr 1.5fr auto', gap: 6, marginBottom: 6 }}>
              <input style={input} placeholder="الخدمة" value={it.description} onChange={(e) => updateItem(idx, { description: e.target.value })} required minLength={2} />
              <input style={input} type="number" min={1} value={it.quantity} onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })} required />
              <input style={input} type="number" min={0} step="0.01" value={it.unitPrice} onChange={(e) => updateItem(idx, { unitPrice: Number(e.target.value) })} required />
              {items.length > 1 && (
                <button type="button" onClick={() => setItems(items.filter((_, i) => i !== idx))}>✕</button>
              )}
            </div>
          ))}
          <button type="button" onClick={() => setItems([...items, { description: '', quantity: 1, unitPrice: 0 }])}>
            + بند
          </button>
          <p><strong>الإجمالي: {draftTotal.toFixed(2)}</strong></p>

          {error && <p style={{ color: '#dc2626' }}>{error}</p>}
          {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
          <button type="submit" style={{ width: '100%', padding: 10, background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
            إنشاء الفاتورة
          </button>
        </form>

        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'right', borderBottom: '2px solid #e2e8f0' }}>
                <th>الرقم</th>
                <th>المريض</th>
                <th>الإجمالي</th>
                <th>التأمين</th><th>على المريض</th><th>المدفوع</th>
                <th>الحالة</th>
                <th>دفع</th><th></th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td>{inv.number}</td>
                  <td>{inv.patient.fullName}</td>
                  <td>{inv.total}</td>
                  <td>{inv.insurerShare} {inv.insurerName}</td><td>{(Number(inv.total) - Number(inv.insurerShare)).toFixed(2)}</td><td>{inv.paid}</td>
                  <td style={{ color: statusColors[inv.status] }}>{statusNames[inv.status]}</td>
                  <td>
                    {(inv.status === 'unpaid' || inv.status === 'partial') && (
                      <span style={{ display: 'flex', gap: 4 }}>
                        <input
                          type="number"
                          min={0.01}
                          step="0.01"
                          style={{ width: 80, padding: 4 }}
                          value={payAmounts[inv.id] ?? ''}
                          onChange={(e) => setPayAmounts({ ...payAmounts, [inv.id]: e.target.value })}
                        />
                        <button onClick={() => handlePay(inv.id)} disabled={!payAmounts[inv.id]}>دفع</button>
                      </span>
                    )}
                  </td>
                  <td><button onClick={() => printInvoice(inv)}>طباعة</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {invoices.length === 0 && <p>لا توجد فواتير</p>}
        </section>
      </main>
    </div>
  );
}

