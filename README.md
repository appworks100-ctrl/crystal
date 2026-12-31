<div dir="rtl">

# كريستال: تحميل الفيديو والصوت من Chrome

> ## تنويه للمستخدمين
> **استخدمه فيما ينفعك و المحتوى الحلال فقط.**

زر «تحميل» بجانب كل فيديو أو صوت في صفحات الويب، مع اختيار الجودة ولوحة تحكم كاملة. يعمل التحميل على جهازك بواسطة yt-dlp وFFmpeg وDeno، وكلها داخل المثبّت.

![لوحة التحكم](docs/dashboard.png)

## التنزيل

تُنشر ملفات التثبيت في صفحة [الإصدارات](https://github.com/appworks100-ctrl/crystal/releases). إن لم تجدها هناك بعد، فابنها من الكود كما في الأسفل.

| الجهاز | الملف | الشرح |
|---|---|---|
| ويندوز 10 و11 | `CrystalSetup.exe` | [دليل ويندوز](docs/windows-ar.md) |
| كروم بوك Intel/AMD | `crystal_3.1.0_amd64.deb` | [دليل كروم بوك](docs/chromebook-ar.md) |
| كروم بوك ARM | `crystal_3.1.0_arm64.deb` | [دليل كروم بوك](docs/chromebook-ar.md) |

## ملاحظات

- احترم حقوق أصحاب المحتوى وشروط المواقع. المحتوى المحمي (DRM) غير مدعوم.
- المكونات المرفقة لكل منها رخصته: [LICENSES.txt](setup/LICENSES.txt).

</div>

## How it works

Crystal is a Chrome extension (`ext/`) and a local engine written in Go (`host/`) that runs yt-dlp.

- **Windows:** the extension starts the engine through native messaging. `build.sh` builds the NSIS installer.
- **Chromebook:** ChromeOS cannot start native messaging hosts inside its Linux container, so the engine runs there as a small HTTP server on port 47653. Requests need a secret that exists only in the copy of the extension that the engine hands out. Finished files move to the Chromebook's Downloads folder through `chrome.downloads`.

Build the Chromebook packages:

```sh
./fetch-linux.sh amd64 && ./build-linux.sh amd64
./fetch-linux.sh arm64 && ./build-linux.sh arm64
```
