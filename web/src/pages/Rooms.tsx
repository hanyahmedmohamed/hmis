import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Floor { id: string; name: string }
interface Room { id: string; name: string; floorId: string; typeId: string }
interface Bed { id: string; number: string; roomId: string }
interface Type { id: string; name: string; serviceId: string; price: string | null }
interface TypeService { typeId: string; serviceId: string; qty: number; name: string }
interface Service { id: string; name: string; category: string }
interface Operation { serviceId: string; name: string; stayDays: number; suppliesLimit: string; drugsLimit: string }
interface Setup { operationServices: { operationId: string; serviceId: string; qty: number; name: string }[]; operations: Operation[]; floors: Floor[]; rooms: Room[]; beds: Bed[]; types: Type[]; typeServices: TypeService[]; services: Service[] }

const box = { background: 'white', padding: 20, borderRadius: 12 };
const row = { display: 'flex', gap: 8, flexWrap: 'wrap' as const, alignItems: 'center', margin: '8px 0' };
const input = { padding: 8 };

export default function Rooms() {
  const [d, setD] = useState<Setup>({ floors: [], rooms: [], beds: [], types: [], typeServices: [], services: [], operations: [], operationServices: [] });
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      setD((await api.get('/stay/setup')).data);
    } catch {
      setMsg('تعذّر تحميل البيانات');
    }
  }
  useEffect(() => { load(); }, []);

  async function act(fn: () => Promise<unknown>) {
    setMsg('');
    try {
      await fn();
      setMsg('تم الحفظ');
      await load();
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setMsg(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  function submit(e: FormEvent<HTMLFormElement>, send: (f: Record<string, string>) => Promise<unknown>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    act(async () => { await send(values); form.reset(); });
  }

  const del = (url: string) => { if (confirm('تأكيد الحذف؟')) act(() => api.delete(url)); };
  // خدمات قسم الإقامة (ولو مفيش قسم بالاسم ده بنعرض الكل)
  const stayOnly = d.services.filter((s) => s.category.includes('قام'));
  const stayOptions = (stayOnly.length ? stayOnly : d.services).map((s) => <option key={s.id} value={s.id}>{s.name}</option>);
  const opsOnly = d.services.filter((s) => s.category.includes('عملي'));
  const saveOpServices = (opId: string, list: { serviceId: string; qty: number }[]) =>
    api.put(`/stay/operations/${opId}/services`, { services: list.map(({ serviceId, qty }) => ({ serviceId, qty })) });
  const typeOptions = d.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>);

  // حفظ خدمات نوع الإقامة (القايمة كلها مرة واحدة)
  const saveServices = (typeId: string, list: { serviceId: string; qty: number }[]) =>
    api.put(`/stay/types/${typeId}/services`, { services: list.map(({ serviceId, qty }) => ({ serviceId, qty })) });

  return (
    <div dir="rtl" style={{ minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>الأدوار والغرف وأنواع الإقامة</strong>
        <Link to="/wards" style={{ color: 'white' }}>الأسرّة والدخول</Link>
      </header>
      <main style={{ padding: 24, display: 'grid', gap: 24 }}>
        {msg && <p role="status">{msg}</p>}

        <section style={box}>
          <h3 style={{ marginTop: 0 }}>1) أنواع الإقامة وخدماتها (كل 24 ساعة)</h3>
          <form style={row} onSubmit={(e) => submit(e, (f) => api.post('/stay/types', { serviceId: f.serviceId, name: f.name || undefined }))}>
            <select style={input} name="serviceId" required><option value="">خدمة الإقامة (مثلاً double)...</option>{stayOptions}</select>
            <input style={input} name="name" placeholder="اسم النوع (اختياري)" />
            <button>إضافة نوع</button>
          </form>
          <p>السعر بييجي من <Link to="/prices">قوائم الأسعار</Link> حسب قايمة المريض.</p>
          {d.types.map((t) => {
            const mine = d.typeServices.filter((s) => s.typeId === t.id);
            return (
              <div key={t.id} style={{ borderTop: '1px solid #e2e8f0', paddingTop: 8 }}>
                <div style={row}>
                  <strong>{t.name}</strong>
                  <select style={input} value={t.serviceId} aria-label="خدمة الإقامة" onChange={(e) => act(() => api.put(`/stay/types/${t.id}/service`, { serviceId: e.target.value }))}>
                    {!stayOnly.some((s) => s.id === t.serviceId) && <option value={t.serviceId}>{d.services.find((s) => s.id === t.serviceId)?.name}</option>}
                    {stayOptions}
                  </select>
                  <span>سعر القايمة الأساسية: {t.price ?? 'غير مسعّر'}</span>
                  <button type="button" onClick={() => del(`/stay/types/${t.id}`)}>حذف النوع</button>
                </div>
                {mine.map((s) => (
                  <div key={s.serviceId} style={row}>
                    <span>{s.name} × {s.qty}</span>
                    <button type="button" onClick={() => act(() => saveServices(t.id, mine.filter((x) => x !== s)))}>شيل</button>
                  </div>
                ))}
                <form style={row} onSubmit={(e) => submit(e, (f) => saveServices(t.id, [...mine.filter((x) => x.serviceId !== f.serviceId), { serviceId: f.serviceId, qty: Number(f.qty) }]))}>
                  <select style={input} name="serviceId" required>
                    <option value="">خدمة تنزل مع الإقامة...</option>
                    {d.services.filter((s) => s.id !== t.serviceId).map((s) => <option key={s.id} value={s.id}>{s.category} - {s.name}</option>)}
                  </select>
                  <input style={{ ...input, width: 80 }} name="qty" type="number" min="1" max="100" defaultValue={1} aria-label="العدد في اليوم" required />
                  <button>إضافة خدمة</button>
                </form>
              </div>
            );
          })}
        </section>

        <section style={box}>
          <h3 style={{ marginTop: 0 }}>2) الأدوار والغرف والأسرّة</h3>
          <form style={row} onSubmit={(e) => submit(e, (f) => api.post('/stay/floors', f))}>
            <input style={input} name="name" placeholder="اسم الدور" required />
            <button>إضافة دور</button>
          </form>
          {d.floors.map((floor) => (
            <div key={floor.id} style={{ borderTop: '2px solid #e2e8f0', paddingTop: 8 }}>
              <div style={row}>
                <strong>{floor.name}</strong>
                <button type="button" onClick={() => del(`/stay/floors/${floor.id}`)}>حذف الدور</button>
              </div>
              {d.rooms.filter((r) => r.floorId === floor.id).map((room) => (
                <div key={room.id} style={{ marginInlineStart: 24 }}>
                  <div style={row}>
                    <span>غرفة {room.name}</span>
                    <select style={input} value={room.typeId} aria-label="نوع الإقامة" onChange={(e) => act(() => api.put(`/stay/rooms/${room.id}`, { typeId: e.target.value }))}>{typeOptions}</select>
                    <button type="button" onClick={() => del(`/stay/rooms/${room.id}`)}>حذف الغرفة</button>
                  </div>
                  <div style={{ ...row, marginInlineStart: 24 }}>
                    {d.beds.filter((b) => b.roomId === room.id).map((b) => (
                      <button type="button" key={b.id} title="حذف السرير" onClick={() => del(`/stay/beds/${b.id}`)}>سرير {b.number} ✕</button>
                    ))}
                    <form style={{ display: 'flex', gap: 4 }} onSubmit={(e) => submit(e, (f) => api.post('/stay/beds', { roomId: room.id, number: f.number }))}>
                      <input style={{ width: 90 }} name="number" placeholder="رقم السرير" required />
                      <button>+ سرير</button>
                    </form>
                  </div>
                </div>
              ))}
              <form style={{ ...row, marginInlineStart: 24 }} onSubmit={(e) => submit(e, (f) => api.post('/stay/rooms', { ...f, floorId: floor.id }))}>
                <input style={input} name="name" placeholder="رقم/اسم الغرفة" required />
                <select style={input} name="typeId" required><option value="">نوع الإقامة...</option>{typeOptions}</select>
                <button>إضافة غرفة</button>
              </form>
            </div>
          ))}
        </section>
        <section style={box}>
          <h3 style={{ marginTop: 0 }}>3) العمليات (السعر الشامل بيغطي إيه)</h3>
          <form style={row} onSubmit={(e) => submit(e, (f) => api.put(`/stay/operations/${f.serviceId}`, { stayDays: Number(f.stayDays), suppliesLimit: Number(f.suppliesLimit), drugsLimit: Number(f.drugsLimit) }))}>
            <select style={input} name="serviceId" required>
              <option value="">العملية...</option>
              {(opsOnly.length ? opsOnly : d.services).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <label>أيام إقامة <input style={{ ...input, width: 80 }} name="stayDays" type="number" min="0" defaultValue={1} required /></label>
            <label>حد المستلزمات <input style={{ ...input, width: 110 }} name="suppliesLimit" type="number" min="0" step="0.01" required /></label>
            <label>حد الأدوية <input style={{ ...input, width: 110 }} name="drugsLimit" type="number" min="0" step="0.01" required /></label>
            <button>حفظ</button>
          </form>
          <p>سعر العملية من قوائم الأسعار. ولتعديل عملية، اختارها تاني واحفظ.</p>
          {d.operations.map((o) => (
            <div key={o.serviceId} style={row}>
              <strong>{o.name}</strong>
              <span>إقامة {o.stayDays} يوم، مستلزمات {o.suppliesLimit}، أدوية {o.drugsLimit}</span>
              <button type="button" onClick={() => del(`/stay/operations/${o.serviceId}`)}>حذف</button>
              <div style={{ width: '100%' }}>
                {d.operationServices.filter((x) => x.operationId === o.serviceId).map((x) => (
                  <span key={x.serviceId} style={{ marginInlineEnd: 12 }}>
                    {x.name} × {x.qty}{' '}
                    <button type="button" onClick={() => act(() => saveOpServices(o.serviceId, d.operationServices.filter((y) => y.operationId === o.serviceId && y.serviceId !== x.serviceId)))}>×</button>
                  </span>
                ))}
                <form style={row} onSubmit={(e) => submit(e, (f) => saveOpServices(o.serviceId, [...d.operationServices.filter((y) => y.operationId === o.serviceId && y.serviceId !== f.serviceId), { serviceId: f.serviceId, qty: Number(f.qty) }]))}>
                  <select style={input} name="serviceId" required>
                    <option value="">خدمة داخل الباكدج...</option>
                    {d.services.filter((s) => s.id !== o.serviceId).map((s) => <option key={s.id} value={s.id}>{s.category} - {s.name}</option>)}
                  </select>
                  <input style={{ ...input, width: 70 }} name="qty" type="number" min="1" max="100" defaultValue={1} required />
                  <button>إضافة</button>
                </form>
              </div>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
