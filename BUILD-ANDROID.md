# بناء تطبيق مكتب البراء للمقاولات (Android APK)

هذه الحزمة مبنية على Capacitor 6.

## البناء التلقائي من GitHub (الطريقة الأسهل)

1. أنشئ مستودعاً جديداً على GitHub.
2. ارفع **كل محتويات المجلد** إلى المستودع، مع التأكد من رفع المجلد المخفي `.github`.
3. افتح تبويب **Actions**.
4. اختر **Build Android APK** ثم **Run workflow**.
5. بعد نجاح المهمة، افتح نتيجة التشغيل وانزل إلى **Artifacts**.
6. نزّل `albaraa-apk-debug`، وفك ضغطه، ثم ثبّت `app-debug.apk` على هاتف Android.

## بيئة البناء المعتمدة

- Node.js 20
- Java / JDK 17
- Android SDK الذي توفره بيئة GitHub Actions على Ubuntu
- Capacitor 6 (يُثبت من `package.json`)

## البناء من كمبيوتر شخصي

تحتاج إلى Node.js 20 وAndroid Studio مع Android SDK وJDK 17. من مجلد المشروع نفّذ:

```bash
npm install
node scripts/prepare.mjs
npx cap add android
npx capacitor-assets generate --android
npx cap sync android
cd android
./gradlew assembleDebug
```

سيظهر ملف APK هنا:

`android/app/build/outputs/apk/debug/app-debug.apk`

## ملاحظات مهمة

- هذه الحزمة تنشئ APK تجريبياً (Debug)، وليست نسخة متجر موقّعة (Release).
- التخزين في هذا الإصدار محلي على الجهاز؛ المزامنة السحابية وتسجيل الدخول عبر خادم لم يُنفذا بعد.
- خذ نسخة احتياطية من بيانات التطبيق قبل استبدال أي نسخة مستخدمة.
