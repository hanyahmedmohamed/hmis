import { useEffect, useState } from 'react';
import { api } from '../api';

interface Rule { category: string | null; type: string | null; value: string | null; maxCompany: string | null }
interface Data { credit: boolean; categories: string[]; rules: Rule[]; categoryCopay: Record<string, number> | null; maxCompanyType: string | null; maxCompanyValue: string | null }

const show = (r?: Rule) => (r?.type ? (r.type === 'pct' ? `${Number(r.value)}%` : `${Number(r.value)} للوحدة`) : '—');

export default function ChargeLimits({ refId, disabled, onSaved, onError }: { refId: string; disabled: boolean; onSaved: () => void; onError: (e: unknown) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [type, setType] = useState('');
  const [value, setValue] = useState('');
  const [cats, setCats] = useState<Record<string, string>>({});

  useEffect(() => {
    let current = true;
    setData(null);
    api.get(`/charges/admission/${refId}/limits`).then((r) => {
      if (!current) return;
      const d: Data = r.data;
      setData(d);
      setType(d.maxCompanyType ?? '');
      setValue(d.maxCompanyValue == null ? '' : String(Number(d.maxCompanyValue)));
      setCats(Object.fromEntries(Object.entries(d.categoryCopay ?? {}).map(([k, v]) => [k, String(v)])));
    }).catch(onError);
    return () => { current = false; };
  }, [refId]);

  if (!data?.credit) return null;
  const overall = data.rules.find((r) => !r.category);

  async function save() {
    if (type && value === '') return onError({ response: { data: { message: 'اكتب قيمة الحد الأقصى' } } });
    try {
      await api.patch(`/charges/admission/${refId}/limits`, {
        maxCompanyType: type || null,
        maxCompanyValue: type ? Number(value) : null,
        categoryCopay: Object.fromEntries(Object.entries(cats).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)])),
      });
      onSaved();
    } catch (e) { onError(e); }
  }

  return (
    <fieldset disabled={disabled} style={{ marginTop: 12 }}>
      <legend>تحمّل الفاتورة للمريض ده</legend>
      <p>
        أقصى تحمّل للشركة:{' '}
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">حسب العقد{overall?.maxCompany != null ? ` (${Number(overall.maxCompany)})` : ''}</option>
          <option value="pct">نسبة من الفاتورة %</option>
          <option value="amount">قيمة</option>
        </select>{' '}
        {type && <input type="number" min={0} max={type === 'pct' ? 100 : undefined} step="0.01" value={value} onChange={(e) => setValue(e.target.value)} style={{ width: 100 }} />}
      </p>
      <table style={{ textAlign: 'right' }}>
        <thead><tr><th>القسم</th><th>تحمّل العقد</th><th>تحمّل المريض % (فاضي = العقد)</th></tr></thead>
        <tbody>
          {data.categories.map((c) => (
            <tr key={c}>
              <td>{c}</td>
              <td>{show(data.rules.find((r) => r.category === c && r.type) ?? overall)}</td>
              <td><input type="number" min={0} max={100} step="0.01" value={cats[c] ?? ''} onChange={(e) => setCats({ ...cats, [c]: e.target.value })} style={{ width: 90 }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" onClick={save}>حفظ التحمّل</button>
    </fieldset>
  );
}
