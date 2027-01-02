package ccxt

import (
	"context"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func newTestExchange() *Exchange {
	ex := &Exchange{}
	ex.InitParent(map[string]any{}, ex.Describe(), ex)
	return ex
}

func dialLoopback(t *testing.T, addr string, skipOnErr bool, dial func(context.Context, string, string) (net.Conn, error)) net.Conn {
	t.Helper()
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		if skipOnErr {
			t.Skipf("listener %s not available: %v", addr, err)
		}
		t.Fatalf("listen: %v", err)
	}
	t.Cleanup(func() { ln.Close() })
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			c.Close()
		}
	}()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	conn, err := dial(ctx, "tcp", ln.Addr().String())
	if err != nil {
		t.Fatalf("failed to dial %s over tcp: %v", addr, err)
	}
	return conn
}

func TestDualStackHTTPClientTransport(t *testing.T) {
	ex := newTestExchange()
	if ex.httpClient == nil {
		t.Fatal("httpClient must be initialized")
	}
	if tr, ok := ex.httpClient.Transport.(*http.Transport); !ok || tr.DialContext == nil {
		t.Fatalf("expected *http.Transport with DialContext, got %T", ex.httpClient.Transport)
	}
}

func TestDualStackDialerFallbackDelay(t *testing.T) {
	if d := newDualStackDialer(); d.FallbackDelay != time.Nanosecond || d.FallbackDelay <= 0 {
		t.Fatalf("expected FallbackDelay == 1ns, got %v", d.FallbackDelay)
	}
}

func TestDualStackTransportDialsTCP(t *testing.T) {
	dialLoopback(t, "127.0.0.1:0", false, newDualStackTransport().DialContext).Close()
}

func TestDualStackTransportDialsIPv6Loopback(t *testing.T) {
	conn := dialLoopback(t, "[::1]:0", true, newDualStackTransport().DialContext)
	defer conn.Close()
	if _, ok := conn.LocalAddr().(*net.TCPAddr); !ok {
		t.Fatalf("expected TCP connection, got %T", conn.LocalAddr())
	}
}

func TestDualStackProxyTransports(t *testing.T) {
	ex := newTestExchange()
	for name, args := range map[string][3]any{
		"http":  {"http://127.0.0.1:8888", "", ""},
		"https": {"", "http://127.0.0.1:8888", ""},
	} {
		trAny, err := ex.SetProxyAgents(args[0], args[1], args[2])
		if err != nil {
			t.Fatalf("%s proxy: %v", name, err)
		}
		if tr, ok := trAny.(*http.Transport); !ok || tr.DialContext == nil || tr.Proxy == nil {
			t.Fatalf("%s proxy transport missing DialContext/Proxy: %T", name, trAny)
		}
	}
	trAny, err := ex.SetProxyAgents("", "", "socks5://127.0.0.1:1080")
	if err != nil {
		t.Fatalf("socks proxy: %v", err)
	}
	if socksTr, ok := trAny.(*http.Transport); !ok || (socksTr.Dial == nil && socksTr.DialContext == nil) {
		t.Fatalf("socks proxy transport must keep its SOCKS5 dialer: %T", trAny)
	}
}

func TestDualStackWSDialer(t *testing.T) {
	d := newWSDialer(nil)
	if d.NetDialContext == nil && d.NetDial == nil {
		t.Fatal("WS dialer must set NetDialContext/NetDial for dual-stack dialing")
	}
	dialLoopback(t, "127.0.0.1:0", false, d.NetDialContext).Close()
}

func TestDualStackNoSingleStackNetworks(t *testing.T) {
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatalf("glob: %v", err)
	}
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") {
			continue
		}
		data, err := os.ReadFile(f)
		if err != nil {
			t.Fatalf("read %s: %v", f, err)
		}
		for _, banned := range []string{`"tcp4"`, `"tcp6"`} {
			if strings.Contains(string(data), banned) {
				t.Errorf("%s uses single-stack network %s; dial with \"tcp\" for dual-stack", f, banned)
			}
		}
	}
}
