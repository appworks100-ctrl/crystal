// Linux build, made for the Linux environment of Chromebooks.
package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
)

const exeSuffix = ""
const needsDelivery = true // finished files still have to reach the Chromebook's Downloads folder

func hide(c *exec.Cmd) { c.SysProcAttr = &syscall.SysProcAttr{Setpgid: true} }

func startDetached(args ...string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	c := exec.Command(exe, args...)
	c.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err = c.Start(); err == nil {
		go c.Wait()
	}
	return err
}

func killTree(pid int)      { syscall.Kill(-pid, syscall.SIGKILL) }
func pidAlive(pid int) bool { return syscall.Kill(pid, 0) == nil }

func dataDir() string {
	if d := os.Getenv("XDG_DATA_HOME"); d != "" {
		return filepath.Join(d, "crystal")
	}
	h, _ := os.UserHomeDir()
	return filepath.Join(h, ".local", "share", "crystal")
}

// Finished files wait here until the extension moves them to the Chromebook's Downloads folder.
func filesDir(id string) string            { return filepath.Join(dataDir(), "files", id) }
func defaultFolder() string                { return filepath.Join(dataDir(), "files") }
func jobFolder(_ string, id string) string { return filesDir(id) }
func dropFiles(id string) {
	if jobIDRe.MatchString(id) {
		os.RemoveAll(filesDir(id))
	}
}

// userBin holds our own copy of yt-dlp: the packaged one belongs to root and cannot update itself.
func userBin() string { return filepath.Join(dataDir(), "bin") }

func openPath(string)          {}
func revealFile(string)        {}
func pickFolder(string) string { return "" }

func runPlatform(arg string) bool {
	var err error
	switch arg {
	case "--serve":
		err = runServer()
	case "--open":
		err = runOpen()
	default:
		err = errors.New("usage: crystal-host --open | --serve")
	}
	if err != nil {
		os.Stderr.WriteString("crystal: " + err.Error() + "\n")
		os.Exit(1)
	}
	return true
}
