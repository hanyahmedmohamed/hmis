import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Opt { id: string; name: string }
interface Item extends Opt { unit: string | null; bigUnit: string | null; conversionFactor: string | number | null }
interface Pr {
  id: string; store: string; note: string | null; status: string; currentLevel: number; requestedBy: string; createdAt: string; canAct: boolean;
  requestDate: string | null; department: string | null; requestedByName: string | null; description: string | null;
  lines: { item: string; qty: number; unit: string | null; note: string | null }[] | null;
  actions: { level: number; action: string; by: string; note: string | null }[] | null;
}
interface Line { itemId: string; unitType: 'small' | 'big'; qty: string; note: string }
const emptyLine = (): Line => ({ itemId: '', unitType: 'small', qty: '', note: '' });
const today = () => new Date().toLocaleDateString('en-CA');


const STATUS: Record<string, string> = { pending: 'قيد الاعتماد', approved: 'معتمد', rejected: 'مرفوض', ordered: 'اتحول لأمر توريد' };
const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function PurchaseRequests() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [stores, setStores] = useState<Opt[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [users, setUsers] = useState<{ id: string; fullName: string }[]>([]);
  const [levels, setLevels] = useState<string[][]>([]);
  const [list, setList] = useState<Pr[]>([]);
  const [storeId, setStoreId] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [requestDate, setRequestDate] = useState(today());
  const [department, setDepartment] = useState('');
  const [departments, setDepartments] = useState<string[]>([]);
  const [requestedByName, setRequestedByName] = useState('');
  const [description, setDescription] = useState('');
  const [msg, setMsg] = useState('');

  const loadList = () => api.get('/purchase-requests').then((r) => setList(r.data)).catch((e) => setMsg(errMsg(e)));

  useEffect(() => {
    api.get('/purchase-requests/options').then((r) => {
      setStores(r.data.stores); setItems(r.data.items);
      setRequestedByName(r.data.userName);
      if (r.data.stores.length) setStoreId(r.data.stores[0].id);
    }).catch((e) => setMsg(errMsg(e)));
    api.get('/ref-lists/departments').then((r) => {
      if (Array.isArray(r.data)) setDepartments(r.data.map((x: { name?: string }) => x.name ?? '').filter(Boolean));
    }).catch(() => {});
    loadList();
    if (isAdmin) {
      api.get('/stores/users/all').then((r) => setUsers(r.data));
      api.get('/purchase-requests/steps').then((r) => {
        const m = new Map<number, string[]>();
        for (const s of r.data as { level: number; userId: string }[]) m.set(s.level, [...(m.get(s.level) ?? []), s.userId]);
        setLevels([...m.keys()].sort((a, b) => a - b).map((k) => m.get(k)!));
      });
    }
  }, [isAdmin]);

  const setLine = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...p } : l)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!storeId) return setMsg('اختار المخزن');
    if (!requestDate || !department.trim() || !requestedByName.trim() || !description.trim()) return setMsg('كمل الحقول المطلوبة');
    if (lines.some((l) => !l.itemId || !(Number(l.qty) > 0))) return setMsg('كل سطر لازم فيه صنف ووحدة وكمية');
    try {
      await api.post('/purchase-requests', {
        storeId, requestDate, department, requestedByName, description, note: note || undefined,
        lines: lines.map((l) => ({ itemId: l.itemId, unitType: l.unitType, qty: Number(l.qty), note: l.note || undefined })),
      });
      setMsg('تم إرسال الطلب للاعتماد');
      setLines([emptyLine()]); setNote(''); setDescription(''); setDepartment(''); setRequestDate(today());
      loadList();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function decide(id: string, what: 'approve' | 'reject') {
    const n = what === 'reject' ? (window.prompt('سبب الرفض (اختياري)') ?? '') : '';
    try {
      await api.patch(`/purchase-requests/${id}/${what}`, { note: n || undefined });
      setMsg('تم');
      loadList();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function saveLevels() {
    try {
      await api.put('/purchase-requests/steps', { levels: levels.filter((l) => l.length).map((userIds) => ({ userIds })) });
      setMsg('تم حفظ المستويات');
    } catch (err) { setMsg(errMsg(err)); }
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>طلبات الشراء</h1>
        <Link to="/">الرئيسية</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      {isAdmin && (
        <>
          <h3>مستويات الاعتماد (للأدمن)</h3>
          <p>كل مستوى بيعتمد بعد اللي قبله. جوه المستوى الواحد، أي واحد من المختارين يقدر يعتمد.</p>
          {levels.map((l, i) => (
            <div key={i} style={{ marginBottom: 6 }}>
              المستوى {i + 1}:{' '}
              <select multiple value={l} onChange={(e) => setLevels((ls) => ls.map((x, idx) => (idx === i ? Array.from(e.target.selectedOptions).map((o) => o.value) : x)))}>
                {users.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
              </select>{' '}
              <button type="button" onClick={() => setLevels((ls) => ls.filter((_, idx) => idx !== i))}>حذف</button>
            </div>
          ))}
          <button type="button" onClick={() => setLevels((ls) => [...ls, []])}>+ مستوى</button>{' '}
          <button type="button" onClick={saveLevels}>حفظ المستويات</button>
        </>
      )}

      <h3>طلب شراء جديد</h3>
      {stores.length ? (
        <form onSubmit={submit}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <label>التاريخ *<br /><input type="date" required value={requestDate} onChange={(e) => setRequestDate(e.target.value)} /></label>
            <label>الإدارة *<br />
              <input list="pr-departments" required value={department} onChange={(e) => setDepartment(e.target.value)} />
              <datalist id="pr-departments">{departments.map((d) => <option key={d} value={d} />)}</datalist>
            </label>
            <label>تم الطلب بواسطة *<br /><input required value={requestedByName} onChange={(e) => setRequestedByName(e.target.value)} /></label>
            <label>المخزن *<br />
              <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label>الوصف *<br /><input required value={description} onChange={(e) => setDescription(e.target.value)} /></label>
            <label>الحالة<br /><input readOnly value="New" /></label>
            <label>ملاحظات<br /><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
          </div>

          <h4>تفاصيل الحركة</h4>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%' }}>
              <thead><tr><th>الصنف *</th><th>وحدة *</th><th>الكمية *</th><th>ملاحظات</th><th /></tr></thead>
              <tbody>
                {lines.map((l, i) => {
                  const item = items.find((it) => it.id === l.itemId);
                  return (
                    <tr key={i}>
                      <td>
                        <select required value={l.itemId} onChange={(e) => setLine(i, { itemId: e.target.value, unitType: 'small' })}>
                          <option value="">اختار الصنف</option>
                          {items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                        </select>
                      </td>
                      <td>
                        <select value={l.unitType} onChange={(e) => setLine(i, { unitType: e.target.value as Line['unitType'] })}>
                          <option value="small">{item?.unit || 'وحدة'}</option>
                          {item?.bigUnit && Number(item.conversionFactor) > 0 && <option value="big">{item.bigUnit}</option>}
                        </select>
                      </td>
                      <td><input type="number" required min={1} step={1} value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} /></td>
                      <td><input value={l.note} onChange={(e) => setLine(i, { note: e.target.value })} /></td>
                      <td>{lines.length > 1 && <button type="button" onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))}>حذف</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button type="button" style={{ marginTop: 6 }} onClick={() => setLines((ls) => [...ls, emptyLine()])}>+ صنف</button>{' '}
          <button style={{ marginTop: 6 }}>إرسال للاعتماد</button>
        </form>
      ) : <p>مفيش مخزن متحدد ليك بصلاحية "طلب". كلّم الأدمن.</p>}

      <h3>الطلبات</h3>
      {list.map((r) => (
        <div key={r.id} style={{ border: '1px solid #ccc', borderRadius: 6, padding: 12, marginBottom: 12 }}>
          <div>
            <b>{r.store}</b> ({r.requestedBy}) — {new Date(r.requestDate ?? r.createdAt).toLocaleDateString('ar-EG')} — <b>{r.status === 'pending' && !r.actions?.length ? 'New' : (STATUS[r.status] ?? r.status)}</b>
            {r.status === 'pending' && ` (المستوى ${r.currentLevel})`}
            {r.department && <div>الإدارة: {r.department} — تم الطلب بواسطة: {r.requestedByName}</div>}
            {r.description && <div>الوصف: {r.description}</div>}
            {r.note && <div>ملاحظات: {r.note}</div>}
          </div>
          <div>{(r.lines ?? []).map((l) => `${l.item} × ${l.qty} ${l.unit ?? ''}${l.note ? ` (${l.note})` : ''}`).join('، ')}</div>
          {(r.actions ?? []).map((a, i) => (
            <div key={i} style={{ color: '#555' }}>
              مستوى {a.level}: {a.action === 'approved' ? 'اعتمد' : 'رفض'} — {a.by}{a.note ? ` (${a.note})` : ''}
            </div>
          ))}
          {r.canAct && (
            <div style={{ marginTop: 6 }}>
              <button onClick={() => decide(r.id, 'approve')}>اعتماد</button>{' '}
              <button onClick={() => decide(r.id, 'reject')}>رفض</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
