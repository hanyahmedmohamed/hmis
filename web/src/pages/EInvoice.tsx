import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

type Data = Record<string, string>;
type Doc = { id: string; kind: 'invoice' | 'receipt'; number: string; date: string; party: string | null; total: number; errors: string[]; document: object };
const ADDRESS: [string, string][] = [['governate', 'المحافظة'], ['regionCity', 'المدينة'], ['street', 'الشارع'], ['buildingNumber', 'رقم المبنى']];
const COMPANY: [string, string][] = [['taxId', 'الرقم الضريبي'], ...ADDRESS];
const OWN: [string, string][] = [['name', 'اسم المنشأة'], ...COMPANY, ['activityCode', 'كود النشاط'], ['branchId', 'كود الفرع'], ['posSerial', 'سيريال نقطة البيع (للإيصال)']];
const today = new Date().toISOString().slice(0, 10);

export default function EInvoice() {
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [kind, setKind] = useState<Doc['kind']>('invoice');
  const [docs, setDocs] = useState<Doc[]>([]);
  const [settings, setSettings] = useState<Data>({});
  const [parties, setParties] = useState<Record<string, Data>>({});
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [party, setParty] = useState('');
  const [partyData, setPartyData] = useState<Data>({});
  const [msg, setMsg] = useState('');

  const load = () => api.get('/finance/eta', { params: { from, to } })
    .then((r) => { setDocs(r.data.docs); setSettings(r.data.settings); setParties(r.data.parties); setCompanies(r.data.companies); })
    .catch(() => setMsg('حصل خطأ في التحميل'));
  useEffect(() => { load(); }, [from, to]);

  const save = (data: Data, name?: string) => api.post('/finance/eta', { data, party: name })
    .then(() => { setMsg('تم الحفظ'); load(); }).catch(() => setMsg('حصل خطأ في الحفظ'));
  const fields = (list: [string, string][], v: Data, set: (d: Data) => void) => list.map(([k, label]) => (
    <label key={k}>{label}<input value={v[k] ?? ''} onChange={(e) => set({ ...v, [k]: e.target.value })} /></label>
  ));
  const shown = docs.filter((d) => d.kind === kind);
  const ready = shown.filter((d) => !d.errors.length);
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ documents: ready.map((d) => d.document) }, null, 2)], { type: 'application/json' }));
    a.download = 'eta-' + kind + '-' + from + '-' + to + '.json';
    a.click();
  };

  return (
    <div dir="rtl" style={{ padding: 16 }}>
      <nav><Link to="/finance">المالية</Link> | <Link to="/">الرئيسية</Link></nav>
      <h2>الفاتورة والإيصال الإلكتروني</h2>
      <p>تجهيز ومراجعة المستندات. الإرسال لمصلحة الضرائب لسه متفعلش، والضريبة مش محسوبة.</p>
      {msg && <p>{msg}</p>}
      <details><summary>بيانات المنشأة</summary>
        {fields(OWN, settings, setSettings)}
        <button onClick={() => save(settings)}>حفظ</button>
      </details>
      <details><summary>بيانات الشركات</summary>
        <select value={party} onChange={(e) => { setParty(e.target.value); setPartyData(parties[e.target.value] ?? {}); }}>
          <option value="">اختار الشركة</option>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {party && <>{fields(COMPANY, partyData, setPartyData)}<button onClick={() => save(partyData, party)}>حفظ</button></>}
      </details>
      <p>
        من <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        إلى <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <button disabled={kind === 'invoice'} onClick={() => setKind('invoice')}>فواتير الشركات</button>
        <button disabled={kind === 'receipt'} onClick={() => setKind('receipt')}>إيصالات الكاش</button>
        <button disabled={!ready.length} onClick={download}>تنزيل الجاهز ({ready.length})</button>
      </p>
      <table>
        <thead><tr><th>الرقم</th><th>التاريخ</th><th>{kind === 'invoice' ? 'الشركة' : 'المريض'}</th><th>المبلغ</th><th>الحالة</th></tr></thead>
        <tbody>{shown.map((d) => (
          <tr key={d.id}><td>{d.number}</td><td>{d.date.slice(0, 10)}</td><td>{d.party}</td><td>{d.total.toFixed(2)}</td>
            <td>{d.errors.length ? d.errors.map((e) => <div key={e}>{e}</div>) : 'جاهز للمراجعة'}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
