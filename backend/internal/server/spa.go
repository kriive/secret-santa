package server

import (
	"io/fs"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// SecurityHeaders wraps an http.Handler with privacy and security headers.
// Referrer-Policy: no-referrer prevents secret capability URLs from leaking.
func SecurityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Frame-Options", "DENY")
		next.ServeHTTP(w, r)
	})
}

// NewSPAHandler serves static assets from staticDir with fallback to index.html for SPA routes.
func NewSPAHandler(staticDir string) http.Handler {
	cleanedDir := filepath.Clean(staticDir)
	fsys := os.DirFS(cleanedDir)
	fileServer := http.FileServer(http.FS(fsys))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			http.NotFound(w, r)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
			return
		}

		cleanPath := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if cleanPath == "" {
			serveIndex(w, r, fsys)
			return
		}

		info, err := fs.Stat(fsys, cleanPath)
		if err == nil && !info.IsDir() {
			if isImmutableAsset(cleanPath) {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			} else if cleanPath == "index.html" {
				w.Header().Set("Cache-Control", "no-cache")
			}
			fileServer.ServeHTTP(w, r)
			return
		}

		// Do not serve SPA HTML for missing file extensions (e.g. .js, .css, .ico).
		if strings.Contains(path.Base(cleanPath), ".") {
			http.NotFound(w, r)
			return
		}

		serveIndex(w, r, fsys)
	})
}

func serveIndex(w http.ResponseWriter, r *http.Request, fsys fs.FS) {
	data, err := fs.ReadFile(fsys, "index.html")
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(http.StatusOK)
	if r.Method == http.MethodGet {
		_, _ = w.Write(data)
	}
}

func isImmutableAsset(p string) bool {
	ext := path.Ext(p)
	switch ext {
	case ".js", ".css", ".woff2", ".jpg", ".jpeg", ".png", ".svg", ".webp":
		return !strings.HasPrefix(p, "assets/")
	default:
		return false
	}
}
