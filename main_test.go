package main

import (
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

// Until templates/*.css is deleted, both theme lists are in use and have to agree.
func TestThemesMatchTemplates(t *testing.T) {
	if err := loadTemplates(false); err != nil {
		t.Fatal(err)
	}
	themes, err := loadThemes()
	if err != nil {
		t.Fatal(err)
	}
	total := 0
	for _, info := range templatesMap {
		total += len(info.Schemes)
	}
	if len(themes) != total {
		t.Errorf("themes.json has %d themes, templates/*.css have %d", len(themes), total)
	}
	for _, theme := range themes {
		info, ok := templatesMap[theme.Template]
		if !ok {
			t.Errorf("no template %s", theme.Template)
			continue
		}
		scheme, ok := info.Schemes[theme.Scheme]
		if !ok {
			t.Errorf("no scheme %s", theme.Name())
			continue
		}
		if scheme.Display != theme.Display || scheme.Accent != theme.Accent || scheme.Border != theme.Border {
			t.Errorf("%s: themes.json has %+v, the template has %+v", theme.Name(), theme, scheme)
		}
	}
}
