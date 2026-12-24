import { Modality } from './radiology.entity';

// تقدير نوع الأشعة من اسم الخدمة، والعادية هي الافتراضي
export function modalityOf(name: string): Modality {
  if (/رنين|mri/i.test(name)) return 'mri' as Modality;
  if (/مقطعية|ct\b/i.test(name)) return 'ct' as Modality;
  if (/سونار|موجات|ultra/i.test(name)) return 'ultrasound' as Modality;
  return 'xray' as Modality;
}
