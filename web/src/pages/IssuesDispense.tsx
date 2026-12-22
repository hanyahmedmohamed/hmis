import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Store { id: string; name: string; kind?: string }
interface Req {
  id: string; storeId: string; toStore: string | null; department: string | null;
  status: string; approvedBy: string | null; requestedBy: string; createdAt: string;
  lines: { id: string; item: string; qty: number; issuedQty: number }[] | null;
}

const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function IssuesDispense() {
  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState('');
  const [approveIds, setApproveIds] = useState<string[]>([]);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');

  const load = () =>
    api.get('/issues/requests').then((r) => { setReqs(r.data); setQtys({}); }).catch((e) => setMsg(errMsg(e)));

  useEffect(() => {
    api.get('/issues/options').then((r) => {
      const mine = (r.data.stores as Store[]).filter((s) => (r.data.issueStoreIds as string[]).includes(s.id));
      setStores(mine);
      setApproveIds(r.data.approveStoreIds);
      if (mine.length) setStoreId(mine[0].id);
    }).catch((e) => setMsg(errMsg(e)));
    load();
  }, []);

  async function issue(r: Req, all: boolean) {
    const body = (r.lines ?? [])
      .map((l) => ({ lineId: l.id, qty: all ? l.qty - l.issuedQty : Number(qtys[l.id] ?? 0) }))
      .filter((x) => x.qty > 0);
    if (!body.length) return setMsg('اكتب الكمية اللي هتصرفها');
    try {
      await api.post(`/issues/requests/${r.id}/issue`, { lines: body });
      setMsg(r.toStore ? 'تم الصرف، الشحنة في الطريق للمخزن الطالب' : 'تم الصرف');
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function act(id: string, what: 'approve' | 'close') {
    try {
      await api.patch(`/issues/requests/${id}/${what}`);
      setMsg(what === 'approve' ? 'تم الاعتماد' : 'تم إغلاق الطلب');
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function reject(id: string) {
    try {
      await api.patch(`/issues/requests/${id}/reject`);
      setMsg('تم رفض الطلب');
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  const open = reqs.filter((r) => r.storeId === storeId && (r.status === 'pending' || r.status === 'partial'));

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>صرف الطلبات (مخازن وإدارات)</h1>
        <Link to="/stock">القايمة</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      {stores.length ? (
        <div>
          الصرف من:{' '}
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            {stores.map((s) => <option key={s.id} value={s.id}>{s.kind === 'pharmacy' ? '💊 ' : ''}{s.name}</option>)}
          </select>{' '}
          <button onClick={load}>تحديث</button>
        </div>
      ) : <p>مفيش مخزن أو صيدلية متحددة ليك بصلاحية "صرف". كلّم الأدمن.</p>}

      {stores.length > 0 && open.length === 0 && <p>مفيش طلبات مستنية الصرف من المخزن ده.</p>}
      {open.map((r) => (
        <div key={r.id} style={{ border: '1px solid #ccc', borderRadius: 6, padding: 12, marginTop: 12 }}>
          <div>
            الطالب: <b>{r.toStore ?? r.department}</b> ({r.requestedBy}) — {new Date(r.createdAt).toLocaleDateString('ar-EG')}
            {r.status === 'partial' && ' — صرف جزئي'}
            {r.department && !r.approvedBy && ' — مستني اعتماد'}
          </div>
          <table style={{ width: '100%', textAlign: 'right', marginTop: 6 }}>
            <thead><tr><th>الصنف</th><th>المطلوب</th><th>المصروف</th><th>المتبقي</th><th>اصرف الآن</th></tr></thead>
            <tbody>
              {(r.lines ?? []).map((l) => {
                const left = l.qty - l.issuedQty;
                return (
                  <tr key={l.id}>
                    <td>{l.item}</td><td>{l.qty}</td><td>{l.issuedQty}</td><td>{left}</td>
                    <td>{left > 0 && <input type="number" min={0} max={left} style={{ width: 70 }} value={qtys[l.id] ?? ''} onChange={(e) => setQtys((q) => ({ ...q, [l.id]: e.target.value }))} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div style={{ marginTop: 6 }}>
            {r.department && !r.approvedBy && approveIds.includes(storeId) && <button onClick={() => act(r.id, 'approve')}>اعتماد</button>}{' '}
            <button onClick={() => act(r.id, 'close')}>إغلاق الطلب</button>{' '}
            <button onClick={() => issue(r, false)}>صرف الكميات المكتوبة</button>{' '}
            <button onClick={() => issue(r, true)}>صرف كل المتبقي</button>{' '}
            {r.status === 'pending' && <button onClick={() => reject(r.id)}>رفض الطلب</button>}
          </div>
        </div>
      ))}
    </div>
  );
}