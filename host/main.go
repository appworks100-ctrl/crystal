// Crystal native messaging host.
//
//	crystal-host.exe                 started by the browser, talks JSON over stdin/stdout
//	crystal-host.exe --worker <id>   hidden, runs one download and outlives the browser
//	crystal-host --serve | --open    Chromebook: local server, and the app icon (server_linux.go)
package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"sync"
)

const hostVersion = "3.1.0"

type request struct {
	ID         int64  `json:"id"`
	Action     string `json:"action"`
	URL        string `json:"url"`
	Referer    string `json:"referer"`
	Title      string `json:"title"`
	Thumb      string `json:"thumb"`
	Name       string `json:"name"` // file name to use instead of the media title
	Quality    string `json:"quality"`
	Folder     string `json:"folder"`
	Initial    string `json:"initial"`
	JobID      string `json:"jobId"`
	NoPlaylist bool   `json:"noPlaylist"`
	AutoUpdate bool   `json:"autoUpdate"`
	ExtraArgs  string `json:"extraArgs"`
}

type reply map[string]any

func main() {
	if len(os.Args) == 3 && os.Args[1] == "--worker" {
		runWorker(os.Args[2])
		return
	}
	if len(os.Args) == 2 && runPlatform(os.Args[1]) { // Windows browsers pass the extension origin here
		return
	}
	serve(os.Stdin, os.Stdout)
}

func readMessage(r io.Reader) ([]byte, error) {
	var n uint32
	if err := binary.Read(r, binary.LittleEndian, &n); err != nil {
		return nil, err
	}
	if n == 0 || n > 1<<20 {
		return nil, errors.New("bad message length")
	}
	b := make([]byte, n)
	_, err := io.ReadFull(r, b)
	return b, err
}

func serve(in io.Reader, out io.Writer) {
	var mu sync.Mutex
	var wg sync.WaitGroup
	for {
		b, err := readMessage(in)
		if err != nil {
			break
		}
		var q request
		if json.Unmarshal(b, &q) != nil {
			continue
		}
		wg.Add(1)
		go func() { // slow requests (formats, update) must not block progress polling
			defer wg.Done()
			res := handle(q)
			res["id"] = q.ID
			data, _ := json.Marshal(res)
			mu.Lock()
			defer mu.Unlock()
			binary.Write(out, binary.LittleEndian, uint32(len(data)))
			out.Write(data)
		}()
	}
	// The browser closed the pipe: nobody is left to read replies.
}

func fail(err error) reply { return reply{"ok": false, "error": err.Error()} }

func handle(q request) (res reply) {
	defer func() {
		if p := recover(); p != nil {
			res = fail(fmt.Errorf("internal error: %v", p))
		}
	}()
	switch q.Action {
	case "hello":
		return doHello()
	case "ping":
		return doPing()
	case "formats":
		return doFormats(q)
	case "download":
		return doDownload(q)
	case "status":
		return doStatus()
	case "cancel":
		return doCancel(q)
	case "open":
		return doOpen(q)
	case "play":
		return doPlay(q)
	case "clear":
		return doClear()
	case "pickFolder":
		dir := q.Initial
		if dir == "" {
			dir = defaultFolder()
		}
		return reply{"ok": true, "folder": pickFolder(dir)}
	case "update":
		return doUpdate()
	}
	return fail(errors.New("unknown action"))
}
