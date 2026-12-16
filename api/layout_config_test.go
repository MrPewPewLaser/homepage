package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

// syncLayout posts a layoutConfig to the storage sync handler and returns the decoded response.
func syncLayout(t *testing.T, value string, version int64) map[string]interface{} {
	t.Helper()
	body := fmt.Sprintf(`{"key":"layoutConfig","value":%s,"version":%d}`, value, version)
	rec := httptest.NewRecorder()
	(&Handler{}).HandleStorageSync(rec, httptest.NewRequest(http.MethodPost, "/api/storage/sync", strings.NewReader(body)))
	var resp map[string]interface{}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("bad response %q: %v", rec.Body.String(), err)
	}
	return resp
}

func TestStorageSyncKeepsModulesLayout(t *testing.T) {
	globalStorage.Delete("layoutConfig")
	defer globalStorage.Delete("layoutConfig")

	value := `{"maxWidth":80,"columns":3,"modules":[{"id":"status","span":1},{"id":"links","span":2}],` +
		`"mode":"grid","grid":{"status":{"x":0,"y":0,"w":4,"h":7},"links":{"x":4,"y":0,"w":8,"h":7}}}`
	resp := syncLayout(t, value, 5)
	if resp["success"] != true {
		t.Fatalf("sync rejected: %v", resp)
	}
	item, ok := globalStorage.Get("layoutConfig")
	if !ok {
		t.Fatal("layoutConfig not stored")
	}
	var want interface{}
	if err := json.Unmarshal([]byte(value), &want); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(item.Value, want) {
		t.Errorf("stored value changed:\n got %v\nwant %v", item.Value, want)
	}
}

func TestStorageSyncRejectsBrokenModulesLayout(t *testing.T) {
	globalStorage.Delete("layoutConfig")
	defer globalStorage.Delete("layoutConfig")

	for name, value := range map[string]string{
		"modules not a list": `{"maxWidth":80,"modules":{}}`,
		"module without id":  `{"maxWidth":80,"modules":[{"span":1}]}`,
		"maxWidth too big":   `{"maxWidth":120,"modules":[]}`,
		"unknown mode":       `{"modules":[],"mode":"masonry"}`,
		"grid not an object": `{"modules":[],"grid":[]}`,
		"grid place no h":    `{"modules":[],"grid":{"a":{"x":0,"y":0,"w":4}}}`,
	} {
		resp := syncLayout(t, value, 1)
		if resp["valid"] != false {
			t.Errorf("%s: accepted: %v", name, resp)
		}
	}
	if _, ok := globalStorage.Get("layoutConfig"); ok {
		t.Error("a broken layout was stored")
	}
}

func TestStorageSyncStillValidatesRowsLayout(t *testing.T) {
	globalStorage.Delete("layoutConfig")
	defer globalStorage.Delete("layoutConfig")

	if resp := syncLayout(t, `{"maxWidth":80,"rows":[]}`, 1); resp["valid"] != false {
		t.Errorf("empty rows layout accepted: %v", resp)
	}
	if resp := syncLayout(t, `{"maxWidth":80,"rows":[{"cols":2,"modules":["status",null]}]}`, 2); resp["success"] != true {
		t.Errorf("rows layout rejected: %v", resp)
	}
}
