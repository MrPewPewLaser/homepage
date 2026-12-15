// Package main provides a homepage dashboard server with system metrics, weather, GitHub integration, and customizable themes.
package main

import (
	"embed"
	"encoding/json"
	"fmt"
	"html/template"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"

	"github.com/gorilla/websocket"
	"github.com/spf13/cobra"

	"homepage/api"
)

//go:embed templates
var templatesFS embed.FS

//go:embed static
var staticFS embed.FS

var (
	themes        []ThemeEntry
	templatesList []string
	indexTemplate *template.Template
	appversion    = "0.4.141"
)

// ThemeEntry is one theme in static/themes.json. Template and Scheme are what the two theme
// dropdowns save; Theme is the data-theme value, defined in web/themes.css or built into daisyUI.
type ThemeEntry struct {
	Template string `json:"template"`
	Scheme   string `json:"scheme"`
	Theme    string `json:"theme"`
	Display  string `json:"display"`
	Accent   string `json:"accent"`
	Border   bool   `json:"border"`
}

// Name returns the theme's data-theme value.
func (t ThemeEntry) Name() string {
	return t.Theme
}

// themeRef is what the page needs to turn a saved template and scheme into a data-theme value.
type themeRef struct {
	Template string `json:"t"`
	Scheme   string `json:"s"`
	Theme    string `json:"n"`
}

// templateOption is one entry of the theme dropdown in preferences.
type templateOption struct {
	Name  string
	Label string
}

// templateLabels holds the dropdown labels that differ from the template's name.
var templateLabels = map[string]string{
	"daisyui": "daisyUI",
}

// loadThemes reads the theme list from static/themes.json.
func loadThemes() ([]ThemeEntry, error) {
	data, err := staticFS.ReadFile("static/themes.json")
	if err != nil {
		return nil, fmt.Errorf("failed to read themes.json: %w", err)
	}
	var list []ThemeEntry
	if err := json.Unmarshal(data, &list); err != nil {
		return nil, fmt.Errorf("failed to parse themes.json: %w", err)
	}
	return list, nil
}

// schemesFor returns a template's themes in themes.json order: default first, then alphabetical.
func schemesFor(templateName string) []ThemeEntry {
	var schemes []ThemeEntry
	for _, theme := range themes {
		if theme.Template == templateName {
			schemes = append(schemes, theme)
		}
	}
	return schemes
}

func templateOptions() []templateOption {
	options := make([]templateOption, 0, len(templatesList))
	for _, name := range templatesList {
		label, ok := templateLabels[name]
		if !ok {
			label = name
		}
		options = append(options, templateOption{Name: name, Label: label})
	}
	return options
}

func themeRefs() []themeRef {
	refs := make([]themeRef, 0, len(themes))
	for _, theme := range themes {
		refs = append(refs, themeRef{Template: theme.Template, Scheme: theme.Scheme, Theme: theme.Name()})
	}
	return refs
}

func loadTemplates(debug bool) error {
	indexHTML, err := templatesFS.ReadFile("templates/index.html")
	if err != nil {
		return fmt.Errorf("failed to read index.html: %w", err)
	}
	indexTemplate = template.Must(template.New("index").Parse(string(indexHTML)))

	themes, err = loadThemes()
	if err != nil {
		return err
	}
	templatesList = nil
	seen := make(map[string]bool)
	for _, theme := range themes {
		if !seen[theme.Template] {
			seen[theme.Template] = true
			templatesList = append(templatesList, theme.Template)
		}
	}

	if debug {
		log.Printf("Loaded %d themes in %d templates: %s", len(themes), len(templatesList), strings.Join(templatesList, ", "))
	}
	return nil
}

// schemeMenuHTML renders a template's schemes as buttons, which preferences.js reads when
// /api/schemes cannot be reached.
func schemeMenuHTML(templateName string) template.HTML {
	var b strings.Builder
	for _, scheme := range schemesFor(templateName) {
		b.WriteString(`<button data-scheme="`)
		b.WriteString(template.HTMLEscapeString(scheme.Scheme))
		b.WriteString(`"><i class="fas fa-circle" style="color:`)
		b.WriteString(template.HTMLEscapeString(scheme.Accent))
		if scheme.Border {
			b.WriteString(`; border:1px solid rgba(136,192,208,.5);`)
		}
		b.WriteString(`;"></i> `)
		b.WriteString(template.HTMLEscapeString(scheme.Display))
		b.WriteString(`</button>`)
	}
	return template.HTML(b.String())
}

// handleIndex serves the page.
func handleIndex(title string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		firstTemplate := ""
		if len(templatesList) > 0 {
			firstTemplate = templatesList[0]
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_ = indexTemplate.Execute(w, map[string]any{
			"Title":          title,
			"TemplatesList":  templateOptions(),
			"Themes":         themeRefs(),
			"SchemeMenuHTML": schemeMenuHTML(firstTemplate),
			"Year":           time.Now().Year(),
			"AppVersion":     appversion,
		})
	}
}

// handleSchemes returns the schemes of the template named in ?template=.
func handleSchemes(w http.ResponseWriter, r *http.Request) {
	templateName := r.URL.Query().Get("template")
	if templateName == "" {
		http.Error(w, "template parameter required", http.StatusBadRequest)
		return
	}
	entries := schemesFor(templateName)
	if len(entries) == 0 {
		http.Error(w, "template not found", http.StatusNotFound)
		return
	}

	type SchemeResponse struct {
		Name    string `json:"name"`
		Display string `json:"display"`
		Accent  string `json:"accent"`
		Border  bool   `json:"border"`
	}
	schemes := make([]SchemeResponse, 0, len(entries))
	for _, entry := range entries {
		schemes = append(schemes, SchemeResponse{
			Name:    entry.Scheme,
			Display: entry.Display,
			Accent:  entry.Accent,
			Border:  entry.Border,
		})
	}

	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	if err := json.NewEncoder(w).Encode(schemes); err != nil {
		http.Error(w, "failed to encode schemes", http.StatusInternalServerError)
		return
	}
}

func listEmbeddedFiles(efs embed.FS, root string, debug bool) []string {
	var files []string
	err := fs.WalkDir(efs, root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.IsDir() {
			// Actually try to read the file to verify it's in the binary
			data, readErr := efs.ReadFile(path)
			if readErr != nil {
				if debug {
					log.Printf("WARNING: File %s listed but cannot be read: %v", path, readErr)
				}
				return nil // Continue walking
			}
			// File exists and is readable - include it and log size
			files = append(files, path)
			if debug {
				log.Printf("  Verified: %s (%d bytes)", path, len(data))
			}
		}
		return nil
	})
	if err != nil {
		if debug {
			log.Printf("Error walking embedded filesystem %s: %v", root, err)
		}
		return files
	}
	return files
}

func main() {
	var rootCmd = &cobra.Command{
		Use:   "homepage",
		Short: "Homepage dashboard server",
		Long:  "A homepage dashboard with system metrics, weather, GitHub integration, and customizable themes.",
		RunE: func(cmd *cobra.Command, args []string) error {
			return runServer(cmd)
		},
	}

	rootCmd.Flags().String("port", "", "Port to listen on (overrides config file)")
	rootCmd.Flags().String("listen", "", "IP address to listen on (overrides config file)")
	rootCmd.Flags().String("config", "", "Path to config file or directory (default: homepage.config)")
	rootCmd.Flags().Bool("debug", false, "Enable debug output")
	rootCmd.Flags().String("log", "", "Path to log file or directory")

	if err := rootCmd.Execute(); err != nil {
		log.Fatal(err)
	}
}

// setupLogging configures logging to file
func setupLogging(logPath string) error {
	// Determine the log file path
	logFile, err := resolveLogPath(logPath)
	if err != nil {
		return fmt.Errorf("failed to resolve log path: %w", err)
	}

	// Create directory if it doesn't exist
	dir := filepath.Dir(logFile)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return fmt.Errorf("failed to create log directory: %w", err)
	}

	// Open log file
	file, err := os.OpenFile(logFile, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0666)
	if err != nil {
		return fmt.Errorf("failed to open log file: %w", err)
	}

	// Set log output to both file and stdout
	multiWriter := &multiWriter{
		writers: []io.Writer{file, os.Stdout},
	}
	log.SetOutput(multiWriter)

	return nil
}

// resolveLogPath determines the full path to the log file
func resolveLogPath(logPath string) (string, error) {
	// Check if it's already a file
	if info, err := os.Stat(logPath); err == nil {
		if info.IsDir() {
			// It's a directory, append default filename
			return filepath.Join(logPath, "homepage.log"), nil
		}
		// It's a file, use as-is
		return logPath, nil
	}

	// Path doesn't exist, check if it ends with a separator (indicating directory)
	if strings.HasSuffix(logPath, string(filepath.Separator)) ||
		strings.HasSuffix(logPath, "/") {
		return filepath.Join(logPath, "homepage.log"), nil
	}

	// Assume it's a file path
	return logPath, nil
}

// multiWriter writes to multiple writers
type multiWriter struct {
	writers []io.Writer
}

func (mw *multiWriter) Write(p []byte) (n int, err error) {
	for _, w := range mw.writers {
		if n, err = w.Write(p); err != nil {
			return
		}
	}
	return len(p), nil
}

func runServer(cmd *cobra.Command) error {
	// Load configuration first
	configPath, _ := cmd.Flags().GetString("config")
	fileConfig, err := LoadConfig(configPath)
	if err != nil {
		return fmt.Errorf("failed to load config: %w", err)
	}

	// Get command line flags (these will override config file values)
	portFlag, _ := cmd.Flags().GetString("port")
	listenFlag, _ := cmd.Flags().GetString("listen")
	debugFlag, _ := cmd.Flags().GetBool("debug")
	logFlag, _ := cmd.Flags().GetString("log")

	// Apply overrides from command line flags
	if portFlag != "" {
		fileConfig.Port = portFlag
	}
	if listenFlag != "" {
		fileConfig.IP = listenFlag
	}
	if cmd.Flags().Changed("debug") {
		fileConfig.Debug = debugFlag
	}
	if cmd.Flags().Changed("log") {
		fileConfig.Log = logFlag
	}

	// Set up logging to file if specified
	if fileConfig.Log != "" {
		if err := setupLogging(fileConfig.Log); err != nil {
			return fmt.Errorf("failed to set up logging: %w", err)
		}
	}

	// Validate final config
	if err := validateConfig(fileConfig); err != nil {
		return fmt.Errorf("invalid configuration: %w", err)
	}

	// Use debug setting from final config
	debug := fileConfig.Debug

	// Load templates
	if err := loadTemplates(debug); err != nil {
		return fmt.Errorf("failed to load templates: %w", err)
	}

	// List and verify all embedded files (actually read them to confirm they're in binary)
	if debug {
		log.Printf("Verifying embedded files in binary...")
	}
	var allEmbeddedFiles []string
	templateFiles := listEmbeddedFiles(templatesFS, "templates", debug)
	staticFiles := listEmbeddedFiles(staticFS, "static", debug)
	allEmbeddedFiles = append(allEmbeddedFiles, templateFiles...)
	allEmbeddedFiles = append(allEmbeddedFiles, staticFiles...)

	// Sort alphabetically
	sort.Slice(allEmbeddedFiles, func(i, j int) bool {
		return strings.ToLower(allEmbeddedFiles[i]) < strings.ToLower(allEmbeddedFiles[j])
	})

	// Print comma-separated list
	if debug {
		log.Printf("Embedded files verified in binary (%d total): %s", len(allEmbeddedFiles), strings.Join(allEmbeddedFiles, ", "))
	}

	listenAddr := fileConfig.GetListenAddr()
	cfg := api.Config{
		ListenAddr:      listenAddr,
		Title:           "LAN Index",
		PublicIPTimeout: 1500 * time.Millisecond,
		Weather: api.WeatherConfig{
			Enabled:  true,
			Lat:      "",
			Lon:      "",
			Provider: "openmeteo",
			APIKey:   "",
		},
	}

	mux := http.NewServeMux()

	mux.HandleFunc("/", handleIndex(cfg.Title))

	// Schemes API - returns available schemes for a template
	mux.HandleFunc("/api/schemes", handleSchemes)

	// Register API handlers
	apiHandler := api.NewHandler(cfg)
	apiHandler.RegisterHandlers(mux)

	// Service worker
	mux.HandleFunc("/sw.js", func(w http.ResponseWriter, r *http.Request) {
		swContent, err := fs.ReadFile(staticFS, "static/sw.js")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/javascript")
		w.Header().Set("Service-Worker-Allowed", "/")
		w.Write(swContent)
	})

	// Static files with explicit Content-Type for JavaScript
	staticContent, err := fs.Sub(staticFS, "static")
	if err != nil {
		log.Fatalf("Failed to create static file sub-filesystem: %v", err)
	}

	// Custom handler to ensure proper Content-Type for JS files
	mux.Handle("/static/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.Path
		if strings.HasSuffix(path, ".js") {
			w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
		} else if strings.HasSuffix(path, ".css") {
			w.Header().Set("Content-Type", "text/css; charset=utf-8")
		}
		http.StripPrefix("/static/", http.FileServer(http.FS(staticContent))).ServeHTTP(w, r)
	}))

	// WebSocket handler
	upgrader := websocket.Upgrader{
		CheckOrigin: func(r *http.Request) bool {
			return true
		},
	}

	mux.HandleFunc("/ws", func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			log.Printf("WebSocket upgrade error: %v", err)
			return
		}
		defer conn.Close()

		// Register connection with manager
		wsManager := api.GetWSManager()
		wsManager.Add(conn)
		defer wsManager.Remove(conn)

		log.Printf("WebSocket client connected from %s", r.RemoteAddr)

		ctx := r.Context()
		isLocal := api.IsLocalRequest(r)

		serverInfo := api.ServerInfo{
			Hostname:  api.MustHostname(),
			OS:        runtime.GOOS,
			Arch:      runtime.GOARCH,
			GoVersion: runtime.Version(),
			UptimeSec: api.GetSystemUptime(),
			Time:      time.Now().Format(time.RFC3339),
			IsLocal:   isLocal,
		}
		if err := wsManager.WriteJSON(conn, map[string]any{
			"type":   "status",
			"status": "online",
			"server": serverInfo,
		}); err != nil {
			log.Printf("WebSocket write error: %v", err)
			return
		}

		systemTicker := time.NewTicker(5 * time.Second)
		defer systemTicker.Stop()

		pingTicker := time.NewTicker(30 * time.Second)
		defer pingTicker.Stop()

		timerStatusTicker := time.NewTicker(1 * time.Second)
		defer timerStatusTicker.Stop()

		conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		conn.SetPongHandler(func(string) error {
			conn.SetReadDeadline(time.Now().Add(60 * time.Second))
			return nil
		})

		done := make(chan struct{})
		go func() {
			defer close(done)
			for {
				_, _, err := conn.ReadMessage()
				if err != nil {
					if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
						log.Printf("WebSocket error: %v", err)
					}
					return
				}
			}
		}()

		for {
			select {
			case <-done:
				return
			case <-systemTicker.C:
				metrics := api.GetSystemMetrics(ctx)
				uptimeSec := api.GetSystemUptime()
				if err := wsManager.WriteJSON(conn, map[string]any{
					"type":   "system",
					"system": metrics,
					"server": api.ServerInfo{
						Time:            time.Now().Format(time.RFC3339),
						UptimeSec:       uptimeSec,
						UptimeFormatted: api.FmtUptime(uptimeSec),
					},
				}); err != nil {
					log.Printf("WebSocket system update error: %v", err)
					return
				}
			case <-pingTicker.C:
				if err := wsManager.WriteJSON(conn, map[string]string{"type": "ping"}); err != nil {
					log.Printf("WebSocket ping error: %v", err)
					return
				}
			case <-timerStatusTicker.C:
				// Send timer status updates for UI
				timerManager := api.GetTimerManager()
				timerStatus := timerManager.GetTimerStatus()
				if err := wsManager.WriteJSON(conn, map[string]any{
					"type":         "timer-status",
					"timerStatus":  timerStatus,
					"timestamp":    time.Now().Unix(),
				}); err != nil {
					log.Printf("WebSocket timer status error: %v", err)
					return
				}
			}
		}
	})

	srv := &http.Server{
		Addr:              cfg.ListenAddr,
		Handler:           api.WithSecurityHeaders(mux),
		ReadHeaderTimeout: 5 * time.Second,
	}

	_, listenPort, _ := net.SplitHostPort(cfg.ListenAddr)
	if listenPort == "" {
		listenPort = "8080"
	}

	// Initialize debug logger and load preferences
	api.GetDebugLogger().UpdatePrefs()

	// Log app startup
	log.Printf("Homepage Dashboard v%s starting...", appversion)

	// Start timer manager
	log.Printf("Starting timer manager...")
	timerManager := api.GetTimerManager()
	go timerManager.Start()

	log.Printf("Dashboard starting...")
	log.Printf("  Listening on: %s", cfg.ListenAddr)

	ifaces, err := net.Interfaces()
	if err == nil {
		for _, iface := range ifaces {
			if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
				continue
			}
			addrs, err := iface.Addrs()
			if err != nil {
				continue
			}
			for _, addr := range addrs {
				var ip net.IP
				switch v := addr.(type) {
				case *net.IPNet:
					ip = v.IP
				case *net.IPAddr:
					ip = v.IP
				}
				if ip == nil || ip.IsLoopback() {
					continue
				}
				if ip.To4() != nil {
					log.Printf("  http://%s:%s", ip.String(), listenPort)
				}
			}
		}
	}
	log.Printf("  http://localhost:%s", listenPort)

	return srv.ListenAndServe()
}
