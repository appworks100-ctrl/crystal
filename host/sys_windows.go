package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"syscall"
	"unsafe"
)

const exeSuffix = ".exe"
const needsDelivery = false

const (
	createNoWindow  = 0x08000000
	detachedProcess = 0x00000008
	newProcessGroup = 0x00000200
	breakawayJob    = 0x01000000
)

var (
	shell32  = syscall.NewLazyDLL("shell32.dll")
	ole32    = syscall.NewLazyDLL("ole32.dll")
	user32   = syscall.NewLazyDLL("user32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")

	procBrowse   = shell32.NewProc("SHBrowseForFolderW")
	procPathOf   = shell32.NewProc("SHGetPathFromIDListW")
	procKnown    = shell32.NewProc("SHGetKnownFolderPath")
	procExecute  = shell32.NewProc("ShellExecuteW")
	procFree     = ole32.NewProc("CoTaskMemFree")
	procOleInit  = ole32.NewProc("OleInitialize")
	procSend     = user32.NewProc("SendMessageW")
	procSetPos   = user32.NewProc("SetWindowPos")
	procSetFront = user32.NewProc("SetForegroundWindow")
	procExitCode = kernel32.NewProc("GetExitCodeProcess")
)

func hide(c *exec.Cmd) {
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
}

func startDetached(args ...string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	// Leave the browser's job object if there is one; not every job allows it.
	for _, extra := range []uint32{breakawayJob, 0} {
		c := exec.Command(exe, args...)
		c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: detachedProcess | newProcessGroup | extra}
		if err = c.Start(); err == nil {
			return c.Process.Release()
		}
	}
	return err
}

func killTree(pid int) {
	c := exec.Command("taskkill.exe", "/PID", strconv.Itoa(pid), "/T", "/F")
	hide(c)
	c.Run()
}

func pidAlive(pid int) bool {
	h, err := syscall.OpenProcess(0x1000, false, uint32(pid)) // PROCESS_QUERY_LIMITED_INFORMATION
	if err != nil {
		return false
	}
	defer syscall.CloseHandle(h)
	var code uint32
	procExitCode.Call(uintptr(h), uintptr(unsafe.Pointer(&code)))
	return code == 259 // STILL_ACTIVE
}

func dataDir() string { return filepath.Join(os.Getenv("LOCALAPPDATA"), "CrystalDownloader") }

type guid struct {
	a    uint32
	b, c uint16
	d    [8]byte
}

func wideAt(p *uint16) string {
	if p == nil {
		return ""
	}
	return syscall.UTF16ToString(unsafe.Slice(p, 32768)[:wideLen(p)])
}

func wideLen(p *uint16) int {
	n := 0
	for *(*uint16)(unsafe.Add(unsafe.Pointer(p), n*2)) != 0 {
		n++
	}
	return n
}

func defaultFolder() string {
	id := guid{0x374DE290, 0x123F, 0x4565, [8]byte{0x91, 0x64, 0x39, 0xC4, 0x92, 0x5E, 0x46, 0x7B}} // Downloads
	var p *uint16
	r, _, _ := procKnown.Call(uintptr(unsafe.Pointer(&id)), 0, 0, uintptr(unsafe.Pointer(&p)))
	dir := ""
	if r == 0 {
		dir = wideAt(p)
	}
	procFree.Call(uintptr(unsafe.Pointer(p)))
	if dir == "" {
		dir = filepath.Join(os.Getenv("USERPROFILE"), "Downloads")
	}
	return filepath.Join(dir, "Crystal")
}

func openPath(p string) {
	verb, _ := syscall.UTF16PtrFromString("open")
	w, err := syscall.UTF16PtrFromString(p)
	if err == nil {
		procExecute.Call(0, uintptr(unsafe.Pointer(verb)), uintptr(unsafe.Pointer(w)), 0, 0, 1)
	}
}

func revealFile(p string) {
	c := exec.Command("explorer.exe")
	c.SysProcAttr = &syscall.SysProcAttr{CmdLine: `explorer.exe /select,"` + p + `"`}
	c.Start()
}

type browseInfo struct {
	owner, root uintptr
	display     *uint16
	title       *uint16
	flags       uint32
	callback    uintptr
	param       uintptr
	image       int32
}

var browseInitial *uint16

var browseCallback = syscall.NewCallback(func(hwnd, msg, lp, data uintptr) uintptr {
	if uint32(msg) == 1 { // BFFM_INITIALIZED
		procSend.Call(hwnd, 0x400+103, 1, uintptr(unsafe.Pointer(browseInitial))) // BFFM_SETSELECTIONW
		procSetPos.Call(hwnd, ^uintptr(0), 0, 0, 0, 0, 0x0001|0x0002)             // topmost, above the browser
		procSetFront.Call(hwnd)
	}
	return 0
})

func pickFolder(initial string) string {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	procOleInit.Call(0)
	for { // start from the nearest folder that exists
		if _, err := os.Stat(initial); err == nil || filepath.Dir(initial) == initial {
			break
		}
		initial = filepath.Dir(initial)
	}
	browseInitial, _ = syscall.UTF16PtrFromString(initial)
	title, _ := syscall.UTF16PtrFromString("اختر مجلد حفظ التحميلات")
	buf := make([]uint16, 32768)
	bi := browseInfo{display: &buf[0], title: title, flags: 0x1 | 0x40, callback: browseCallback}
	pidl, _, _ := procBrowse.Call(uintptr(unsafe.Pointer(&bi)))
	if pidl == 0 {
		return ""
	}
	defer procFree.Call(pidl)
	ok, _, _ := procPathOf.Call(pidl, uintptr(unsafe.Pointer(&buf[0])))
	if ok == 0 {
		return ""
	}
	return syscall.UTF16ToString(buf)
}

// On Windows yt-dlp writes straight into the folder the user chose.
func jobFolder(folder, _ string) string { return folder }
func dropFiles(string)                  {}
func userBin() string                   { return "" }
func runPlatform(string) bool           { return false }
