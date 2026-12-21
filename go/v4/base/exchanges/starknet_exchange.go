package exchanges

// Hand-written Starknet primitives. These replace the NethermindEth/starknet.go
// re-export shim (curve.Sign / curve.PoseidonArray / utils.GetSelectorFromName)
// with direct calls to the modules that shim itself delegates to, both of which
// are already in the dependency graph via juno:
//   - github.com/consensys/gnark-crypto/ecc/stark-curve/ecdsa  (signing)
//   - github.com/NethermindEth/juno/core/crypto               (poseidon)
//   - golang.org/x/crypto/sha3                                (keccak selector)

import (
	"errors"
	"math/big"
	"strings"

	junocrypto "github.com/NethermindEth/juno/core/crypto"
	starkfelt "github.com/NethermindEth/juno/core/felt"
	starkcurve "github.com/consensys/gnark-crypto/ecc/stark-curve"
	starkecdsa "github.com/consensys/gnark-crypto/ecc/stark-curve/ecdsa"
	"golang.org/x/crypto/sha3"
)

func derefStarknetScalar(v any) any {
	switch p := v.(type) {
	case *string:
		if p == nil {
			return nil
		}
		return *p
	case *int:
		if p == nil {
			return nil
		}
		return *p
	case *int8:
		if p == nil {
			return nil
		}
		return *p
	case *int16:
		if p == nil {
			return nil
		}
		return *p
	case *int32:
		if p == nil {
			return nil
		}
		return *p
	case *int64:
		if p == nil {
			return nil
		}
		return *p
	case *uint:
		if p == nil {
			return nil
		}
		return *p
	case *uint8:
		if p == nil {
			return nil
		}
		return *p
	case *uint16:
		if p == nil {
			return nil
		}
		return *p
	case *uint32:
		if p == nil {
			return nil
		}
		return *p
	case *uint64:
		if p == nil {
			return nil
		}
		return *p
	case *float32:
		if p == nil {
			return nil
		}
		return *p
	case *float64:
		if p == nil {
			return nil
		}
		return *p
	case *bool:
		if p == nil {
			return nil
		}
		return *p
	case *any:
		if p == nil {
			return nil
		}
		return derefStarknetScalar(*p)
	}
	return v
}

// ParseStarknetBigInt parses a decimal/hex string, integer, float, or *big.Int
// (including pointer-wrapped scalars) into a *big.Int.
func ParseStarknetBigInt(value any) *big.Int {
	switch v := derefStarknetScalar(value).(type) {
	case nil:
		return nil
	case *big.Int:
		if v == nil {
			return nil
		}
		return new(big.Int).Set(v)
	case big.Int:
		return new(big.Int).Set(&v)
	case string:
		text := strings.TrimSpace(v)
		if text == "" {
			return nil
		}
		base := 10
		if strings.HasPrefix(text, "0x") || strings.HasPrefix(text, "0X") {
			base = 16
			text = text[2:]
		}
		result := new(big.Int)
		if _, ok := result.SetString(text, base); ok {
			return result
		}
	case int:
		return big.NewInt(int64(v))
	case int8:
		return big.NewInt(int64(v))
	case int16:
		return big.NewInt(int64(v))
	case int32:
		return big.NewInt(int64(v))
	case int64:
		return big.NewInt(v)
	case uint:
		return new(big.Int).SetUint64(uint64(v))
	case uint8:
		return new(big.Int).SetUint64(uint64(v))
	case uint16:
		return new(big.Int).SetUint64(uint64(v))
	case uint32:
		return new(big.Int).SetUint64(uint64(v))
	case uint64:
		return new(big.Int).SetUint64(v)
	case float32:
		return big.NewInt(int64(v))
	case float64:
		return big.NewInt(int64(v))
	}
	return nil
}

// StarknetSign signs msgHash with privKey on the STARK curve and returns (r, s).
// Mirrors starknet.go curve.Sign: derive the public point, marshal
// [compressed pub || 32-byte scalar] into a gnark PrivateKey, then SignForRecover.
func StarknetSign(msgHash, privKey *big.Int) (r, s *big.Int, err error) {
	if privKey == nil || msgHash == nil {
		return nil, nil, errors.New("starknetSign: nil input")
	}
	if privKey.Sign() <= 0 || privKey.BitLen() > 256 {
		return nil, nil, errors.New("starknetSign: private key out of range")
	}
	var pub starkcurve.G1Affine
	pub.ScalarMultiplicationBase(privKey)
	pubBytes := pub.Bytes()

	var scalar [32]byte
	privKey.FillBytes(scalar[:])

	var key starkecdsa.PrivateKey
	if _, err = key.SetBytes(append(pubBytes[:], scalar[:]...)); err != nil {
		return nil, nil, err
	}
	_, r, s, err = key.SignForRecover(msgHash.Bytes(), nil)
	return r, s, err
}

// StarknetPoseidonArray is the poseidon hash of a felt array (poseidon_hash_many).
func StarknetPoseidonArray(felts ...*starkfelt.Felt) *starkfelt.Felt {
	return junocrypto.PoseidonArray(felts...)
}

// StarknetComputePoseidonHashOnElements computes the poseidon hash of a slice
// of felt-compatible values and returns its decimal string representation.
func StarknetComputePoseidonHashOnElements(values []any) (string, error) {
	if values == nil {
		return "", errors.New("extendedStarknetComputePoseidonHashOnElements() requires an array")
	}
	felts := make([]*starkfelt.Felt, 0, len(values))
	for _, value := range values {
		bigValue := ParseStarknetBigInt(value)
		if bigValue == nil {
			return "", errors.New("extendedStarknetComputePoseidonHashOnElements() invalid felt value")
		}
		felts = append(felts, new(starkfelt.Felt).SetBigInt(bigValue))
	}
	hash := StarknetPoseidonArray(felts...)
	return hash.BigInt(new(big.Int)).String(), nil
}

// StarknetGetSelectorFromName computes the Starknet function selector:
// keccak256(name) masked to its low 250 bits (sn_keccak).
func StarknetGetSelectorFromName(name string) *big.Int {
	h := sha3.NewLegacyKeccak256()
	h.Write([]byte(name))
	digest := h.Sum(nil)
	digest[0] &= 0x03 // keep 250 bits: clear the top 6 bits of the 256-bit hash
	return new(big.Int).SetBytes(digest)
}
