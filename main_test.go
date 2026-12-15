package main

import (
	"net/http"
	"net/http/httptest"
	"sort"
	"strings"
	"testing"
)

func TestThemesAreInBuiltCSS(t *testing.T) {
	themes, err := loadThemes()
	if err != nil {
		t.Fatal(err)
	}
	if len(themes) == 0 {
		t.Fatal("themes.json is empty")
	}
	css, err := staticFS.ReadFile("static/css/app.css")
	if err != nil {
		t.Fatal(err)
	}
	for _, theme := range themes {
		// The minifier drops the quotes around the attribute value.
		name := theme.Name()
		if !strings.Contains(string(css), "[data-theme="+name+"]") &&
			!strings.Contains(string(css), `[data-theme="`+name+`"]`) {
			t.Errorf("theme %s is in themes.json but not in app.css; run scripts/build-css.sh", name)
		}
	}
}

// Users have these saved in localStorage, synced to the backend and in exported configs.
var savedThemes = []string{
	"nordic-default", "nordic-dark", "modern-default",
	"minimal-default", "minimal-dark", "minimal-green", "minimal-orange",
	"matrix-default", "matrix-dark", "matrix-emerald", "matrix-neon", "matrix-terminal",
	"ocean-default", "ocean-cyan", "ocean-dark", "ocean-light", "ocean-teal",
	"forest-default", "forest-dark", "forest-emerald", "forest-light", "forest-moss",
	"bladerunner-default", "bladerunner-cyberpunk", "bladerunner-dark", "bladerunner-neon", "bladerunner-purple",
	"alien-default", "alien-amber", "alien-dark", "alien-industrial", "alien-rust",
	"youtube-default", "youtube-dark",
	"catppuccin-default", "catppuccin-frappe", "catppuccin-light", "catppuccin-macchiato",
}

func TestThemeList(t *testing.T) {
	themes, err := loadThemes()
	if err != nil {
		t.Fatal(err)
	}
	names := make(map[string]bool)
	pairs := make(map[string]bool)
	byTemplate := make(map[string][]string)
	for _, theme := range themes {
		if theme.Template == "" || theme.Scheme == "" || theme.Theme == "" || theme.Display == "" || theme.Accent == "" {
			t.Errorf("incomplete entry %+v", theme)
		}
		if names[theme.Theme] {
			t.Errorf("theme %s is listed twice", theme.Theme)
		}
		names[theme.Theme] = true
		pair := theme.Template + "-" + theme.Scheme
		if pairs[pair] {
			t.Errorf("template %s has scheme %s twice", theme.Template, theme.Scheme)
		}
		pairs[pair] = true
		if theme.Template != "daisyui" && theme.Theme != pair {
			t.Errorf("theme %s should be named %s", theme.Theme, pair)
		}
		byTemplate[theme.Template] = append(byTemplate[theme.Template], theme.Scheme)
	}
	for _, name := range savedThemes {
		if !pairs[name] {
			t.Errorf("saved theme %s is missing from themes.json", name)
		}
	}
	if themes[0].Theme != "nordic-default" {
		t.Errorf("the first theme is %s; the page falls back to nordic-default", themes[0].Theme)
	}
	// /api/schemes keeps the order it had: default first, then alphabetical.
	for template, schemes := range byTemplate {
		rest := schemes
		if len(schemes) > 0 && schemes[0] == "default" {
			rest = schemes[1:]
		}
		for _, scheme := range rest {
			if scheme == "default" {
				t.Errorf("%s: default is not the first scheme", template)
			}
		}
		if !sort.StringsAreSorted(rest) {
			t.Errorf("%s: schemes %v are not in order", template, schemes)
		}
	}
}

func TestSchemesAPI(t *testing.T) {
	if err := loadTemplates(false); err != nil {
		t.Fatal(err)
	}
	get := func(query string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		handleSchemes(rec, httptest.NewRequest(http.MethodGet, "/api/schemes"+query, nil))
		return rec
	}

	rec := get("?template=nordic")
	want := `[{"name":"default","display":"Default","accent":"#88C0D0","border":false},{"name":"dark","display":"Dark","accent":"#88C0D0","border":true}]` + "\n"
	if rec.Code != http.StatusOK || rec.Body.String() != want {
		t.Errorf("nordic: got %d %s", rec.Code, rec.Body.String())
	}
	rec = get("?template=daisyui")
	want = `[{"name":"dark","display":"Dark","accent":"#605DFF","border":false},{"name":"light","display":"Light","accent":"#422AD5","border":false}]` + "\n"
	if rec.Code != http.StatusOK || rec.Body.String() != want {
		t.Errorf("daisyui: got %d %s", rec.Code, rec.Body.String())
	}
	if rec := get(""); rec.Code != http.StatusBadRequest {
		t.Errorf("no template: got %d", rec.Code)
	}
	if rec := get("?template=bogus"); rec.Code != http.StatusNotFound {
		t.Errorf("unknown template: got %d", rec.Code)
	}
}

func TestIndexPage(t *testing.T) {
	if err := loadTemplates(false); err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	handleIndex("LAN Index")(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("got %d", rec.Code)
	}
	body := rec.Body.String()
	for _, want := range []string{
		`<option value="nordic">nordic</option>`,
		`<option value="daisyui">daisyUI</option>`,
		`{"t":"nordic","s":"default","n":"nordic-default"}`,
		`{"t":"daisyui","s":"light","n":"light"}`,
	} {
		if !strings.Contains(body, want) {
			t.Errorf("page is missing %s", want)
		}
	}
	if strings.Contains(body, "/api/theme") {
		t.Error("page still loads /api/theme")
	}
}
