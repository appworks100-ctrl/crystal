<div dir="rtl">

**كريستال 3.1.0**: زر «تحميل» بجانب كل فيديو أو صوت، على ويندوز وكروم بوك. **استخدمه فيما ينفعك و المحتوى الحلال فقط.**

| الجهاز | الملف | الشرح |
|---|---|---|
| ويندوز 10 و11 (64 بت) | `CrystalSetup.exe` | [دليل ويندوز](https://github.com/appworks100-ctrl/crystal-video-downloader-chrome-extension/blob/main/docs/windows-ar.md) |
| كروم بوك Intel/AMD | `crystal_3.1.0_amd64.deb` | [دليل كروم بوك](https://github.com/appworks100-ctrl/crystal-video-downloader-chrome-extension/blob/main/docs/chromebook-ar.md) |
| كروم بوك ARM | `crystal_3.1.0_arm64.deb` | [دليل كروم بوك](https://github.com/appworks100-ctrl/crystal-video-downloader-chrome-extension/blob/main/docs/chromebook-ar.md) |

الملفات الأخرى في الأسفل هي مصادر المكونات المرفقة، ولا تحتاجها للتثبيت.

**ما جُرّب آلياً:** التثبيت والإزالة وقراءة الجودات وتحميل فيديو وصوت من خادم محلي على ويندوز Server (خوادم GitHub)، وتثبيت الحزمتين على Ubuntu (Intel وARM) مع تشغيل الإضافة كاملة في Chromium.

**ما لم يُجرَّب:** جهاز كروم بوك حقيقي، وويندوز 10 أو 11 مكتبي، وتحميل الإضافة يدوياً في Chrome أو Edge، والمواقع الحقيقية مثل يوتيوب. ملف ويندوز غير موقّع، فقد تظهر رسالة SmartScreen.

</div>

## Verification and licenses

Built by GitHub Actions from the tagged commit ([workflow](https://github.com/appworks100-ctrl/crystal-video-downloader-chrome-extension/blob/v3.1.0/.github/workflows/release.yml)). Check downloads against `SHA256SUMS.txt`.

Bundled unmodified: yt-dlp 2026.12.12, Deno v2.9.10, FFmpeg N-131239-g76128e4db0 (GPL build by yt-dlp/FFmpeg-Builds). License texts are inside every package. Attached sources:

- `ffmpeg-…-source.tar.gz` and `ffmpeg-libraries-and-build-scripts.tar.part*` (join with `cat`): FFmpeg, its build scripts and the libraries linked into it.
- `yt-dlp-…-source.tar.gz`, `mutagen-…`, `certifi-…`: yt-dlp and its GPL and MPL parts.

The official yt-dlp executables also contain Python and further libraries (on Linux including GNU Readline, libidn2 and libunistring). Their sources are not attached here; they are listed with their origins in `yt-dlp-THIRD_PARTY_LICENSES.txt`.
