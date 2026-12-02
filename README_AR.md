<div dir="rtl">

# XCli — X Posts Extraction Platform

[![CI](https://github.com/Alqudimi/xcli-web/actions/workflows/ci.yml/badge.svg)](https://github.com/Alqudimi/xcli-web/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://github.com/Alqudimi/xcli-web/blob/main/LICENSE)
[![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-blue.svg)](https://www.python.org/downloads/)
[![GitHub stars](https://img.shields.io/github/stars/Alqudimi/xcli-web?style=social)](https://github.com/Alqudimi/xcli-web/stargazers)
[![GitHub issues](https://img.shields.io/github/issues/Alqudimi/xcli-web)](https://github.com/Alqudimi/xcli-web/issues)

**منصة احترافية لاستخراج منشورات X مع منظومة حماية ضد الحظر**

Professional X (Twitter) post extraction platform with anti-ban protection

> بناء وصيانة [Abdulaziz Mohammed Alqudimi](https://github.com/Alqudimi) — Alqudimi Technology · abodx1234freey@gmail.com

---

## جدول المحتويات

- [نظرة عامة](#نظرة-عامة)
- [الميزات الرئيسية](#الميزات-الرئيسية)
- [كيف يعمل](#كيف-يعمل)
- [البدء السريع](#البدء-السريع)
  - [المتطلبات](#المتطلبات)
  - [التثبيت](#التثبيت)
  - [الاستخدام](#الاستخدام)
- [بنية المشروع](#بنية-المشروع)
- [التوثيق](#التوثيق)
- [المساهمة](#المساهمة)
- [الأمان](#الأمان)
- [الترخيص](#الترخيص)
- [الدعم](#الدعم)

## نظرة عامة

XCli — أقوى نظام لاستخراج منشورات X: منصة احترافية متكاملة مع منظومة حماية متكاملة ضد الحظر وواجهة تحكم عربية. استخدمه فقط ضمن شروط المنصة وبترخيص مناسب.

**XCli — X Posts Extraction Platform** أحد مشاريع مجموعة [Alqudimi](https://github.com/Alqudimi?tab=repositories) — ذكاء اصطناعي، معالجة لغة عربية، أدوات مطورين، وهندسة قائمة على الأدلة. هذا المستودع يخدم مجال **data** وهو من نوع **webapp**.

**التقنيات المستخدمة:** TypeScript · React · Node.js

## الميزات الرئيسية

- سير عمل استخراج احترافي لمنشورات X
- منظومة حماية متكاملة ضد الحظر (ضبط إيقاع واستراتيجيات تدوير)
- واجهة تحكم عربية لإدارة مهام الاستخراج
- تنفيذ متكامل بـTypeScript
- التزام بشروط الاستخدام المسؤول

## كيف يعمل

Jobs are queued with pacing policies and anti-ban heuristics; results land in normalized storage. The platform is documented with explicit responsible-use boundaries.

## البدء السريع

### المتطلبات

- بايثون 3.10 أو أحدث
- أداة pip (تأتي مع بايثون)

### التثبيت

```bash
npm install
npm run dev
```

### الاستخدام

```bash
npm run dev
```

## بنية المشروع

| المسار | الغرض |
|---|---|
| `client/` | Arabic control panel |
| `server/` | Extraction engine |

## التوثيق

| المستند | اللغة | الغرض |
|---|---|---|
| [README_AR.md](README_AR.md) | العربية | هذا الملف — الدليل العربي الشامل |
| [README.md](README.md) | English | Project overview in English |
| [docs/GUIDE_AR.md](docs/GUIDE_AR.md) | العربية | الدليل الكامل خطوة بخطوة |
| [docs/GUIDE.md](docs/GUIDE.md) | English | Complete step-by-step guide |
| [docs/FAQ.md](docs/FAQ.md) | عربي + English | الأسئلة الشائعة |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | عربي + English | حل المشاكل الشائعة |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | English | تصميم النظام |
| [docs/SETUP.md](docs/SETUP.md) | English | التهيئة التفصيلية |
| [CONTRIBUTING.md](CONTRIBUTING.md) | English | دليل المساهمة |
| [SECURITY.md](SECURITY.md) | English | سياسة الأمان |

## المساهمة

المساهمات مرحب بها! اقرأ [CONTRIBUTING.md](CONTRIBUTING.md) لمعرفة سير العمل والمعايير. نُقدّر بشكل خاص مساهمات التوثيق بالعربية والإنجليزية معاً.

1. اعمل Fork للمستودع
2. أنشئ فرعاً (`git checkout -b feature/amazing`)
3. ارفع تغييراتك (`git commit -m "إضافة: ميزة رائعة"`)
4. ادفع الفرع (`git push origin feature/amazing`)
5. افتح Pull Request

## الأمان

وجدت مشكلة أمنية؟ اقرأ [SECURITY.md](SECURITY.md) — أبلغ عنها بشكل خاص فقط، وليس عبر المشاكل العامة.

## الترخيص

مرخص بموجب **رخصة MIT** — راجع [LICENSE](LICENSE) للنص الكامل.

```
MIT License — Copyright (c) 2026 Abdulaziz Mohammed Alqudimi
```

## الدعم

- 📖 راجع [التوثيق](#التوثيق) و[الأسئلة الشائعة](docs/FAQ.md) أولاً
- 🐛 [افتح مشكلة](../../issues/new/choose) للأخطاء أو طلبات الميزات
- 📧 راسل المشرف: abodx1234freey@gmail.com
- ⭐ امنح المستودع نجمة إذا ساعدك

---

**[⬆ العودة للأعلى](#readme)**

صُنع بـ ❤️ بواسطة [Abdulaziz Mohammed Alqudimi](https://github.com/Alqudimi) · [Alqudimi Technology](https://github.com/Alqudimi)

</div>
