package main

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"fmt"
	"math"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var digits = regexp.MustCompile(`^\d+$`)
var argRe = regexp.MustCompile(`"([^"]*)"|'([^']*)'|(\S+)`)

func splitArgs(s string) []string {
	out := []string{}
	for _, m := range argRe.FindAllStringSubmatch(s, -1) {
		out = append(out, m[1]+m[2]+m[3])
	}
	return out
}

func parseNum(s string) *float64 {
	f, err := strconv.ParseFloat(s, 64)
	if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
		return nil
	}
	return &f
}

var badName = regexp.MustCompile(`[<>:"/\\|?*\x00-\x1f]+`)

// outputTemplate keeps names unique per quality and per source: yt-dlp treats an
// existing file with the same name as already downloaded.
func outputTemplate(j *job) string {
	height := "%(height& {}p|)s"
	if j.Quality == "audio" || j.Quality == "m4a" {
		height = ""
	}
	name := strings.TrimSpace(badName.ReplaceAllString(j.Name, " "))
	if name == "" {
		return "%(title).150B" + height + " [%(id).40B].%(ext)s"
	}
	if r := []rune(name); len(r) > 75 {
		name = strings.TrimSpace(string(r[:75]))
	}
	sum := sha256.Sum256([]byte(j.URL))
	return strings.ReplaceAll(name, "%", "%%") + height + fmt.Sprintf(" [%x].%%(ext)s", sum[:3])
}

func ytdlpArgs(j *job) []string {
	var a []string
	switch q := j.Quality; {
	case q == "audio":
		a = []string{"-f", "ba/b", "-x", "--audio-format", "mp3", "--audio-quality", "0"}
	case q == "m4a":
		a = []string{"-f", "ba[ext=m4a]/ba/b", "-x", "--audio-format", "m4a"}
	default:
		res := "res"
		if digits.MatchString(q) {
			res = "res:" + q
		}
		// H.264/AAC first: plays everywhere on Windows without extra codecs.
		a = []string{"-f", "bv*+ba/b", "-S", res + ",fps,vcodec:h264,acodec:aac,ext:mp4:m4a", "--merge-output-format", "mp4/mkv"}
	}
	if j.NoPlaylist {
		a = append(a, "--no-playlist")
	}
	a = append(a, "-P", j.Folder, "-o", outputTemplate(j), "--windows-filenames",
		"--encoding", "utf-8", "--no-colors", "--newline", "--progress", "--no-simulate", "--no-warnings",
		"--progress-template", "download:P|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s|%(info.vcodec)s|%(info.acodec)s",
		"--progress-template", "postprocess:PP|%(progress.postprocessor)s|%(progress.status)s",
		"--print", "before_dl:T|%(title)s",
		"--print", "after_move:F|%(filepath)s")
	if f := findExe("ffmpeg"); f != "" {
		a = append(a, "--ffmpeg-location", f)
	}
	if httpRe.MatchString(j.Referer) && j.Referer != j.URL {
		a = append(a, "--referer", j.Referer)
	}
	a = append(a, splitArgs(j.ExtraArgs)...)
	return append(a, "--", j.URL)
}

func runWorker(id string) {
	j, err := readJob(id)
	if err != nil {
		return
	}
	j.WorkerPid = os.Getpid()
	finish := func(status, msg string) {
		j.Status, j.Error, j.Finished, j.Speed, j.ETA = status, msg, nowMs(), nil, nil
		writeJob(j)
		os.Remove(cancelPath(id))
		if status != "done" {
			dropFiles(id)
		}
	}
	canceled := func() bool { _, err := os.Stat(cancelPath(id)); return err == nil }

	exe, err := ytdlpPath()
	if err != nil {
		finish("error", err.Error())
		return
	}
	if j.AutoUpdate {
		j.Status = "updating"
		writeJob(j)
		updateYtdlp(false)
	}
	if canceled() {
		finish("canceled", "")
		return
	}
	j.Status = "starting"
	c := exec.Command(exe, ytdlpArgs(j)...)
	c.Env = childEnv()
	hide(c)
	var stderr bytes.Buffer
	c.Stderr = &stderr
	out, err := c.StdoutPipe()
	if err == nil {
		err = c.Start()
	}
	if err != nil {
		finish("error", err.Error())
		return
	}
	j.YtdlpPid = c.Process.Pid
	writeJob(j)

	lines := make(chan string)
	go func() {
		sc := bufio.NewScanner(out)
		sc.Buffer(make([]byte, 64<<10), 4<<20)
		for sc.Scan() {
			lines <- strings.TrimRight(sc.Text(), "\r")
		}
		close(lines)
	}()
	tick := time.NewTicker(300 * time.Millisecond)
	defer tick.Stop()
	stop, dirty, lastFmt := false, false, ""
	lastWrite := time.Now()
loop:
	for {
		select {
		case l, ok := <-lines:
			if !ok {
				break loop
			}
			if parseLine(j, l, &lastFmt) {
				dirty = true
			}
		case <-tick.C:
			if !stop && canceled() {
				stop = true
				killTree(c.Process.Pid)
			}
			// Also a heartbeat, so a slow start is not mistaken for a dead worker.
			if dirty || time.Since(lastWrite) > 5*time.Second {
				writeJob(j)
				dirty, lastWrite = false, time.Now()
			}
		}
	}
	err = c.Wait()
	switch {
	case stop || canceled():
		finish("canceled", "")
	case err != nil:
		finish("error", lastError(stderr.String(), err.Error()))
	default:
		j.Percent = 100
		if st, e := os.Stat(j.File); e == nil {
			j.Size = st.Size()
		}
		finish("done", "")
	}
}

func parseLine(j *job, l string, lastFmt *string) bool {
	p := strings.Split(l, "|")
	switch p[0] {
	case "P":
		if len(p) < 8 {
			return false
		}
		done, total := parseNum(p[1]), parseNum(p[2])
		if total == nil {
			total = parseNum(p[3])
		}
		if k := p[6] + "/" + p[7]; k != *lastFmt {
			*lastFmt = k
			j.Part++
			j.Percent = 0
		}
		j.Status, j.Phase = "downloading", "file"
		if p[6] == "none" {
			j.Phase = "audio"
		} else if p[7] == "none" {
			j.Phase = "video"
		}
		j.Downloaded, j.Total, j.Speed, j.ETA = done, total, parseNum(p[4]), parseNum(p[5])
		if done != nil && total != nil && *total > 0 {
			j.Percent = math.Round(math.Min(100, 100**done / *total)*10) / 10
		}
	case "PP":
		if len(p) < 2 || p[1] == "MoveFiles" || p[1] == "NA" {
			return false
		}
		j.Status, j.Phase, j.Percent, j.Speed, j.ETA = "processing", p[1], 100, nil, nil
	case "T":
		if j.Name == "" {
			j.Title = l[2:]
		}
		j.Part, *lastFmt = 0, ""
	case "F":
		j.File = l[2:]
	default:
		return false
	}
	return true
}
