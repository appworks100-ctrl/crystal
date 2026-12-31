package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

func doPing() reply {
	r := reply{"ok": true, "hostVersion": hostVersion, "defaultFolder": defaultFolder(),
		"ytdlp": findExe("yt-dlp"), "ffmpeg": findExe("ffmpeg"), "deno": findExe("deno"), "version": ""}
	if y := findExe("yt-dlp"); y != "" {
		o, _, _ := capture(40*time.Second, y, "--version")
		r["version"] = strings.TrimSpace(o)
	}
	return r
}

// doHello returns the version of the extension files on disk, so the extension can reload
// itself after an upgrade, and leaves a stamp telling the installer that activation is done.
func doHello() reply {
	r := reply{"ok": true, "hostVersion": hostVersion}
	os.MkdirAll(dataDir(), 0o755)
	os.WriteFile(filepath.Join(dataDir(), "activated.txt"), []byte(hostVersion), 0o644)
	var m struct {
		Version string `json:"version"`
	}
	if b, err := os.ReadFile(filepath.Join(exeDir(), "extension", "manifest.json")); err == nil {
		json.Unmarshal(b, &m)
	}
	r["extVersion"] = m.Version
	return r
}

type format struct {
	Ext            string   `json:"ext"`
	Width          *float64 `json:"width"`
	Height         *float64 `json:"height"`
	FPS            *float64 `json:"fps"`
	VCodec         *string  `json:"vcodec"`
	ACodec         *string  `json:"acodec"`
	Filesize       *float64 `json:"filesize"`
	FilesizeApprox *float64 `json:"filesize_approx"`
	TBR            *float64 `json:"tbr"`
}

func num(p *float64) float64 {
	if p == nil {
		return 0
	}
	return *p
}
func str(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func (f *format) size(duration float64) (size float64, exact bool) {
	if num(f.Filesize) > 0 {
		return *f.Filesize, true
	}
	if num(f.FilesizeApprox) > 0 {
		return *f.FilesizeApprox, false
	}
	return num(f.TBR) * 125 * duration, false
}

// res matches yt-dlp's own "res" sort field: the smaller dimension.
func (f *format) res() int {
	w, h := num(f.Width), num(f.Height)
	if w > 0 && h > 0 {
		return int(math.Min(w, h))
	}
	return int(h)
}

// label turns cinema crops such as 1920x804 into the familiar 1080p.
func (f *format) label() int {
	w, h := num(f.Width), num(f.Height)
	return int(math.Max(float64(f.res()), math.Round(math.Max(w, h)*9/16)))
}

type quality struct {
	Value  string  `json:"value"`
	Label  int     `json:"label"`
	FPS    int     `json:"fps"`
	Size   float64 `json:"size"`
	Approx bool    `json:"approx"`
}

func summarize(formats []format, duration float64) (qs []quality, audio *quality, hasVideo bool) {
	var bestAudio *format
	byRes := map[int]*format{}
	better := func(a, b *format) bool { // same preferences as the -S list in worker.go
		if num(a.FPS) != num(b.FPS) {
			return num(a.FPS) > num(b.FPS)
		}
		ha, hb := strings.HasPrefix(str(a.VCodec), "avc") || strings.HasPrefix(str(a.VCodec), "h264"), strings.HasPrefix(str(b.VCodec), "avc") || strings.HasPrefix(str(b.VCodec), "h264")
		if ha != hb {
			return ha
		}
		return num(a.TBR) > num(b.TBR)
	}
	for i := range formats {
		f := &formats[i]
		if f.Ext == "mhtml" { // storyboard images
			continue
		}
		if str(f.VCodec) == "none" {
			if str(f.ACodec) == "none" {
				continue
			}
			if bestAudio == nil || (f.Ext == "m4a") != (bestAudio.Ext == "m4a") && f.Ext == "m4a" ||
				(f.Ext == "m4a") == (bestAudio.Ext == "m4a") && num(f.TBR) > num(bestAudio.TBR) {
				bestAudio = f
			}
			continue
		}
		hasVideo = true
		if r := f.res(); r > 0 && (byRes[r] == nil || better(f, byRes[r])) {
			byRes[r] = f
		}
	}
	var aSize float64
	aExact := true
	if bestAudio != nil {
		aSize, aExact = bestAudio.size(duration)
		audio = &quality{Value: "audio", Size: aSize, Approx: !aExact}
	}
	for r, f := range byRes {
		s, exact := f.size(duration)
		if s > 0 && str(f.ACodec) == "none" {
			s += aSize
			exact = exact && aExact
		}
		qs = append(qs, quality{Value: strconv.Itoa(r), Label: f.label(), FPS: int(num(f.FPS)), Size: s, Approx: !exact})
	}
	sort.Slice(qs, func(i, k int) bool {
		a, _ := strconv.Atoi(qs[i].Value)
		b, _ := strconv.Atoi(qs[k].Value)
		return a > b
	})
	return
}

func doFormats(q request) reply {
	if !httpRe.MatchString(q.URL) {
		return fail(errors.New("invalid URL"))
	}
	exe, err := ytdlpPath()
	if err != nil {
		return fail(err)
	}
	args := []string{"--encoding", "utf-8", "--no-warnings", "--skip-download", "--no-playlist", "--playlist-items", "1",
		"-O", "%(title)j", "-O", "%(duration)j", "-O", "%(thumbnail)j",
		"-O", "%(formats.:.{ext,width,height,fps,vcodec,acodec,filesize,filesize_approx,tbr})j"}
	if httpRe.MatchString(q.Referer) && q.Referer != q.URL {
		args = append(args, "--referer", q.Referer)
	}
	args = append(args, splitArgs(q.ExtraArgs)...)
	o, e, err := capture(90*time.Second, exe, append(args, "--", q.URL)...)
	lines := []string{}
	for _, l := range strings.Split(o, "\n") {
		if l = strings.TrimSpace(l); l != "" {
			lines = append(lines, l)
		}
	}
	if len(lines) < 4 {
		fallback := "no media found on this page"
		if err != nil {
			fallback = err.Error()
		}
		return fail(errors.New(lastError(e, fallback)))
	}
	var title, thumb string
	var duration float64
	var formats []format
	json.Unmarshal([]byte(lines[0]), &title)
	json.Unmarshal([]byte(lines[1]), &duration)
	json.Unmarshal([]byte(lines[2]), &thumb)
	json.Unmarshal([]byte(lines[3]), &formats)
	qs, audio, hasVideo := summarize(formats, duration)
	if qs == nil {
		qs = []quality{}
	}
	return reply{"ok": true, "title": title, "duration": duration, "thumb": thumb,
		"qualities": qs, "audio": audio, "hasVideo": hasVideo}
}

func doDownload(q request) reply {
	if !httpRe.MatchString(q.URL) {
		return fail(errors.New("invalid URL"))
	}
	if _, err := ytdlpPath(); err != nil {
		return fail(err)
	}
	rnd := make([]byte, 4)
	rand.Read(rnd)
	id := time.Now().Format("20060102150405") + "-" + hex.EncodeToString(rnd)
	folder := q.Folder
	if folder == "" {
		folder = defaultFolder()
	}
	folder = jobFolder(folder, id)
	if err := os.MkdirAll(folder, 0o755); err != nil {
		return fail(err)
	}
	j := &job{ID: id,
		URL: q.URL, Referer: q.Referer, Title: q.Title, Thumb: q.Thumb, Name: q.Name, Quality: q.Quality, Folder: folder,
		NoPlaylist: q.NoPlaylist, AutoUpdate: q.AutoUpdate, ExtraArgs: q.ExtraArgs,
		Status: "queued", Started: nowMs()}
	if err := writeJob(j); err != nil {
		return fail(err)
	}
	// From here on only the worker writes the job file (it records its own pid).
	if err := startDetached("--worker", j.ID); err != nil {
		j.Status, j.Error, j.Finished = "error", err.Error(), nowMs()
		writeJob(j)
		return fail(err)
	}
	return reply{"ok": true, "job": j}
}

func allJobs() []*job {
	files, _ := filepath.Glob(filepath.Join(jobsDir(), "*.json"))
	out := []*job{}
	for _, f := range files {
		if j, err := readJob(strings.TrimSuffix(filepath.Base(f), ".json")); err == nil {
			out = append(out, j)
		}
	}
	return out
}

func doStatus() reply {
	jobs := []*job{}
	now := nowMs()
	for _, j := range allJobs() {
		if j.active() {
			if now-j.Updated > 15000 && (j.WorkerPid == 0 || !pidAlive(j.WorkerPid)) {
				j.Status, j.Error, j.Finished = "error", "stopped unexpectedly", now
				writeJob(j)
				dropFiles(j.ID)
			}
		} else if now-j.Updated > 30*86400000 {
			os.Remove(jobPath(j.ID))
			dropFiles(j.ID)
			continue
		}
		jobs = append(jobs, j)
	}
	sort.Slice(jobs, func(a, b int) bool { return jobs[a].Started > jobs[b].Started })
	if len(jobs) > 100 {
		jobs = jobs[:100]
	}
	return reply{"ok": true, "jobs": jobs}
}

func doCancel(q request) reply {
	j, err := readJob(q.JobID)
	if err != nil {
		return fail(err)
	}
	if !j.active() {
		return reply{"ok": true}
	}
	os.WriteFile(cancelPath(j.ID), []byte("1"), 0o644) // the worker polls this file and stops yt-dlp itself
	for i := 0; i < 30; i++ {
		time.Sleep(100 * time.Millisecond)
		if j, err = readJob(q.JobID); err != nil || !j.active() {
			return reply{"ok": true}
		}
	}
	if j.WorkerPid == 0 || !pidAlive(j.WorkerPid) {
		j.Status, j.Finished = "canceled", nowMs()
		writeJob(j)
		dropFiles(j.ID)
	}
	return reply{"ok": true}
}

func doOpen(q request) reply {
	folder := q.Folder
	if q.JobID != "" {
		j, err := readJob(q.JobID)
		if err != nil {
			return fail(err)
		}
		if _, err := os.Stat(j.File); j.File != "" && err == nil {
			revealFile(j.File)
			return reply{"ok": true}
		}
		folder = j.Folder
	}
	if folder == "" {
		folder = defaultFolder()
	}
	if err := os.MkdirAll(folder, 0o755); err != nil {
		return fail(err)
	}
	openPath(folder)
	return reply{"ok": true}
}

func doPlay(q request) reply {
	j, err := readJob(q.JobID)
	if err != nil {
		return fail(err)
	}
	if _, err := os.Stat(j.File); j.File == "" || err != nil {
		return fail(errors.New("file was moved or deleted"))
	}
	openPath(j.File)
	return reply{"ok": true}
}

func doClear() reply {
	for _, j := range allJobs() {
		if !j.active() && !(needsDelivery && j.Status == "done" && !j.Delivered) {
			os.Remove(jobPath(j.ID))
			os.Remove(cancelPath(j.ID))
			dropFiles(j.ID)
		}
	}
	return reply{"ok": true}
}

func doUpdate() reply {
	out := updateYtdlp(true)
	r := reply{"ok": true, "output": out, "version": ""}
	if y := findExe("yt-dlp"); y != "" {
		v, _, _ := capture(40*time.Second, y, "--version")
		r["version"] = strings.TrimSpace(v)
	}
	return r
}
