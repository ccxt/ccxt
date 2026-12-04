use base64::{engine::general_purpose::STANDARD, Engine as _};
use ccxt_common::{runtime, Value};
use rsa::pkcs1::{DecodeRsaPrivateKey, EncodeRsaPrivateKey, EncodeRsaPublicKey};
use rsa::pkcs1v15::{Signature, VerifyingKey};
use rsa::pkcs8::{EncodePrivateKey, LineEnding};
use rsa::signature::Verifier;
use rsa::{BigUint, RsaPrivateKey};

// Public test-only key and SHA-256 vector from
// python/ccxt/test/base/test_cryptography.py. Never use this key for credentials.
const PKCS1_KEY: &str = "-----BEGIN RSA PRIVATE KEY-----
MIIEpAIBAAKCAQEAqUtXQXv2uSm9zPvdJTRpu5/65rBjAoHmIiowAs+u7fY0QP9O
+T8CZRQjvZrfPomBiccjCxDo8mm7GkmL67rs9s7VOMQFvpTTtMBeglNSEbXJ3wTt
7WM5gD3ZAbhfGtwWdGpcOMX0hV5/d/fiw1zQk0+AooayTryZ7HV+DQcD1sGTYYir
LePUGkKV2NCvKtGOQfRAtuo0ccigMxMvEhWuExCc9Fhd077OpXMc0n7OiFqA2JWN
jlocM9S71Srvw/lDos8a7lGaFUV8gP1CsQY/4qTju6hhsRd4lFujVr5J9FqmDbnv
wQ79SSu6+lT0+ToFdDHiYOorBK2ESFR7EzlyLwIDAQABAoIBAEobQMbZjNbg/sSM
O/HdT6tiDGKPM8gVNLgf34RbhSeFbrpFCDzy6Al3F24YLUEi0CGPmjdt34q93blU
GHvIB5LCV3PR2vHiFAo7ayOBdZtrCEMn1T7lAHaynBu0qW0IiovLQzNW9AKtqv7I
8+qw5lyVoKmEbOkqhfaMN/Fb8MJAo3yEVyhyp4EjtFhqDQ9DuHEjp1jGthnMgm+4
qFyELf0DXZSAN+R9IGDqWPyo78lOcPW4pgeLuoLQ6Nn/2JAEGHFt1a7zMEw5yYbR
XB89Bh0dheSmopBN6Heay4YuhnNKua37OlL1/nhKpLGUNE3z/UOXeiUiMeE1C2i+
GjK+xgECgYEA4XH63rJ3VYDHHWUGlWffFWkEpgR4BDEkZ8MyVYQoUjQA2TpCvQ2+
bR7aAIGXhBnRTrIBNu9m4+am0aUfi1hVmVHqt1b2vFgEb9uKuO4U62tCFpeji+Rz
8C8QJyu5v5OUWdQZ4EA0d7ljeoTl50g8tpcGsDhnImLt+/jvJuFt8dECgYEAwD0n
rhlkEjKVHxu1xwKeczxYCqqcUV9Quq8HnPh4VJQ77ljfZ57V7sAKrFDi5XfVD9jS
oJPwxjw6za134VobhdvCM6WNs6AJmbR8E/b5kDMbGaZn27vt+/8JfnGaWBqpDi6W
a5xoJOqmcMBQBK1YleZDoY4PLbk+onVKLMfGI/8CgYEAkyUIv8euGdGWpHnm5SdJ
tLi5vv4Vs267uzntJWG/y3+DukTLgIdy7dgAI+pxkVgkg/+syUVSW5eU9CqZPyLl
o8+Sqh2Jp36vTq71iSRj5RA5r3ND3K+8eFzPZzGj6AWUA1lrljFxzV7kLfiF8gH1
FpvWUrhNoGT/vcFJno/uabECgYAecRC5hxfLserfVDoC261PvjyK492BHUDhbxob
h1U2v4qGAdjOxd5Gwm5uPxjPEZzRt5oTB5pXKe5953xWWTiGh/hGyW6ZBTy/9E65
sqBub0lZVHqZ1zamcwqD1WWFkiM3NbVoMQpk3iuhKzMAqpqekiofiSlqKi16+GvY
j4IW7QKBgQCrIUckPZ6IY3ERIN1IL4TIcK2gOJcznp7fLWpC+sv35ya3OhtDXKFt
GjIHmwLuiUNc0iPzA9Rw89W0zIkKWmWcxM88/ithdxh3MEeNDUGSnd4hQ9SECwxB
Wem3eBT7I4VtFYoaTE3/bX1SKfgBdTzIRqWKSDpgBNZg/P2Tc+s11g==
-----END RSA PRIVATE KEY-----";

// All three vectors were independently checked with OpenSSL dgst using the
// public fixture above and the UTF-8 message "hello" (no trailing newline).
const VECTORS: [(&str, &str); 3] = [
    ("sha256", "PqHotvSEBvM/AejnMOWBXUcOf3uHtcGu2zAYdlYdnlNSSQ80Uq4lcyAEstnZ2AnQJ9l5TCC53uoRZ26GQ47zlACgqtYglmPhQKLvQ5fldRzeBauYhGgM2C0mUuUGxh074fNGbK+bgmwEmDMIrnSPtXwiCqTAHh+8VEnC7us3t09D61y298dPBJYEBNN3dFZT0w0pCIQg3j3DSiFJOCfywmOKyXqS1pvmk6A38DVclQZORQ5WZXp2yvSKRLjxpzjxDl76h1GfbBl7sMLEFMyzk0wyIhIz8ZELMibYn036G4X1IcSlDcimthEkIbn2QjM0ntyYDZIS4QnsMBjvkV2UHw=="),
    ("sha384", "jQVg0NssLPLK77Uvd7Q8dj5abRSycJTOK+Q4uYsWVyCK5itUg+F2S5pMWm9kI6xtjgNrsYHoHT+QD1kfU22kw9qIuIe6mWDkfS7PPkrOgKgfCjwzK3DlKc0hVvLwx7ZMqYdV/niZug+F/0OtYplPP1AQmd8JvB0syyi/3uV1MWRnfiUoplbyvcw53YnEnriVCzlNMyCUchOLn5NsCTFpUNtb83KkebEkJeRG2KK6CIXFdjZkMVlRvKerapSKpC6rXXrX/mjUpTPVDeeFWHyVxIgNnC9leZhrA4rjldW/9HVixsg1MQbVVWCwxsx5NTOppv0TyOgwRyLmS6I/wPdTsA=="),
    ("sha512", "ZJewNdzDeC7+/ehQJ7M0bAiP0YZj/6tOiAoVFkEUDMBz3YxV28DiA7sre0z2L5pRoKXqlmNGFrw0/ZXDdesv2gTaczOE3C/mrVxfN5jZHgbtL8h9O5ydfQfMcmO7YH5410XRe2Sv0amCr/oqLPpHyJ4xH1iNGhjiXzMU81aX1XGac9nOY3b9WvoMp+x/5sEQvmT9WTVBMkX8eLeCZvWowQQ7MA6l1SScNXzOTOJuUSm8O9DwU8Dt6r59BnYR8CM3BWRqxCsZxuxjBdws76tLk7WANUe5Zn0DgjLpcN83BJlog2PuIP2nfeGnQABrZzkM3mv3O8LL779LYxVq1KpHMg=="),
];

fn assert_error(message: Value, key: Value, hash: Value, kind: &str, detail: &str) {
    let error = runtime::catch_typed(|| runtime::rsa(message, key, hash))
        .expect_err("RSA must fail explicitly instead of returning an empty signature");
    assert_eq!(error.kind, kind);
    assert!(error.message.starts_with("rsa: "), "{error}");
    assert!(error.message.contains(detail), "{error}");
    assert!(
        !error.message.contains("BEGIN"),
        "must not expose PEM material"
    );
    assert!(
        !error.message.contains("MIIEpA"),
        "must not expose key bytes"
    );
}

#[test]
fn rsa_pkcs1_and_pkcs8_match_independent_vectors_for_all_supported_hashes() {
    let key = RsaPrivateKey::from_pkcs1_pem(PKCS1_KEY).unwrap();
    let pkcs8 = key.to_pkcs8_pem(LineEnding::LF).unwrap();
    for pem in [PKCS1_KEY, pkcs8.as_str()] {
        for (hash, expected) in VECTORS {
            for key in [Value::from(pem), runtime::encode(Value::from(pem))] {
                let signature = runtime::rsa(Value::from("hello"), key, Value::from(hash));
                assert_eq!(signature, expected, "{hash}");
                assert_eq!(STANDARD.decode(signature).unwrap().len(), 256);
            }
        }
    }
}

#[test]
fn rsa_null_hash_defaults_to_sha256_and_pem_whitespace_is_accepted() {
    let key = RsaPrivateKey::from_pkcs1_pem(PKCS1_KEY).unwrap();
    let pkcs8 = key.to_pkcs8_pem(LineEnding::LF).unwrap();
    for pem in [PKCS1_KEY, pkcs8.as_str()] {
        let pem = format!(" \n{}\n\t", pem.replace('\n', "\r\n"));
        assert_eq!(
            runtime::rsa(Value::from("hello"), Value::from(pem), Value::Null),
            VECTORS[0].1,
        );
    }
}

#[test]
fn rsa_preserves_utf8_binary_and_empty_messages() {
    let key = RsaPrivateKey::from_pkcs1_pem(PKCS1_KEY).unwrap();
    let verifier = VerifyingKey::<sha2::Sha256>::new(key.to_public_key());
    for message in ["", "\u{4f60}\u{597d}\0\n"] {
        let signature = runtime::rsa(
            Value::from(message),
            Value::from(PKCS1_KEY),
            Value::from("sha256"),
        );
        assert_eq!(
            signature,
            runtime::rsa(
                runtime::encode(Value::from(message)),
                runtime::encode(Value::from(PKCS1_KEY)),
                Value::from("sha256"),
            )
        );
        let signature =
            Signature::try_from(STANDARD.decode(signature).unwrap().as_slice()).unwrap();
        verifier.verify(message.as_bytes(), &signature).unwrap();
        assert!(verifier.verify(b"different message", &signature).is_err());
    }
    let message = [0, 128, 255];
    let signature = runtime::rsa(
        Value::Array(message.iter().map(|b| Value::Int(*b as i64)).collect()),
        Value::from(PKCS1_KEY),
        Value::from("sha256"),
    );
    let signature = Signature::try_from(STANDARD.decode(signature).unwrap().as_slice()).unwrap();
    verifier.verify(&message, &signature).unwrap();
}

#[test]
fn rsa_unsupported_hashes_never_fall_back_to_sha256() {
    for hash in [
        Value::from("sha1"),
        Value::from("md5"),
        Value::from("SHA256"),
        Value::from(""),
        Value::Int(256),
        Value::Bool(false),
    ] {
        assert_error(
            Value::from("hello"),
            Value::from(PKCS1_KEY),
            hash,
            "NotSupported",
            "supported hashes are sha256, sha384 and sha512",
        );
    }
}

#[test]
fn rsa_invalid_and_unsupported_keys_fail_without_exposing_key_material() {
    let key = RsaPrivateKey::from_pkcs1_pem(PKCS1_KEY).unwrap();
    let public = key.to_public_key().to_pkcs1_pem(LineEnding::LF).unwrap();
    let non_rsa_pkcs8 = "-----BEGIN PRIVATE KEY-----\nMC4CAQAwBQYDK2VwBCIEIAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEB\n-----END PRIVATE KEY-----";
    let encrypted =
        "-----BEGIN ENCRYPTED PRIVATE KEY-----\nAAAA\n-----END ENCRYPTED PRIVATE KEY-----";
    for pem in [
        "",
        "not a PEM private key",
        public.as_str(),
        non_rsa_pkcs8,
        encrypted,
    ] {
        assert_error(
            Value::from("hello"),
            Value::from(pem),
            Value::from("sha256"),
            "BadRequest",
            "expected unencrypted RSA PKCS#1 or PKCS#8 PEM",
        );
    }
    for pem in [
        PKCS1_KEY.to_owned(),
        key.to_pkcs8_pem(LineEnding::LF).unwrap().to_string(),
    ] {
        let malformed = pem.replacen("\nM", "\n!", 1);
        assert_error(
            Value::from("hello"),
            Value::from(malformed),
            Value::from("sha256"),
            "BadRequest",
            "expected unencrypted RSA PKCS#1 or PKCS#8 PEM",
        );
        let truncated = pem.lines().take(3).collect::<Vec<_>>().join("\n");
        assert_error(
            Value::from("hello"),
            Value::from(truncated),
            Value::from("sha256"),
            "BadRequest",
            "expected unencrypted RSA PKCS#1 or PKCS#8 PEM",
        );
    }
    assert_error(
        Value::from("hello"),
        Value::Array(vec![Value::Int(255)]),
        Value::Null,
        "BadRequest",
        "private key PEM must be UTF-8",
    );
}

#[test]
fn rsa_rejects_invalid_input_types_and_lossy_byte_arrays() {
    for value in [
        Value::Null,
        Value::Int(0),
        Value::Float(1.5),
        Value::Bool(false),
    ] {
        assert_error(
            value.clone(),
            Value::from(PKCS1_KEY),
            Value::Null,
            "BadRequest",
            "message and key must be strings or byte arrays",
        );
        assert_error(
            Value::from("hello"),
            value,
            Value::Null,
            "BadRequest",
            "message and key must be strings or byte arrays",
        );
    }
    for value in [
        Value::Int(-1),
        Value::Int(256),
        Value::Float(65.0),
        Value::Null,
        Value::Bool(true),
        Value::from("65"),
    ] {
        let bytes = Value::Array(vec![Value::Int(65), value]);
        assert_error(
            bytes.clone(),
            Value::from(PKCS1_KEY),
            Value::Null,
            "BadRequest",
            "byte arrays must contain integers in 0..=255",
        );
        assert_error(
            Value::from("hello"),
            bytes,
            Value::Null,
            "BadRequest",
            "byte arrays must contain integers in 0..=255",
        );
    }
}

#[test]
fn rsa_signing_failure_is_a_typed_error_not_an_empty_signature() {
    // Deliberately tiny, test-only key: no supported DigestInfo fits its modulus.
    let key = RsaPrivateKey::from_components(
        BigUint::from(3233_u32),
        BigUint::from(17_u32),
        BigUint::from(2753_u32),
        vec![BigUint::from(61_u32), BigUint::from(53_u32)],
    )
    .unwrap();
    let pem = key.to_pkcs1_pem(LineEnding::LF).unwrap();
    for (hash, _) in VECTORS {
        assert_error(
            Value::from("hello"),
            Value::from(pem.as_str()),
            Value::from(hash),
            "BadRequest",
            "PKCS#1 v1.5 signing failed",
        );
    }
}
