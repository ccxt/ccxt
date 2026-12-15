package ccxt

import (
	"bytes"
	"testing"
)

func TestBinaryToBase64(t *testing.T) {
	exchange := &BaseExchange{}
	input := []byte{0, 1, 127, 128, 255}
	encoded := exchange.BinaryToBase64(input)
	if encoded != "AAF/gP8=" {
		t.Fatalf("BinaryToBase64 returned %q", encoded)
	}
	if decoded := exchange.Base64ToBinary(encoded); !bytes.Equal(decoded, input) {
		t.Fatalf("base64 round trip returned %x", decoded)
	}
}

func TestSolanaSigning(t *testing.T) {
	exchange := &BaseExchange{PrivateKey: "2ktgiq7GNkitdMWCLmUtZm4qM8UEWerKXcL4WtAaRfPP"}
	for input, expected := range map[string]int64{"00": 0, "ff": 255, "g1": -1, "f": -1, "": -1} {
		if got := exchange.ParseHexByte(input); got != expected {
			t.Errorf("ParseHexByte(%q) = %v, want %d", input, got, expected)
		}
	}
	messageSignature := exchange.SignSolanaMessage("Solana é 🚀")
	if messageSignature != "3qbZZFdCBkoiHi8Y6uRoPvW277Ms6gx45oMxuzRWmky6xkW1ZFMsAD6kz1xTGkqtHzT9Kg7w4Etr5UFMgPvtZbNv" {
		t.Errorf("unexpected message signature: %v", messageSignature)
	}
	transaction := "AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABzb2xhbmEtdGVzdC1tZXNzYWdlLWJ5dGVz"
	signed := exchange.SignSolanaTransaction(transaction)
	if signed != "AeQOxoQ7qKKNQMhzADeRKAseTYF6rrnGMKTq7GNawrSrD+2Sub6hegwDGW5Y4Qt+S1uVS4LpZplC3kfJtgjlMgBzb2xhbmEtdGVzdC1tZXNzYWdlLWJ5dGVz" {
		t.Errorf("unexpected signed transaction: %v", signed)
	}
}
