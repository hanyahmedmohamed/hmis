import { useState } from 'react';
import { t } from '../lang';

export interface Copay { serviceId: string; type: string; value: string }

// خانة تحمّل المريض: نسبة أو مبلغ
export default function CopayCell({ current, onSave }: { current?: Copay; onSave: (next: { type: string; value: number } | null) => void }) {
  const [type, setType] = useState(current?.type ?? '');
  const [value, setValue] = useState(current ? String(Number(current.value)) : '');
  const changed = type !== (current?.type ?? '') || (!!type && value !== (current ? String(Number(current.value)) : ''));
  const valid = !type || (value !== '' && Number(value) >= 0 && (type !== 'pct' || Number(value) <= 100));
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <select value={type} onChange={(e) => setType(e.target.value)}>
        <option value="">{t('بدون')}</option>
        <option value="pct">{t('نسبة %')}</option>
        <option value="amount">{t('مبلغ')}</option>
      </select>
      <input type="number" min={0} max={type === 'pct' ? 100 : undefined} step="0.01" value={value} disabled={!type} onChange={(e) => setValue(e.target.value)} style={{ width: 80 }} />
      <button type="button" disabled={!changed || !valid} onClick={() => onSave(type ? { type, value: Number(value) } : null)}>{t('حفظ')}</button>
    </div>
  );
}
