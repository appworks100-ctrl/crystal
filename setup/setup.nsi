Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "LogicLib.nsh"
!include "WinVer.nsh"
!ifndef VERSION
  !define VERSION "3.1.0"
!endif
!define APP "Crystal"
!define HOST "com.local.ytdlp_sender"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\CrystalDownloader"

Name "كريستال"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Crystal"
RequestExecutionLevel user
ManifestDPIAware true
!ifdef FAST
  SetCompressor zlib
!else
  SetCompressor /SOLID lzma
!endif
!ifndef FAST
  SetCompressorDictSize 64
!endif
BrandingText "كريستال ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1025 "ProductName" "Crystal"
VIAddVersionKey /LANG=1025 "FileDescription" "Crystal Setup"
VIAddVersionKey /LANG=1025 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1025 "LegalCopyright" ""

!define MUI_ICON "..\crystal.ico"
!define MUI_UNICON "..\crystal.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "side.bmp"
!define MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH AspectFitHeight
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "side.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "head.bmp"
!define MUI_HEADERIMAGE_BITMAP_RTL "head.bmp"
!define MUI_HEADERIMAGE_BITMAP_STRETCH AspectFitHeight
!define MUI_ABORTWARNING

Var Browser

!define MUI_WELCOMEPAGE_TITLE "مرحباً بك في كريستال"
!define MUI_WELCOMEPAGE_TEXT "زر تحميل بجانب كل فيديو وصوت في صفحات الويب، مع اختيار الجودة ولوحة تحكم كاملة.$\r$\n$\r$\nيتضمن هذا المعالج كل ما تحتاجه الأداة، ولا يتطلب صلاحيات مدير أو برامج أخرى.$\r$\n$\r$\nتنويه للمستخدمين: استخدمه فيما ينفعك و المحتوى الحلال فقط.$\r$\n$\r$\nاضغط «تثبيت» للبدء."
!define MUI_PAGE_CUSTOMFUNCTION_SHOW WelcomeShow
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishShow
!define MUI_FINISHPAGE_TITLE "$(FinTitle)"
!define MUI_FINISHPAGE_TEXT "$(FinText)"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "افتح صفحة التفعيل الآن"
!define MUI_FINISHPAGE_RUN_FUNCTION OpenActivation
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Arabic"

LangString FinTitle ${LANG_ARABIC} "تم تثبيت كريستال"
LangString FinText ${LANG_ARABIC} "بقي تفعيل الإضافة داخل المتصفح، ويشترط المتصفح أن تفعّلها بيدك مرة واحدة. ستفتح لك صفحة فيها الخطوات مع أزرار نسخ جاهزة.$\r$\n$\r$\nإن كانت مفعّلة من قبل، فأعد تشغيل المتصفح فقط."

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP|MB_RTLREADING|MB_RIGHT "يحتاج كريستال إلى ويندوز 10 أو أحدث بنظام 64 بت."
    Abort
  ${EndIf}
FunctionEnd

Function WelcomeShow
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:تثبيت"
FunctionEnd

; Upgrading an extension that is already active needs no activation page
Function FinishShow
  ${If} ${FileExists} "$LOCALAPPDATA\CrystalDownloader\activated.txt"
    SendMessage $mui.FinishPage.Run ${BM_SETCHECK} ${BST_UNCHECKED} 0
  ${EndIf}
FunctionEnd

; Chrome first, then Edge, then Brave
!macro TryBrowser EXE
  ${If} $Browser == ""
    ReadRegStr $Browser HKCU "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}" ""
    ${If} $Browser == ""
      ReadRegStr $Browser HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}" ""
    ${EndIf}
    ${If} $Browser != ""
    ${AndIfNot} ${FileExists} "$Browser"
      StrCpy $Browser ""
    ${EndIf}
  ${EndIf}
!macroend

Function OpenActivation
  StrCpy $Browser ""
  !insertmacro TryBrowser "chrome.exe"
  !insertmacro TryBrowser "msedge.exe"
  !insertmacro TryBrowser "brave.exe"
  ${If} $Browser != ""
    Exec '"$Browser" "$INSTDIR\activate.html"'
  ${Else}
    ExecShell "open" "$INSTDIR\activate.html"
  ${EndIf}
FunctionEnd

; A running download keeps the engine locked
!macro StopEngine UN
Function ${UN}StopEngine
  ${If} ${FileExists} "$INSTDIR\crystal-host.exe"
    ClearErrors
    FileOpen $0 "$INSTDIR\crystal-host.exe" a
    ${If} ${Errors}
      MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION|MB_RTLREADING|MB_RIGHT "كريستال يعمل الآن. المتابعة توقف أي تحميل جارٍ." /SD IDOK IDOK +2
        Abort
      nsExec::Exec 'taskkill /F /T /IM crystal-host.exe'
      Pop $0
      Sleep 800
    ${Else}
      FileClose $0
    ${EndIf}
  ${EndIf}
FunctionEnd
!macroend
!insertmacro StopEngine ""
!insertmacro StopEngine "un."

!macro RegHost KEY
  WriteRegStr HKCU "Software\${KEY}\NativeMessagingHosts\${HOST}" "" "$INSTDIR\${HOST}.json"
!macroend
!macro UnregHost KEY
  ReadRegStr $0 HKCU "Software\${KEY}\NativeMessagingHosts\${HOST}" ""
  ${If} $0 == "$INSTDIR\${HOST}.json"
    DeleteRegKey HKCU "Software\${KEY}\NativeMessagingHosts\${HOST}"
  ${EndIf}
!macroend

Section "Crystal"
  SetDetailsPrint both
  Call StopEngine
  SetOverwrite on
  SetOutPath "$INSTDIR"
  DetailPrint "نسخ محرك التحميل"
  SetDetailsPrint none
  RMDir /r "$INSTDIR\extension"
  File /r "${STAGE}\*.*"
  SetDetailsPrint both
  DetailPrint "ربط المحرك بالمتصفحات"
  SetDetailsPrint none
  !insertmacro RegHost "Google\Chrome"
  !insertmacro RegHost "Microsoft\Edge"
  !insertmacro RegHost "BraveSoftware\Brave-Browser"
  !insertmacro RegHost "Chromium"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortcut "$SMPROGRAMS\تفعيل كريستال.lnk" "$INSTDIR\activate.html" "" "$INSTDIR\crystal.ico"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "كريستال - تحميل الفيديو والصوت"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\crystal.ico"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  SectionGetSize 0 $0
  WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" $0
  SetDetailsPrint both
  DetailPrint "اكتمل التثبيت"
SectionEnd

Section "Uninstall"
  Call un.StopEngine
  !insertmacro UnregHost "Google\Chrome"
  !insertmacro UnregHost "Microsoft\Edge"
  !insertmacro UnregHost "BraveSoftware\Brave-Browser"
  !insertmacro UnregHost "Chromium"
  Delete "$SMPROGRAMS\تفعيل كريستال.lnk"
  RMDir /r "$INSTDIR\extension"
  RMDir /r "$INSTDIR\bin"
  RMDir /r "$INSTDIR\licenses"
  Delete "$INSTDIR\crystal-host.exe"
  Delete "$INSTDIR\${HOST}.json"
  Delete "$INSTDIR\activate.html"
  Delete "$INSTDIR\crystal.ico"
  Delete "$INSTDIR\LICENSES.txt"
  Delete "$INSTDIR\FFMPEG-LICENSE.txt"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  RMDir /r "$LOCALAPPDATA\CrystalDownloader"
  DeleteRegKey HKCU "${UNKEY}"
SectionEnd
