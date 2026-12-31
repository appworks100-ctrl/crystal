package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

var httpRe = regexp.MustCompile(`(?i)^https?://`)
var jobIDRe = regexp.MustCompile(`^[0-9a-f-]{8,40}$`)

func exeDir() string {
	p, err := os.Executable()
	if err != nil {
		return "."
	}
	return filepath.Dir(p)
}

func isFile(p string) bool {
	st, err := os.Stat(p)
	return err == nil && !st.IsDir()
}

// findExe prefers the copies shipped by the installer, then PATH.
func findExe(name string) string {
	if d := userBin(); d != "" {
		if p := filepath.Join(d, name+exeSuffix); isFile(p) {
			return p
		}
	}
	if p := filepath.Join(exeDir(), "bin", name+exeSuffix); isFile(p) {
		return p
	}
	if p, err := exec.LookPath(name); err == nil {
		return p
	}
	return ""
}

func ytdlpPath() (string, error) {
	if p := findExe("yt-dlp"); p != "" {
		return p, nil
	}
	return "", errors.New("yt-dlp is missing, run the setup again")
}

// childEnv puts our bin folder first so yt-dlp finds deno and ffmpeg.
func childEnv() []string {
	path := filepath.Join(exeDir(), "bin") + string(os.PathListSeparator) + os.Getenv("PATH")
	env := []string{}
	for _, e := range os.Environ() {
		if !strings.HasPrefix(strings.ToUpper(e), "PATH=") {
			env = append(env, e)
		}
	}
	return append(env, "PATH="+path, "PYTHONIOENCODING=utf-8", "PYTHONUTF8=1")
}

func capture(timeout time.Duration, exe string, args ...string) (stdout, stderr string, err error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	c := exec.CommandContext(ctx, exe, args...)
	c.Env = childEnv()
	hide(c)
	c.Cancel = func() error { killTree(c.Process.Pid); return nil }
	c.WaitDelay = 3 * time.Second
	var o, e bytes.Buffer
	c.Stdout, c.Stderr = &o, &e
	err = c.Run()
	if ctx.Err() != nil {
		err = errors.New("timed out")
	}
	return o.String(), e.String(), err
}

func lastError(stderr, fallback string) string {
	lines := strings.Split(strings.ReplaceAll(stderr, "\r", ""), "\n")
	last := ""
	for _, l := range lines {
		l = strings.TrimSpace(l)
		if strings.HasPrefix(l, "ERROR:") {
			last = strings.TrimSpace(strings.TrimPrefix(l, "ERROR:"))
		} else if last == "" && l != "" {
			fallback = l
		}
	}
	if last != "" {
		return last
	}
	return fallback
}

// ---------- jobs on disk ----------

type job struct {
	ID         string   `json:"id"`
	URL        string   `json:"url"`
	Referer    string   `json:"referer"`
	Title      string   `json:"title"`
	Thumb      string   `json:"thumb"`
	Name       string   `json:"name"`
	Quality    string   `json:"quality"`
	Folder     string   `json:"folder"`
	NoPlaylist bool     `json:"noPlaylist"`
	AutoUpdate bool     `json:"autoUpdate"`
	ExtraArgs  string   `json:"extraArgs"`
	Status     string   `json:"status"`
	Phase      string   `json:"phase"`
	Percent    float64  `json:"percent"`
	Downloaded *float64 `json:"downloaded"`
	Total      *float64 `json:"total"`
	Speed      *float64 `json:"speed"`
	ETA        *float64 `json:"eta"`
	Part       int      `json:"part"`
	File       string   `json:"file"`
	Size       int64    `json:"size"`
	Delivered  bool     `json:"delivered"` // Chromebook: moved to the browser's own Downloads folder
	Error      string   `json:"error"`
	WorkerPid  int      `json:"workerPid"`
	YtdlpPid   int      `json:"ytdlpPid"`
	Started    int64    `json:"started"`
	Finished   int64    `json:"finished"`
	Updated    int64    `json:"updated"`
}

func (j *job) active() bool {
	switch j.Status {
	case "queued", "updating", "starting", "downloading", "processing":
		return true
	}
	return false
}

func nowMs() int64 { return time.Now().UnixMilli() }

func jobsDir() string {
	d := filepath.Join(dataDir(), "jobs")
	os.MkdirAll(d, 0o755)
	return d
}

func jobPath(id string) string    { return filepath.Join(jobsDir(), id+".json") }
func cancelPath(id string) string { return filepath.Join(jobsDir(), id+".cancel") }

func writeJob(j *job) error {
	j.Updated = nowMs()
	b, err := json.Marshal(j)
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(jobsDir(), j.ID+"-*.tmp")
	if err != nil {
		return err
	}
	_, err = f.Write(b)
	f.Close()
	for i := 0; err == nil && i < 10; i++ { // a reader may hold the file for a moment on Windows
		if err = os.Rename(f.Name(), jobPath(j.ID)); err == nil {
			return nil
		}
		time.Sleep(30 * time.Millisecond)
		if i < 9 {
			err = nil
		}
	}
	os.Remove(f.Name())
	return err
}

func readJob(id string) (*job, error) {
	if !jobIDRe.MatchString(id) {
		return nil, errors.New("job not found")
	}
	var err error
	for i := 0; i < 5; i++ {
		var b []byte
		if b, err = os.ReadFile(jobPath(id)); err == nil {
			j := &job{}
			if err = json.Unmarshal(b, j); err == nil {
				return j, nil
			}
		} else if os.IsNotExist(err) {
			break
		}
		time.Sleep(40 * time.Millisecond)
	}
	return nil, errors.New("job not found")
}

// ---------- yt-dlp update ----------

func updateYtdlp(force bool) string {
	exe, err := ytdlpPath()
	if err != nil {
		return err.Error()
	}
	stamp := filepath.Join(dataDir(), "last_update.txt")
	if st, err := os.Stat(stamp); !force && err == nil && time.Since(st.ModTime()) < 24*time.Hour {
		return "skipped"
	}
	for _, j := range allJobs() { // replacing the exe while it runs would break that download
		if j.active() && j.YtdlpPid != 0 && pidAlive(j.YtdlpPid) {
			return "busy"
		}
	}
	os.MkdirAll(dataDir(), 0o755)
	os.WriteFile(stamp, []byte(time.Now().Format(time.RFC3339)), 0o644)
	o, e, _ := capture(3*time.Minute, exe, "-U")
	return strings.TrimSpace(o + "\n" + e)
}
