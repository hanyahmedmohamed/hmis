// كتابة الاسم العربي بحروف إنجليزية: قايمة للأسماء الشائعة، وغيرها حرف بحرف (والمستخدم يقدر يعدّل)
const names: Record<string, string> = Object.fromEntries(
  ('محمد:Mohamed أحمد:Ahmed محمود:Mahmoud مصطفى:Mostafa علي:Ali حسن:Hassan حسين:Hussein إبراهيم:Ibrahim إسماعيل:Ismail يوسف:Youssef عمر:Omar عمرو:Amr خالد:Khaled طارق:Tarek سعيد:Said سيد:Sayed السيد:ElSayed عبدالله:Abdallah عبدالرحمن:Abdelrahman عبدالعزيز:Abdelaziz عبدالحميد:Abdelhamid عبد:Abd الله:Allah الرحمن:ElRahman ' +
    'كريم:Karim شريف:Sherif هشام:Hisham وليد:Walid ياسر:Yasser أشرف:Ashraf أيمن:Ayman عادل:Adel سامي:Sami رمضان:Ramadan شعبان:Shaaban جمال:Gamal صلاح:Salah فتحي:Fathy ماجد:Maged مينا:Mina جرجس:Girgis بطرس:Botros ' +
    'فاطمة:Fatma عائشة:Aisha مريم:Mariam سارة:Sara منى:Mona هبة:Heba نورا:Noura ندى:Nada آية:Aya إيمان:Eman أمل:Amal سلمى:Salma ياسمين:Yasmin دعاء:Doaa شيماء:Shaimaa أسماء:Asmaa زينب:Zeinab خديجة:Khadija')
    .split(' ').map((pair) => pair.split(':')).map(([ar, en]) => [normalize(ar), en]),
);

function normalize(s: string) {
  return s.trim().replace(/[\u064B-\u0652]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة$/, 'ه');
}

const letters: Record<string, string> = { ا: 'a', ب: 'b', ت: 't', ث: 'th', ج: 'g', ح: 'h', خ: 'kh', د: 'd', ذ: 'z', ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's', ض: 'd', ط: 't', ظ: 'z', ع: 'a', غ: 'gh', ف: 'f', ق: 'k', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h', و: 'w', ي: 'y', ئ: 'e', ؤ: 'o', ء: '' };

export function translit(arabic: string): string {
  const n = normalize(arabic);
  if (!n) return '';
  if (names[n]) return names[n];
  if (n.startsWith('عبد ')) return `Abd ${translit(n.slice(4))}`;
  if (n.startsWith('ال') && n.length > 3) return `El${translit(n.slice(2))}`;
  const out = [...n].map((c, i) => (i && c === 'و' ? 'ou' : i && c === 'ي' ? 'i' : c === ' ' ? ' ' : (letters[c] ?? ''))).join('');
  return out.charAt(0).toUpperCase() + out.slice(1);
}
