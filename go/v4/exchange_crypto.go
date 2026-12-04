package ccxt

import (
	"crypto"
	"crypto/ecdsa"
	ed25 "crypto/ed25519"
	"crypto/hmac"
	md5Hash "crypto/md5"
	"crypto/rand"
	rsaHash "crypto/rsa"
	sha1Hash "crypto/sha1"
	sha256Hash "crypto/sha256"
	sha512Hash "crypto/sha512"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/pem"
	"fmt"
	"hash/crc32"
	"strings"

	"golang.org/x/crypto/sha3"
	// "golang.org/x/crypto/sha3"
)

func Sha1() string      { return "sha1" }
func sha1() string      { return "sha1" }
func Sha256() string    { return "sha256" }
func sha256() string    { return "sha256" }
func Sha384() string    { return "sha384" }
func sha384() string    { return "sha384" }
func Sha512() string    { return "sha512" }
func sha512() string    { return "sha512" }
func md5() string       { return "md5" }
func Ed25519() string   { return "ed25519" }
func ed25519() string   { return "ed25519" }
func Keccak() string    { return "keccak" }
func Secp256k1() string { return "secp256k1" }
func P256() string      { return "p256" }
func keccak() string    { return "keccak" }
func secp256k1() string { return "secp256k1" }
func (this *BaseExchange) Hmac(request2 any, secret2 any, algorithm2 func() string, args ...any) string {
	digest := GetArg(args, 0, "hex").(string)
	return Hmac(request2, secret2, algorithm2, digest)
}

func Hmac(request2 any, secret2 any, algorithm2 func() string, digest string) string {
	var request []byte
	switch v := request2.(type) {
	case string:
		request = []byte(v)
	case []byte:
		request = v
	}

	var secretBytes []byte
	switch v := secret2.(type) {
	case string:
		secretBytes = []byte(v)
	case []byte:
		secretBytes = v
	}

	algorithm := "md5"
	if algorithm2 != nil {
		algorithm = algorithm2()
	}

	var signature []byte
	switch algorithm {
	case "sha256":
		signature = signHMACSHA256(request, secretBytes)
	case "sha512":
		signature = signHMACSHA512(request, secretBytes)
	case "sha384":
		signature = signHMACSHA384(request, secretBytes)
	case "sha1":
		signature = signHMACSHA1(request, secretBytes)
	case "md5":
		signature = signHMACMD5(request, secretBytes)
	}

	if digest == "hex" {
		return hex.EncodeToString(signature)
	}
	return base64.StdEncoding.EncodeToString(signature)
}

func signHMACSHA256(data, secret []byte) []byte {
	h := hmac.New(sha256Hash.New, secret)
	h.Write([]byte(data))
	return h.Sum(nil)
}

func signHMACSHA512(data, secret []byte) []byte {
	h := hmac.New(sha512Hash.New, secret)
	h.Write([]byte(data))
	return h.Sum(nil)
}

func signHMACSHA384(data, secret []byte) []byte {
	h := hmac.New(sha512Hash.New384, secret)
	h.Write([]byte(data))
	return h.Sum(nil)
}

func signHMACSHA1(data, secret []byte) []byte {
	h := hmac.New(sha1Hash.New, secret)
	h.Write(data)
	return h.Sum(nil)
}

func signHMACMD5(data, secret []byte) []byte {
	h := hmac.New(md5Hash.New, secret)
	h.Write(data)
	return h.Sum(nil)
}

func (this *BaseExchange) Hash(request2 any, hash func() string, args ...any) any {
	digest2 := GetArg(args, 0, "hex")
	return Hash(request2, hash, digest2)
}

// HashString is Hash for a text digest ("hex" or "base64"), which is always a string
func (this *BaseExchange) HashString(request2 any, hash func() string, digest string) string {
	return hashDigestText(hashSignature(request2, hash), digest)
}

// HashBinary is Hash for a "binary" digest, which is always []byte
func (this *BaseExchange) HashBinary(request2 any, hash func() string) []byte {
	return hashSignature(request2, hash)
}

func Hash(request2 any, hash func() string, digest2 any) any {
	digest := "hex"
	if digest2 != nil {
		digest = derefScalar(digest2).(string)
	}
	signature := hashSignature(request2, hash)
	if digest == "binary" {
		return signature
	}
	return hashDigestText(signature, digest)
}

func hashDigestText(signature []byte, digest string) string {
	if digest == "hex" {
		return hex.EncodeToString(signature)
	}
	return base64.StdEncoding.EncodeToString(signature)
}

func hashSignature(request2 any, hash func() string) []byte {
	var request string
	switch v := request2.(type) {
	case string:
		request = v
	}

	algorithm := hash()

	var signature []byte
	switch algorithm {
	case "sha256":
		signature = signSHA256(request)
	case "sha512":
		signature = signSHA512(request)
	case "sha384":
		signature = signSHA384(request)
	case "sha1":
		signature = signSHA1(request)
	case "md5":
		signature = signMD5(request)
	case "keccak":
		signature = signKeccak(request2)
	case "sha3":
		signature = signKeccak(request)
	}
	return signature
}

func signSHA256(data string) []byte {
	h := sha256Hash.New()
	h.Write([]byte(data))
	return h.Sum(nil)
}

func signSHA512(data string) []byte {
	h := sha512Hash.New()
	h.Write([]byte(data))
	return h.Sum(nil)
}

func signSHA384(data string) []byte {
	h := sha512Hash.New384()
	h.Write([]byte(data))
	return h.Sum(nil)
}

func signSHA1(data string) []byte {
	h := sha1Hash.New()
	h.Write([]byte(data))
	return h.Sum(nil)
}

func signMD5(data string) []byte {
	h := md5Hash.New()
	h.Write([]byte(data))
	return h.Sum(nil)
}

func signKeccak(data any) []byte {
	var input []byte

	switch v := data.(type) {
	case string:
		input = []byte(v)
	case []byte:
		input = v
	default:
		return []byte{}
	}

	hash := sha3.NewLegacyKeccak256()
	hash.Write(input)
	return hash.Sum(nil)
}

func Jwt(data any, secret any, hash func() string, optionalArgs ...any) string {
	isRsa := GetArg(optionalArgs, 0, false).(bool)
	params := GetArg(optionalArgs, 1, map[string]any{}).(map[string]any)
	return JwtFull(data, secret, hash, isRsa, params)
}

func JwtFull(data any, secret any, hash func() string, isRsa bool, options map[string]any) string {
	if options == nil {
		options = make(map[string]any)
	}
	algorithm := hash()
	algPrefix := "HS"
	if isRsa {
		algPrefix = "RS"
	}
	alg := algPrefix + strings.ToUpper(algorithm[3:])
	if algOpt, ok := options["alg"]; ok {
		alg = derefScalar(algOpt).(string)
	}
	header := map[string]any{
		"alg": alg,
		"typ": "JWT",
	}
	for k, v := range options {
		header[k] = v
	}

	if iat, ok := header["iat"]; ok {
		if dataMap, ok := data.(map[string]any); ok {
			dataMap["iat"] = iat
		}
		delete(header, "iat")
	}

	encodedHeader := base64.RawURLEncoding.EncodeToString([]byte(Json(header)))
	encodedData := base64.RawURLEncoding.EncodeToString([]byte(Json(data)))
	token := encodedHeader + "." + encodedData

	var signature string
	if isRsa {
		signature = Rsa(token, secret, hash)
	} else if alg[:2] == "ES" {
		ec := Ecdsa(token, secret, P256, hash)
		r := derefScalar(ec["r"]).(string)
		s := derefScalar(ec["s"]).(string)
		converted, _ := convertHexStringToByteArray(r + s)
		signature = Base64urlencode(converted)
	} else if alg[:2] == "Ed" {
		signature = Eddsa(token, secret, "ed25519")
	} else {
		signature = base64.RawURLEncoding.EncodeToString(signHMACSHA256([]byte(token), []byte(derefScalar(secret).(string))))
	}
	// dirty quicky
	signature = strings.Replace(signature, "+", "-", -1)
	signature = strings.Replace(signature, "/", "_", -1)
	signature = strings.TrimRight(signature, "==")
	return token + "." + signature
}

func Rsa(data2 any, privateKey2 any, algorithm2 func() string, optionalArgs ...any) string {
	data := derefScalar(data2).(string)
	publicKey := derefScalar(privateKey2).(string)
	// hashAlgorithm := hashAlgorithm2.(string)
	hashAlgorithm := algorithm2()
	paddingMode := "pkcs1"
	if len(optionalArgs) > 0 && optionalArgs[0] != nil {
		paddingMode = derefScalar(optionalArgs[0]).(string)
	}
	// Remove PEM headers
	// pkParts := strings.Split(publicKey, "\n")
	// pkParts = pkParts[1 : len(pkParts)-1]
	// newPk := strings.Join(pkParts, "")

	// Decode base64 public key
	// privateKey, err := base64.StdEncoding.DecodeString(newPk)
	// if err != nil {
	// 	panic(err)
	// }
	// Parse the private key (PKCS#1 "RSA PRIVATE KEY" or PKCS#8 "PRIVATE KEY", like node's crypto)
	parsedKey := parseRsaPrivateKeyPem(publicKey, "rsa()")
	var err error

	// Hash the data
	var hashedData []byte
	var hash crypto.Hash

	switch hashAlgorithm {
	case "sha1":
		hash = crypto.SHA1
		h := sha1Hash.New()
		h.Write([]byte(data))
		hashedData = h.Sum(nil)
	case "sha256":
		hash = crypto.SHA256
		h := sha256Hash.New()
		h.Write([]byte(data))
		hashedData = h.Sum(nil)
	case "sha384":
		hash = crypto.SHA384
		h := sha512Hash.New384()
		h.Write([]byte(data))
		hashedData = h.Sum(nil)
	case "sha512":
		hash = crypto.SHA512
		h := sha512Hash.New()
		h.Write([]byte(data))
		hashedData = h.Sum(nil)
	case "md5":
		hash = crypto.MD5
		h := md5Hash.New()
		h.Write([]byte(data))
		hashedData = h.Sum(nil)
	default:
		return ""
	}

	// Sign the data (PSS with salt = hash length, or PKCS#1 v1.5 by default)
	var signData []byte
	if paddingMode == "pss" {
		signData, err = rsaHash.SignPSS(rand.Reader, parsedKey, hash, hashedData, &rsaHash.PSSOptions{SaltLength: rsaHash.PSSSaltLengthEqualsHash, Hash: hash})
	} else {
		signData, err = rsaHash.SignPKCS1v15(rand.Reader, parsedKey, hash, hashedData)
	}
	if err != nil {
		return ""
	}

	// Return base64 encoded signature
	return base64.StdEncoding.EncodeToString(signData)
}

func Eddsa(data2 any, secret any, curve any) string {
	// it should use ed25519 and return a base64 string
	data := derefScalar(data2).(string)
	secretsBytes := []uint8{}
	if s, ok := secret.([]uint8); ok {
		secretsBytes = s
	} else if s, ok := secret.(string); ok {
		// mirror the js eddsa: a PEM-armored pkcs8 key carries the 32-byte
		// seed in its trailing bytes; any other string is a raw seed
		if strings.Contains(s, "-----BEGIN") {
			cleaned := ""
			lines := strings.Split(s, "\n")
			for _, line := range lines {
				trimmed := strings.TrimSpace(line)
				if trimmed == "" || strings.HasPrefix(trimmed, "-----") {
					continue
				}
				cleaned += trimmed
			}
			der, err := base64.StdEncoding.DecodeString(cleaned)
			if err != nil {
				panic("invalid pem ed25519 secret: " + err.Error())
			}
			if len(der) < 32 {
				panic("invalid pem ed25519 secret: der too short")
			}
			secretsBytes = der[len(der)-32:]
		} else {
			secretsBytes = []uint8(s)
		}
	} else {
		bytes, err := interfacesToBytes(secret.([]any))
		if err != nil {
			panic(err)
		}
		secretsBytes = bytes
	}

	if len(secretsBytes) == 0 {
		return ""
	}

	key := ed25.NewKeyFromSeed(secretsBytes)
	if key == nil {
		panic("invalid ed25519 secret")
	}
	signature := ed25.Sign(key, []byte(data))
	if signature == nil {
		return ""
	}
	base64Str := base64.StdEncoding.EncodeToString(signature)
	return base64Str
}

// func Ecdsa(request any, secret any, alg any, hash any) string {
// 	return "" // to do
// }

func interfacesToBytes(input []any) ([]uint8, error) {
	result := make([]uint8, len(input))
	for i, v := range input {
		b, ok := v.(uint8) // type assertion
		if !ok {
			return nil, fmt.Errorf("element at index %d is not uint8 (got %T)", i, v)
		}
		result[i] = b
	}
	return result, nil
}

// Helper function to convert a string hex to byte array
func hexToBytes(hexStr string) ([]byte, bool) {
	bytes, err := hex.DecodeString(hexStr)
	if err != nil {
		return nil, false
	}
	return bytes, true
}

// Helper function to convert byte array to hex string
func toHex(bytes []byte) string {
	return hex.EncodeToString(bytes)
}

func Ecdsa(request any, secret any, curveFunc func() string, hashFunc func() string) map[string]any {
	// Initialize return structure
	result := map[string]any{
		"r": "",
		"s": "",
		"v": 0,
	}

	// Determine the curve
	curveName := "secp256k1"
	if curveFunc != nil {
		curveName = curveFunc()
	}
	if curveName != "secp256k1" && curveName != "p256" {
		return result
	}

	// Hash the message if needed
	var messageHash []byte
	requestStr, ok := request.(string)
	if !ok {
		return result
	}

	if hashFunc != nil {
		hashName := hashFunc()
		if hashName == "sha256" {
			h := sha256Hash.New()
			h.Write([]byte(requestStr))
			messageHash = h.Sum(nil)
		} else {
			return result
		}
	} else {
		messageHash, ok = hexToBytes(requestStr)
		if !ok {
			return result
		}
	}

	// Convert secret key to bytes
	secretStr, ok := secret.(string)
	if !ok {
		return result
	}

	// if strings.HasPrefix(secretStr, "-----BEGIN EC PRIVATE KEY-----") {
	// 	block, _ := pem.Decode([]byte(secretStr))
	// 	if block == nil || block.Type != "EC PRIVATE KEY" {
	// 		panic("failed to decode PEM block containing EC private key")
	// 	}

	// 	// Step 2: Parse EC private key
	// 	key, err := x509.ParseECPrivateKey(block.Bytes)
	// 	if err != nil {
	// 		panic(err)
	// 	}

	// 	hexKey := hex.EncodeToString(key.D.Bytes())
	// 	secretStr = strings.ToLower(hexKey)
	// }

	// Sign the message depending on the curve
	var signature []byte
	var recoveryId int
	success := false
	if curveName == "secp256k1" {
		secretKeyBytes, ok := hexToBytes(secretStr)
		if !ok {
			return result
		}
		signature, recoveryId, success = signSecp256k1(messageHash, secretKeyBytes)
	} else {
		signature, recoveryId, success = signP256(messageHash, []byte(secretStr))

	}
	if !success {
		return result
	}

	// Extract r and s components
	rBytes := signature[:32]
	sBytes := signature[32:]

	rHex := toHex(rBytes)
	sHex := toHex(sBytes)

	// Update the result map with signature components
	result["r"] = rHex
	result["s"] = sHex
	result["v"] = recoveryId

	return result
}

// DecryptPrivateKey: RSA PKCS#1 v1.5 decryption of a base64-encoded ciphertext with a PEM RSA private key
// (PKCS#1 or PKCS#8), same as node's crypto.privateDecrypt({ key, padding: RSA_PKCS1_PADDING }, base64.decode(secret))
func (this *BaseExchange) DecryptPrivateKey(encryptionPrivKey any, encryptionSecret any) []byte {
	key := parseRsaPrivateKeyPem(derefScalar(encryptionPrivKey).(string), "decryptPrivateKey()")
	cipherText, err := base64.StdEncoding.DecodeString(derefScalar(encryptionSecret).(string))
	if err != nil {
		panic(err)
	}
	plain, err := rsaHash.DecryptPKCS1v15(rand.Reader, key, cipherText)
	if err != nil {
		panic(err)
	}
	return plain
}

// parseRsaPrivateKeyPem reads an RSA private key from a PEM string in PKCS#1
// ("RSA PRIVATE KEY") or PKCS#8 ("PRIVATE KEY") form
func parseRsaPrivateKeyPem(pemKey string, caller string) *rsaHash.PrivateKey {
	block, _ := pem.Decode([]byte(pemKey))
	if block == nil {
		panic(ExchangeError(caller + " could not read a PEM block from the private key"))
	}
	if parsed, err := x509.ParsePKCS1PrivateKey(block.Bytes); err == nil {
		return parsed
	}
	parsed8, err8 := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err8 != nil {
		panic(ExchangeError(caller + " could not parse the RSA private key: " + err8.Error()))
	}
	rsaKey, ok := parsed8.(*rsaHash.PrivateKey)
	if !ok {
		panic(ExchangeError(caller + " the PEM does not contain an RSA private key"))
	}
	return rsaKey
}

func parseECPrivateKey(pemPriv []byte) *ecdsa.PrivateKey {
	block, _ := pem.Decode(pemPriv)
	if block == nil {
		return nil
	}
	switch block.Type {
	case "EC PRIVATE KEY":
		p, err := x509.ParseECPrivateKey(block.Bytes)
		if err != nil {
			return nil
		}
		return p
	case "PRIVATE KEY": // PKCS#8
		k, err := x509.ParsePKCS8PrivateKey(block.Bytes)
		if err != nil {
			return nil
		}
		pk, ok := k.(*ecdsa.PrivateKey)
		if !ok {
			return nil
		}
		return pk
	default:
		// (Encrypted keys like "ENCRYPTED PRIVATE KEY" aren’t handled here.)
		return nil
	}
}

func signP256(message, seckey []byte) ([]byte, int, bool) {

	priv := parseECPrivateKey(seckey)

	ri, si, err := ecdsa.Sign(rand.Reader, priv, message)
	if err != nil {
		return nil, 0, false
	}

	r := ri.FillBytes(make([]byte, 32))
	s := si.FillBytes(make([]byte, 32))
	raw := append(r, s...)

	return raw, 0, true
}

func Crc32(str string, signed2 ...bool) int64 {
	signed := false
	if len(signed2) > 0 {
		signed = signed2[0]
	}

	// Compute the CRC32 checksum using IEEE polynomial
	crc := crc32.ChecksumIEEE([]byte(str))

	if signed {
		// Convert unsigned CRC32 to signed 32-bit integer
		return int64(int32(crc))
	}

	// Return unsigned 32-bit integer as int64
	return int64(crc)
}
