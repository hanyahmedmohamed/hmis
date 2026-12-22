import { useSyncExternalStore } from 'react';

export type Lang = 'ar' | 'en';
const KEY = 'hmis-lang';

function read(): Lang {
  try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'ar'; } catch { return 'ar'; }
}
let lang: Lang = read();
const subs = new Set<() => void>();
const warned = new Set<string>();

const en: Record<string, string> = {
  'الرئيسية': 'Home',
  'دليل الخدمات': 'Service Catalog',
  'قوائم الأسعار': 'Price Lists',
  'الشركات': 'Companies',
  'الأقسام': 'Categories',
  'مفيش صلاحية': 'No permission',
  'مفيش صلاحية لقوائم الأسعار': 'No permission for price lists',
  'تعذّر التحميل': 'Failed to load',
  'تعذّر التحميل (محتاج صلاحية قايمة الأسعار)': 'Failed to load (price list permission required)',
  'تم الحفظ': 'Saved',
  'حصل خطأ': 'An error occurred',
  'حفظ': 'Save',
  'إلغاء': 'Cancel',
  'حذف': 'Delete',
  'تعديل': 'Edit',
  'إضافة': 'Add',
  'إنشاء': 'Create',
  'استيراد': 'Import',
  'تسعير': 'Apply prices',
  'احسب': 'Calculate',
  'القسم': 'Category',
  'الكود': 'Code',
  'الاسم': 'Name',
  'الخدمة': 'Service',
  'السعر': 'Price',
  'كل الأقسام': 'All categories',
  'الاسم بالعربي': 'Arabic name',
  'حفظ الأسماء': 'Save names',
  // الأقسام
  'هنا أسماء الأقسام بس (عربي وإنجليزي). الخصم ونسبة الخدمة الطبية بتتظبط من قوائم الأسعار والشركات': 'Category names only (Arabic and English). Discounts and medical service percentages are set in Price Lists and Companies.',
  'قسم جديد': 'New category',
  'عدد الخدمات': 'Services count',
  'حذف القسم؟': 'Delete this category?',
  // دليل الخدمات
  'هنا بتعرّف الخدمات بس (كود + اسم عربي + اسم إنجليزي + قسم). الأسعار والربط من قوائم الأسعار والشركات': 'Define services only here (code + Arabic name + English name + category). Prices and linking are done from Price Lists and Companies.',
  'خدمة جديدة': 'New service',
  'الكود (LR90)': 'Code (LR90)',
  'لصق قايمة خدمات (من إكسل)': 'Paste a service list (from Excel)',
  'كل سطر: الكود، الاسم العربي، الاسم الإنجليزي (اختياري). انسخ الأعمدة من إكسل والصقها. لو معاك اسم واحد بس اكتبه في العربي. مثال': 'Each line: code, Arabic name, English name (optional). Copy the columns from Excel and paste them. If you only have one name, put it in the Arabic field. Example',
  'LR90, أنتي إم أو جي, Anti MOG': 'LR90, Anti MOG, Anti MOG',
  'بحث بالكود أو الاسم (عربي/English)': 'Search by code or name (Arabic/English)',
  'الخدمات': 'Services',
  'مفيش خدمات': 'No services',
  'تم استيراد الخدمات': 'Services imported',
  'فيه سطر ناقص (الكود والاسم العربي مطلوبين)': 'A line is incomplete (code and Arabic name are required)',
  'حذف الخدمة من كل القوائم؟': 'Delete the service from all lists?',
  // قوائم الأسعار
  'اختار القايمة': 'Select list',
  'قايمة جديدة': 'New list',
  'قايمة فاضية': 'Empty list',
  'نسخ أسعار': 'Copy prices of',
  '(أساسية)': '(default)',
  'الأقسام في': 'Categories in',
  'خصم ونسبة خدمة طبية': 'discount and medical service %',
  'خصم %': 'Discount %',
  'نسبة الخدمة %': 'Service fee %',
  'الخدمة الطبية (بتظهر سطر لوحدها)': 'Medical service (shown as a separate line)',
  'لصق أسعار من إكسل (بالكود)': 'Paste prices from Excel (by code)',
  'كل سطر: الكود، السعر. الكود لازم يكون موجود في دليل الخدمات. مثال': 'Each line: code, price. The code must exist in the Service Catalog. Example',
  'أسعار الخدمات': 'Service prices',
  'اكتب السعر قدام الخدمة عشان تتضاف للقايمة. الخدمات الجديدة بتتعمل من دليل الخدمات': 'Enter a price next to a service to add it to the list. New services are created in the Service Catalog.',
  'مش مسعّرة': 'Not priced',
  'المسعّرة بس': 'Priced only',
  'شيل من القايمة': 'Remove from list',
  'مفيش خدمات (ضيفها من دليل الخدمات)': 'No services (add them from the Service Catalog)',
  'أسعار الأدوية والمستلزمات (من المخازن)': 'Drug and supply prices (from stores)',
  'الدواء': 'Drug',
  'سعر البيع': 'Sale price',
  'المستلزم': 'Supply item',
  'فيه سطر ناقص أو سعره مش رقم': 'A line is incomplete or its price is not a number',
  'تم تسعير الخدمات': 'Services priced',
  // الشركات
  'شركة جديدة': 'New company',
  'قايمة الأسعار': 'Price list',
  'اختار شركة للتعديل': 'Select a company to edit',
  'الخصم ونسبة الخدمة الطبية لكل قسم': 'Discount and medical service % per category',
  'أسعار خاصة لخدمات معينة': 'Special prices for specific services',
  'السعر الخاص هو السعر النهائي، من غير خصم ولا نسبة خدمة': 'The special price is final: no discount and no service fee',
  'السعر الخاص': 'Special price',
  'جرّب السعر النهائي': 'Try the final price',
  'السعر النهائي': 'Final price',
  '(سعر خاص)': '(special price)',
  'تعذّر الحساب': 'Calculation failed',
  'نسبة البناء %': 'Build %',
  'نسبة البناء ونسبة خدمة طبية': 'build % and medical service %',
  'النسبة العامة بتتطبق على كل الأقسام. في جدول الأقسام تحت تقدر تكتب نسبة مختلفة لقسم معين مثل أشعة -50، والقسم الفاضي ياخد العامة. الخدمة اللي ليها سعر مكتوب بتاخده زي ما هو. موجب للزيادة وسالب للخصم': 'The general percentage applies to all categories. In the categories table below you can enter a different percentage for a specific category, for example Radiology -50; an empty category uses the general one. A service with its own price keeps it as is. Positive means markup, negative means discount.',
  'قايمة مبنية على قايمة': 'List based on another list',
  'الخدمة اللي ليها سعر في القايمة دي بتاخد سعرها، والباقي بيتحسب من القايمة المصدر بالنسبة دي. اكتب رقم موجب للزيادة وسالب للخصم، مثال 20 يعني زيادة 20 في المية': 'A service with its own price in this list keeps it; the rest are calculated from the source list using this percentage. Use a positive number for markup and a negative number for discount. Example: 20 means +20 percent',
  'قايمة مستقلة': 'Standalone list',
  'زيادة أو خصم %': 'Markup or discount %',
  'السعر الفعلي': 'Effective price',
  'سعر خاص بالقايمة': 'List-specific price',
  'محسوب': 'Calculated',
  'اكتب سعر قدام الخدمة عشان يبقى لها سعر خاص في القايمة دي. لو القايمة مبنية على قايمة تانية، الخدمات من غير سعر بتتحسب تلقائي. الخدمات الجديدة بتتعمل من دليل الخدمات': 'Enter a price next to a service to give it its own price in this list. If the list is based on another list, services without a price are calculated automatically. New services are created in the Service Catalog.',
};

export const getLang = () => lang;
export const dir = (): 'rtl' | 'ltr' => (lang === 'ar' ? 'rtl' : 'ltr');

export function t(s: string): string {
  if (lang === 'ar') return s;
  const k = s.trim();
  const v = en[k];
  if (v === undefined) {
    if (!warned.has(k)) { warned.add(k); console.warn('[i18n] missing translation:', k); }
    return s;
  }
  return s.replace(k, () => v);
}

let btn: HTMLButtonElement | null = null;

function apply() {
  document.documentElement.lang = lang;
  document.documentElement.dir = dir();
  if (btn) btn.textContent = lang === 'ar' ? 'English' : 'عربي';
}

export function setLang(l: Lang) {
  lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  apply();
  subs.forEach((f) => f());
}

export function useLang() {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => lang);
}

if (typeof document !== 'undefined') {
  btn = (document.getElementById('lang-toggle') as HTMLButtonElement | null) ?? document.createElement('button');
  btn.id = 'lang-toggle';
  btn.style.cssText = 'position:fixed;bottom:16px;left:16px;z-index:9999;padding:8px 14px;border-radius:999px;border:1px solid #cbd5e1;background:white;cursor:pointer;font-family:sans-serif';
  btn.onclick = () => setLang(lang === 'ar' ? 'en' : 'ar');
  if (!btn.parentElement) document.body.appendChild(btn);
  apply();
}


