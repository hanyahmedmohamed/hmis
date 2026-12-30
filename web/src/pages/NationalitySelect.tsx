import { useEffect, useState } from 'react';
import type { SelectHTMLAttributes } from 'react';
import { api } from '../api';

// قايمة الجنسيات من "البيانات الأساسية"، ومصرى أول واحدة
export default function NationalitySelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const [list, setList] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api.get<{ name: string; isActive: boolean }[]>('/ref-lists/nationalities')
      .then((r) => setList(r.data.filter((x) => x.isActive).map((x) => x.name)))
      .catch(() => setFailed(true));
  }, []);

  // القيمة المحفوظة قبل كده بتفضل ظاهرة حتى لو مش في القايمة
  const saved = String(props.value ?? props.defaultValue ?? '');
  const names = [...new Set(['مصرى', ...(saved ? [saved] : []), ...list])];

  return (
    <>
      <select {...props}>
        <option value="">اختر</option>
        {names.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      {failed && <small style={{ color: '#dc2626' }}>تعذّر تحميل قايمة الجنسيات</small>}
    </>
  );
}
