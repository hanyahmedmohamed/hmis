import { Role } from '../users/role.enum';

export interface Filters {
  from?: string;
  to?: string;
  gender?: string;
  companyId?: string;
  patientId?: string;
}

export type FilterName = 'dates' | 'gender' | 'company' | 'patient';

export interface Report {
  title: string;
  roles: Role[];
  filters: FilterName[];
  sql: (w: Where) => string;
}

const { Admin, Doctor, Nurse, Receptionist } = Role;
const ALL = [Admin, Doctor, Nurse, Receptionist];
const CLINICAL = [Admin, Doctor, Nurse];
const DESK = [Admin, Receptionist];

// كل القيم بتروح للقاعدة كـ parameters، مفيش أي قيمة من المستخدم بتتلزق في الـ SQL
export class Where {
  readonly params: string[] = [];
  constructor(private f: Filters) {}

  private p(value: string) {
    this.params.push(value);
    return `$${this.params.length}`;
  }

  // من / إلى بتوقيت القاهرة
  dates(col: string) {
    let s = '';
    const day = `(${col}::timestamptz AT TIME ZONE 'Africa/Cairo')::date`;
    if (this.f.from) s += ` AND ${day} >= ${this.p(this.f.from)}::date`;
    if (this.f.to) s += ` AND ${day} <= ${this.p(this.f.to)}::date`;
    return s;
  }

  // فلاتر المريض (الجدول لازم يكون اسمه p)
  patient(companyCol = 'p."companyId"') {
    let s = '';
    if (this.f.gender) s += ` AND p."gender" = ${this.p(this.f.gender)}`;
    if (this.f.companyId) s += ` AND ${companyCol} = ${this.p(this.f.companyId)}::uuid`;
    return s;
  }

  patientId() {
    return `${this.p(this.f.patientId ?? '')}::uuid`;
  }
}

const local = (col: string) => `to_char(${col}::timestamptz AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD HH24:MI')`;
const PATIENT = `p."mrn" AS "رقم الملف", p."fullName" AS "المريض"`;
const AGE = `date_part('year', age(p."dob"))::int`;
const GENDER = `CASE p."gender" WHEN 'M' THEN 'ذكر' ELSE 'أنثى' END`;
const DOCTOR = (alias: string) =>
  `(SELECT u."fullName" FROM "doctors" d JOIN "users" u ON u.id = d."userId" WHERE d.id = ${alias})`;
const BED = `LEFT JOIN "beds" b ON b.id = a."bedId"
  LEFT JOIN "rooms" r ON r.id = b."roomId"
  LEFT JOIN "floors" f ON f.id = r."floorId"
  LEFT JOIN "wards" wd ON wd.id = b."wardId"`;
const PLACE = `concat_ws(' - ', COALESCE(f."name", wd."name"), r."name", b."number")`;

export const REPORTS: Record<string, Report> = {
  register: {
    title: 'سجل المرضى',
    roles: ALL,
    filters: ['dates', 'gender', 'company'],
    sql: (w) => `SELECT ${PATIENT}, ${GENDER} AS "النوع", ${AGE} AS "السن", p."nationalId" AS "رقم الهوية",
        p."phone" AS "الموبايل", p."address" AS "العنوان", p."details"->>'nationality' AS "الجنسية",
        p."details"->>'referralSource' AS "مصدر الإحالة", c."name" AS "جهة التعاقد",
        CASE WHEN p."isVip" THEN 'نعم' ELSE '' END AS "VIP", ${local('p."createdAt"')} AS "تاريخ التسجيل"
      FROM "patients" p LEFT JOIN "companies" c ON c.id = p."companyId"
      WHERE TRUE ${w.dates('p."createdAt"')} ${w.patient()}
      ORDER BY p."createdAt" DESC`,
  },

  demographics: {
    title: 'التوزيع الديموغرافي',
    roles: ALL,
    filters: ['dates', 'gender', 'company'],
    sql: (w) => `WITH base AS (
        SELECT ${GENDER} AS gender,
          CASE WHEN ${AGE} < 1 THEN 'أقل من سنة' WHEN ${AGE} < 15 THEN '1 - 14' WHEN ${AGE} < 25 THEN '15 - 24'
               WHEN ${AGE} < 45 THEN '25 - 44' WHEN ${AGE} < 65 THEN '45 - 64' ELSE '65 فأكثر' END AS age_group,
          p."details"->>'nationality' AS nationality, p."details"->>'referralSource' AS referral,
          p."details"->>'maritalStatus' AS marital, c."name" AS company
        FROM "patients" p LEFT JOIN "companies" c ON c.id = p."companyId"
        WHERE TRUE ${w.dates('p."createdAt"')} ${w.patient()}
      )
      SELECT x.label AS "البيان", COALESCE(NULLIF(x.val, ''), 'غير مسجل') AS "القيمة", COUNT(*)::int AS "العدد",
        ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (PARTITION BY x.label), 1)::float AS "النسبة %"
      FROM base CROSS JOIN LATERAL (VALUES
        ('النوع', gender), ('الفئة العمرية', age_group), ('الجنسية', nationality),
        ('مصدر الإحالة', referral), ('الحالة الاجتماعية', marital), ('جهة التعاقد', company)) AS x(label, val)
      GROUP BY 1, 2 ORDER BY 1, 3 DESC`,
  },

  visits: {
    title: 'زيارات العيادات والطوارئ',
    roles: CLINICAL,
    filters: ['dates', 'gender', 'company'],
    sql: (w) => `SELECT ${local('v."createdAt"')} AS "التاريخ", ${PATIENT},
        CASE v."type" WHEN 'emergency' THEN 'طوارئ' ELSE 'عيادة' END AS "النوع", cl."name" AS "العيادة",
        v."triage" AS "الفرز", v."complaint" AS "الشكوى", v."diagnosis" AS "التشخيص",
        CASE v."status" WHEN 'done' THEN 'تم الكشف' WHEN 'waiting' THEN 'في الانتظار' ELSE v."status" END AS "الحالة"
      FROM "visits" v JOIN "patients" p ON p.id = v."patientId" LEFT JOIN "clinics" cl ON cl.id = v."clinicId"
      WHERE TRUE ${w.dates('v."createdAt"')} ${w.patient('COALESCE(v."companyId", p."companyId")')}
      ORDER BY v."createdAt" DESC`,
  },

  frequent: {
    title: 'المرضى المترددين (أكثر من زيارة)',
    roles: ALL,
    filters: ['dates', 'gender', 'company'],
    sql: (w) => `SELECT ${PATIENT}, p."phone" AS "الموبايل", COUNT(*)::int AS "عدد الزيارات",
        COUNT(*) FILTER (WHERE v."type" = 'emergency')::int AS "منها طوارئ", ${local('MAX(v."createdAt")')} AS "آخر زيارة"
      FROM "visits" v JOIN "patients" p ON p.id = v."patientId"
      WHERE TRUE ${w.dates('v."createdAt"')} ${w.patient()}
      GROUP BY p.id HAVING COUNT(*) > 1 ORDER BY COUNT(*) DESC`,
  },

  appointments: {
    title: 'مواعيد المرضى',
    roles: ALL,
    filters: ['dates', 'gender', 'company'],
    sql: (w) => `SELECT ${local('a."startsAt"')} AS "الموعد", ${PATIENT}, p."phone" AS "الموبايل",
        ${DOCTOR('a."doctorId"')} AS "الطبيب",
        CASE a."status" WHEN 'booked' THEN 'محجوز' WHEN 'completed' THEN 'تم' ELSE 'ملغي' END AS "الحالة"
      FROM "appointments" a JOIN "patients" p ON p.id = a."patientId"
      WHERE TRUE ${w.dates('a."startsAt"')} ${w.patient()}
      ORDER BY a."startsAt" DESC`,
  },

  inpatients: {
    title: 'المرضى المقيمين حالياً',
    roles: ALL,
    filters: ['gender', 'company'],
    sql: (w) => `SELECT ${PATIENT}, ${AGE} AS "السن", ${PLACE} AS "المكان", a."reason" AS "سبب الدخول",
        c."name" AS "جهة التعاقد", ${local('a."admittedAt"')} AS "تاريخ الدخول",
        ((now() AT TIME ZONE 'Africa/Cairo')::date - (a."admittedAt" AT TIME ZONE 'Africa/Cairo')::date) AS "أيام الإقامة"
      FROM "admissions" a JOIN "patients" p ON p.id = a."patientId" ${BED}
        LEFT JOIN "companies" c ON c.id = COALESCE(a."companyId", p."companyId")
      WHERE a."dischargedAt" IS NULL ${w.patient('COALESCE(a."companyId", p."companyId")')}
      ORDER BY a."admittedAt"`,
  },

  admissions: {
    title: 'حركة الدخول والخروج (بتاريخ الدخول)',
    roles: ALL,
    filters: ['dates', 'gender', 'company'],
    sql: (w) => `SELECT ${PATIENT}, ${PLACE} AS "المكان", a."reason" AS "سبب الدخول",
        ${local('a."admittedAt"')} AS "الدخول", ${local('a."dischargedAt"')} AS "الخروج",
        ((COALESCE(a."dischargedAt", now()) AT TIME ZONE 'Africa/Cairo')::date - (a."admittedAt" AT TIME ZONE 'Africa/Cairo')::date) AS "أيام الإقامة"
      FROM "admissions" a JOIN "patients" p ON p.id = a."patientId" ${BED}
      WHERE TRUE ${w.dates('a."admittedAt"')} ${w.patient('COALESCE(a."companyId", p."companyId")')}
      ORDER BY a."admittedAt" DESC`,
  },

  surgeries: {
    title: 'عمليات المرضى',
    roles: CLINICAL,
    filters: ['dates', 'gender', 'company'],
    sql: (w) => `SELECT ${local('s."startsAt"')} AS "الميعاد", ${PATIENT}, s."procedure" AS "العملية",
        ${DOCTOR('s."surgeonId"')} AS "الجراح", t."name" AS "غرفة العمليات",
        CASE s."anesthesia" WHEN 'general' THEN 'كلي' WHEN 'spinal' THEN 'نصفي' WHEN 'local' THEN 'موضعي' ELSE 'بدون' END AS "التخدير",
        CASE s."status" WHEN 'scheduled' THEN 'مجدولة' WHEN 'in_progress' THEN 'جارية' WHEN 'completed' THEN 'تمت' ELSE 'ملغاة' END AS "الحالة"
      FROM "surgeries" s JOIN "patients" p ON p.id = s."patientId" LEFT JOIN "theatres" t ON t.id = s."theatreId"
      WHERE TRUE ${w.dates('s."startsAt"')} ${w.patient()}
      ORDER BY s."startsAt" DESC`,
  },

  abnormalLabs: {
    title: 'نتائج التحاليل غير الطبيعية',
    roles: CLINICAL,
    filters: ['dates', 'gender', 'company'],
    sql: (w) => `SELECT ${local('i."resultAt"')} AS "تاريخ النتيجة", ${PATIENT}, t."name" AS "التحليل",
        i."value"::float AS "النتيجة", t."unit" AS "الوحدة", concat_ws(' - ', i."refMin"::float, i."refMax"::float) AS "المعدل الطبيعي",
        ${DOCTOR('o."doctorId"')} AS "الطبيب"
      FROM "lab_order_items" i JOIN "lab_orders" o ON o.id = i."orderId" JOIN "lab_tests" t ON t.id = i."testId"
        JOIN "patients" p ON p.id = o."patientId"
      WHERE i."abnormal" AND o."status" <> 'cancelled' ${w.dates('i."resultAt"')} ${w.patient()}
      ORDER BY i."resultAt" DESC`,
  },

  pendingOrders: {
    title: 'طلبات المعمل والأشعة المعلقة',
    roles: CLINICAL,
    filters: ['dates', 'gender', 'company'],
    sql: (w) => `SELECT ${local('o."createdAt"')} AS "تاريخ الطلب", ${PATIENT}, o.kind AS "القسم", o.what AS "المطلوب",
        CASE WHEN o."released" THEN 'نعم' ELSE 'لا' END AS "ظاهر للقسم"
      FROM (
        SELECT l."patientId", l."createdAt", l."released", 'معمل' AS kind,
          (SELECT string_agg(t."name", '، ') FROM "lab_order_items" i JOIN "lab_tests" t ON t.id = i."testId" WHERE i."orderId" = l.id) AS what
        FROM "lab_orders" l WHERE l."status" = 'ordered'
        UNION ALL
        SELECT "patientId", "createdAt", "released", 'أشعة', concat_ws(' - ', "modality"::text, "bodyPart")
        FROM "radiology_orders" WHERE "status" = 'ordered'
      ) o JOIN "patients" p ON p.id = o."patientId"
      WHERE TRUE ${w.dates('o."createdAt"')} ${w.patient()}
      ORDER BY o."createdAt"`,
  },

  prescriptions: {
    title: 'أدوية المرضى (الروشتات)',
    roles: CLINICAL,
    filters: ['dates', 'gender', 'company'],
    sql: (w) => `SELECT ${local('r."createdAt"')} AS "التاريخ", ${PATIENT}, d."name" AS "الدواء", i."quantity" AS "الكمية",
        i."instructions" AS "التعليمات", ${DOCTOR('r."doctorId"')} AS "الطبيب",
        CASE r."status" WHEN 'pending' THEN 'معلقة' WHEN 'dispensed' THEN 'تم الصرف' ELSE 'ملغاة' END AS "الحالة"
      FROM "prescription_items" i JOIN "prescriptions" r ON r.id = i."prescriptionId" JOIN "drugs" d ON d.id = i."drugId"
        JOIN "patients" p ON p.id = r."patientId"
      WHERE TRUE ${w.dates('r."createdAt"')} ${w.patient()}
      ORDER BY r."createdAt" DESC`,
  },

  chronic: {
    title: 'الحساسية والأمراض المزمنة',
    roles: CLINICAL,
    filters: ['gender', 'company'],
    sql: (w) => `SELECT ${PATIENT}, ${AGE} AS "السن", p."bloodType" AS "فصيلة الدم", pr."allergies" AS "الحساسية",
        pr."chronic" AS "الأمراض المزمنة", pr."medications" AS "الأدوية المستمرة"
      FROM "patient_profiles" pr JOIN "patients" p ON p.id = pr."patientId"
      WHERE concat(pr."allergies", pr."chronic", pr."medications") <> '' ${w.patient()}
      ORDER BY p."fullName"`,
  },

  debts: {
    title: 'مديونيات المرضى (من الفواتير)',
    roles: DESK,
    filters: ['dates', 'gender', 'company'],
    sql: (w) => `SELECT ${PATIENT}, p."phone" AS "الموبايل", COUNT(*)::int AS "فواتير مفتوحة",
        SUM(i."total" - i."insurerShare" - i."paid")::float AS "المستحق على المريض",
        ${local('MIN(i."createdAt")')} AS "أقدم فاتورة",
        ((now() AT TIME ZONE 'Africa/Cairo')::date - (MIN(i."createdAt")::timestamptz AT TIME ZONE 'Africa/Cairo')::date) AS "عمر الدين (يوم)"
      FROM "invoices" i JOIN "patients" p ON p.id = i."patientId"
      WHERE i."status" <> 'void' AND i."total" - i."insurerShare" - i."paid" > 0 ${w.dates('i."createdAt"')} ${w.patient()}
      GROUP BY p.id ORDER BY 5 DESC`,
  },

  medicalFile: {
    title: 'الملف الطبي الكامل لمريض',
    roles: CLINICAL,
    filters: ['patient', 'dates'],
    sql: (w) => {
      const id = w.patientId();
      return `SELECT ${local('x.at')} AS "التاريخ", x.kind AS "النوع", x.details AS "التفاصيل"
      FROM (
        SELECT "createdAt"::timestamptz AS at, CASE "type" WHEN 'emergency' THEN 'طوارئ' ELSE 'زيارة عيادة' END AS kind,
          concat_ws(' | ', 'الشكوى: ' || "complaint", 'التشخيص: ' || "diagnosis", 'العلاج: ' || "treatment") AS details
        FROM "visits" WHERE "patientId" = ${id}
        UNION ALL SELECT "startsAt", 'موعد', "status"::text FROM "appointments" WHERE "patientId" = ${id}
        UNION ALL SELECT "admittedAt", 'دخول', concat_ws(' | ', "reason", 'الخروج: ' || ${local('"dischargedAt"')})
          FROM "admissions" WHERE "patientId" = ${id}
        UNION ALL SELECT "startsAt", 'عملية', concat_ws(' | ', "procedure", "status"::text) FROM "surgeries" WHERE "patientId" = ${id}
        UNION ALL SELECT o."createdAt"::timestamptz, 'تحليل', concat_ws(' ', t."name", COALESCE(i."value"::float::text, '(بدون نتيجة)'), t."unit",
            CASE WHEN i."abnormal" THEN '(غير طبيعي)' END, CASE WHEN o."status" = 'cancelled' THEN '(ملغي)' END)
          FROM "lab_orders" o JOIN "lab_order_items" i ON i."orderId" = o.id JOIN "lab_tests" t ON t.id = i."testId" WHERE o."patientId" = ${id}
        UNION ALL SELECT "createdAt"::timestamptz, 'أشعة', concat_ws(' | ', "modality"::text || ' ' || "bodyPart", "impression",
            CASE WHEN "status" = 'cancelled' THEN 'ملغي' END) FROM "radiology_orders" WHERE "patientId" = ${id}
        UNION ALL SELECT r."createdAt"::timestamptz, 'روشتة', concat_ws(' | ', d."name" || ' × ' || i."quantity", i."instructions",
            CASE WHEN r."status" = 'cancelled' THEN 'ملغاة' END)
          FROM "prescriptions" r JOIN "prescription_items" i ON i."prescriptionId" = r.id JOIN "drugs" d ON d.id = i."drugId" WHERE r."patientId" = ${id}
      ) x WHERE TRUE ${w.dates('x.at')} ORDER BY x.at DESC`;
    },
  },
};
