package ccxt

import (
	"os"
	"path/filepath"
	"strings"
)

// InitFileSystemAsync is a no-op: file io is synchronous in go, nothing to load before the first ReadFile call
func (this *BaseExchange) InitFileSystemAsync(args ...any) <-chan AsyncResult[any] {
	ch := make(chan AsyncResult[any], 1)
	ch <- AsyncResult[any]{Value: nil}
	close(ch)
	return ch
}

// ReadFile reads a file and returns its contents
func (this *BaseExchange) ReadFile(path any, args ...any) string {
	pathStr := derefScalar(path).(string)
	this.EnsureWhitelistedFile(pathStr)
	data, err := os.ReadFile(pathStr)
	if err != nil {
		return ""
	}
	return string(data)
}

// WriteFile writes data to a file
func (this *BaseExchange) WriteFile(path string, data string, args ...any) bool {
	this.EnsureWhitelistedFile(path)
	dir := filepath.Dir(path)
	if dir != "" && dir != "." {
		if err := os.MkdirAll(dir, 0755); err != nil {
			return false
		}
	}
	if err := os.WriteFile(path, []byte(data), 0644); err != nil {
		return false
	}
	return true
}

// ExistsFile checks if a file exists
func (this *BaseExchange) ExistsFile(path string) bool {
	this.EnsureWhitelistedFile(path)
	_, err := os.Stat(path)
	return err == nil
}

// EnsureWhitelistedFile ensures the file path is ccxt file, so users would be safeguarded
func (this *BaseExchange) EnsureWhitelistedFile(filePath string) {
	sanitized, err := filepath.Abs(filePath)
	if err != nil {
		panic("invalid file path: " + filePath)
	}
	exts := []string{"ccxtfile", "pem", "wasm"}
	for _, ext := range exts {
		if strings.HasSuffix(sanitized, "."+ext) {
			return
		}
	}
	panic("invalid file path: " + filePath + ", allowed extensions are: " + strings.Join(exts, " | "))
}

// GetTempDir returns the temporary directory
func (this *BaseExchange) GetTempDir() string {
	tmp, _ := filepath.Abs(os.TempDir())
	if !strings.HasSuffix(tmp, string(os.PathSeparator)) {
		tmp += string(os.PathSeparator)
	}
	return tmp
}
