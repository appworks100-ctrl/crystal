package main

import (
	"archive/zip"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// Chrome on ChromeOS cannot start a native messaging host inside the Linux container, so the
// extension talks to this small HTTP server. ChromeOS forwards the container's ports to the
// Chromebook's own localhost, and also reaches it as penguin.linux.test.
//
// Every route except /alive needs a secret: the extension zip we hand out carries the token,
// and page and file links carry a value derived from it.

const defaultPort = 47653

//go:embed web/start.html
var startPage string

func port() int {
	if p, err := strconv.Atoi(os.Getenv("CRYSTAL_PORT")); err == nil {
		return p
	}
	return defaultPort
}

func loadToken() (string, error) {
	p := filepath.Join(dataDir(), "token")
	if b, err := os.ReadFile(p); err == nil && len(b) == 64 {
		return string(b), nil
	}
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	if err := os.MkdirAll(dataDir(), 0o700); err != nil {
		return "", err
	}
	// Hard-link into place so that two starting processes end up with the same token.
	tmp := p + "." + strconv.Itoa(os.Getpid())
	if err := os.WriteFile(tmp, []byte(hex.EncodeToString(b)), 0o600); err != nil {
		return "", err
	}
	defer os.Remove(tmp)
	if err := os.Link(tmp, p); err != nil {
		os.Rename(tmp, p)
	}
	b, err := os.ReadFile(p)
	return string(b), err
}

func sign(token, what string) string {
	m := hmac.New(sha256.New, []byte(token))
	m.Write([]byte(what))
	return hex.EncodeToString(m.Sum(nil))
}

func same(a, b string) bool { return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1 }

func jobFiles(id string) []string {
	out := []string{}
	filepath.WalkDir(filesDir(id), func(p string, d fs.DirEntry, err error) error {
		if err == nil && d.Type().IsRegular() && !strings.HasSuffix(p, ".part") && !strings.HasSuffix(p, ".ytdl") {
			out = append(out, p)
		}
		return nil
	})
	return out
}

type server struct{ token string }

func (s *server) rpc(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost || !same(r.Header.Get("X-Crystal-Token"), s.token) {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	var q request
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&q); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	// Send the headers now: Chrome stops an extension worker whose fetch gets no response for 30 s.
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Write([]byte(" "))
	if f, ok := w.(http.Flusher); ok {
		f.Flush()
	}
	var res reply
	if q.Action == "delivered" || q.Action == "discard" {
		res = s.delivered(q)
	} else {
		res = handle(q)
	}
	if jobs, ok := res["jobs"].([]*job); ok && q.Action == "status" {
		files := map[string][]reply{}
		for _, j := range jobs {
			if j.Status != "done" || j.Delivered {
				continue
			}
			files[j.ID] = []reply{}
			for i, p := range jobFiles(j.ID) {
				n := fmt.Sprintf("%s/%d", j.ID, i)
				files[j.ID] = append(files[j.ID], reply{"name": filepath.Base(p), "path": "/file/" + n + "?s=" + sign(s.token, "file/"+n)})
			}
		}
		res["files"] = files
	}
	json.NewEncoder(w).Encode(res)
}

// delivered is called once Chrome has saved the files in the Chromebook's own storage,
// and discard when the user cancels that save in Chrome.
func (s *server) delivered(q request) reply {
	j, err := readJob(q.JobID)
	if err != nil {
		return fail(err)
	}
	if j.Status != "done" {
		return fail(errors.New("job is not finished"))
	}
	j.Delivered = true
	if q.Action == "discard" {
		j.Status = "canceled"
	}
	if err := writeJob(j); err != nil {
		return fail(err)
	}
	dropFiles(j.ID)
	return reply{"ok": true}
}

func (s *server) file(w http.ResponseWriter, r *http.Request) {
	n := strings.TrimPrefix(r.URL.Path, "/file/")
	id, idx, _ := strings.Cut(n, "/")
	i, err := strconv.Atoi(idx)
	if err != nil || !jobIDRe.MatchString(id) || !same(r.URL.Query().Get("s"), sign(s.token, "file/"+n)) {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	files := jobFiles(id)
	if i < 0 || i >= len(files) {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Disposition", "attachment; filename*=UTF-8''"+url.PathEscape(filepath.Base(files[i])))
	http.ServeFile(w, r, files[i])
}

func (s *server) pageKey() string { return sign(s.token, "start") }

func (s *server) start(w http.ResponseWriter, r *http.Request) {
	if !same(r.URL.Query().Get("k"), s.pageKey()) {
		http.Error(w, "افتح كريستال من قائمة التطبيقات.", http.StatusForbidden)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Referrer-Policy", "no-referrer")
	io.WriteString(w, strings.ReplaceAll(startPage, "{{KEY}}", s.pageKey()))
}

// asset serves the extension's own stylesheet and artwork to the start page.
func (s *server) asset(w http.ResponseWriter, r *http.Request) {
	switch n := strings.TrimPrefix(r.URL.Path, "/a/"); n {
	case "crystal.css", "crystals.svg", "icons/icon128.png", "icons/icon32.png":
		http.ServeFile(w, r, filepath.Join(exeDir(), "extension", n))
	default:
		http.NotFound(w, r)
	}
}

func (s *server) extension(w http.ResponseWriter, r *http.Request) {
	if !same(r.URL.Query().Get("k"), s.pageKey()) {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	hosts := []string{"localhost", "penguin.linux.test"}
	if h, err := os.Hostname(); err == nil && h != "penguin" {
		hosts = append(hosts, h+".linux.test") // a container with another name
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", `attachment; filename="crystal-extension.zip"`)
	w.Header().Set("Cache-Control", "no-store")
	z := zip.NewWriter(w)
	defer z.Close()
	root := filepath.Join(exeDir(), "extension")
	filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil || !d.Type().IsRegular() {
			return err
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, p)
		f, err := z.Create(filepath.ToSlash(rel))
		if err == nil {
			_, err = f.Write(b)
		}
		return err
	})
	if f, err := z.Create("bridge.json"); err == nil {
		json.NewEncoder(f).Encode(reply{"port": port(), "hosts": hosts, "token": s.token})
	}
}

func (s *server) routes() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("/rpc", s.rpc)
	m.HandleFunc("/file/", s.file)
	m.HandleFunc("/start", s.start)
	m.HandleFunc("/extension.zip", s.extension)
	m.HandleFunc("/a/", s.asset)
	m.HandleFunc("/alive", func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "crystal "+hostVersion) })
	return m
}

// refreshYtdlp keeps a user-owned copy that yt-dlp can update, replaced when a newer package brings a newer file.
func refreshYtdlp() error {
	src, dst := filepath.Join(exeDir(), "bin", "yt-dlp"), filepath.Join(userBin(), "yt-dlp")
	a, err := os.Stat(src)
	if err != nil {
		return err
	}
	if b, err := os.Stat(dst); err == nil && !a.ModTime().After(b.ModTime()) {
		return nil
	}
	if err := os.MkdirAll(userBin(), 0o755); err != nil {
		return err
	}
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	tmp := dst + ".new"
	out, err := os.OpenFile(tmp, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	if e := out.Close(); err == nil {
		err = e
	}
	if err != nil {
		os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, dst)
}

func runServer() error {
	token, err := loadToken()
	if err != nil {
		return err
	}
	l, err := net.Listen("tcp", ":"+strconv.Itoa(port()))
	if err != nil {
		return err
	}
	if err := refreshYtdlp(); err != nil {
		os.Stderr.WriteString("crystal: yt-dlp copy: " + err.Error() + "\n") // the packaged copy still works
	}
	return (&http.Server{Handler: (&server{token}).routes(), ReadHeaderTimeout: 10 * time.Second}).Serve(l)
}

// alive returns the version of the running engine, or "".
func alive() string {
	c := http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{}}
	r, err := c.Get(fmt.Sprintf("http://127.0.0.1:%d/alive", port()))
	if err != nil {
		return ""
	}
	defer r.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(r.Body, 100))
	v, ok := strings.CutPrefix(string(b), "crystal ")
	if !ok {
		return ""
	}
	return v
}

// runOpen is the app icon: make sure the engine runs, then open its page in the Chromebook's browser.
func runOpen() error {
	if v := alive(); v != hostVersion {
		verb := "start"
		if v != "" {
			verb = "restart" // the package was upgraded while the old engine kept running
		}
		if err := exec.Command("systemctl", "--user", verb, "crystal.service").Run(); err != nil && v == "" {
			if err := startDetached("--serve"); err != nil {
				return err
			}
		}
		for i := 0; alive() == ""; i++ {
			if i == 60 {
				return errors.New("the engine did not start")
			}
			time.Sleep(250 * time.Millisecond)
		}
	}
	token, err := loadToken()
	if err != nil {
		return err
	}
	link := fmt.Sprintf("http://localhost:%d/start?k=%s", port(), (&server{token}).pageKey())
	for _, opener := range []string{"garcon-url-handler", "xdg-open", "sensible-browser"} {
		if p, err := exec.LookPath(opener); err == nil && exec.Command(p, link).Run() == nil {
			return nil
		}
	}
	return errors.New("could not open the browser, open this link yourself: " + link)
}
