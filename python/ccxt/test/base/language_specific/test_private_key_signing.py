import os
import sys
import hashlib
import traceback
from concurrent.futures import ThreadPoolExecutor

root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path.append(root)

# ----------------------------------------------------------------------------
# hand-written python-only test (not transpiled) - rsa(), ecdsa() and eddsa()
# keep parsed PEM keys in a python-only cache. Signatures of fixed keys are
# pinned on the first (parsed) and the repeated (cached) call, and a key that
# does not load has to raise the same error every time.
# The keys below were generated for this test and are used nowhere else.
# ----------------------------------------------------------------------------

from cryptography.hazmat.primitives import hashes  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import padding  # noqa: E402
from cryptography.hazmat.primitives.serialization import BestAvailableEncryption, Encoding, NoEncryption, PrivateFormat, load_pem_private_key  # noqa: E402

import ccxt  # noqa: E402
import ccxt.async_support as ccxt_async  # noqa: E402
from ccxt.base.exchange import load_cached_private_key  # noqa: E402

RSA_PEM = '\n'.join([
    '-----BEGIN PRIVATE KEY-----',
    'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQDROLHy5tFYNdsr',
    'QT68J4tAeMILbuOAlZAhaDhVIr9ejhJJeZ6gxCxkj2in2hiG0wHueAhT4Wd5Kre/',
    'jWZpIgVDP4X55WBzX1Wfh3btniyYUpJO7ExgIiUTPvNeO3r4oFgiI+IJWG31Ori/',
    'xI5N9lMKRqjcA+z4G0XvX58cqGCzhiBO/1OG1hy5p+w107HJMiDmZy9fICxtUsXc',
    '23rBZwZjg7cu/KasQURvnkhd0Iloj9xewagssnHqGnyPHeFuF202spMGcfDEvTOt',
    'FYpRl5j4qJXLUuQn/sk/ewKVDwozHQC6IBFw5d6kbI0ZJCKsCoFu1/giBsrD79FZ',
    'A3i8nDjvAgMBAAECggEAPnEszuFrlmeQb2LsHcyxhz7jLvVb6cr5drb7pREXS1mc',
    'hJhLKxERbLvOUNZLHqYIPAtP9PTfZG7G42EIsRTpvC3PxwrZ0+UekVulN3rPNXDj',
    'YLGug7x9Ezbk/HlFFMIKO7o44nAldRye+gDoNcVv+C+pguybA1tkbnI78xofrkQt',
    'aHxYurNtLqVvhC38d39+TfgNcP77EePh/i+DrMf2RxjUVICI3PRDJaCN1Gtf2dXf',
    'fAIhhi+PYlYDFVkmto218e6ctVV7wkavsdyfpGNMLqC4lO4WwPCp48VdwgngFHlM',
    'ONMzysp68ooDZrfxQVhMuBhLA5ZGA97OzZG7NHimBQKBgQD7+/7erjT25a1Ow1li',
    'nQrGroKUuYEtNt4hGRpxeJd9H2lRxa2CmSJwJzX9+kr2n2bXFed+oiZ2lrmQr7X2',
    'jjjK9GvgnYhKhNU5CmQBXhJozZG/72Qmxa97SRpQt256CLkMzKB/0vkUuEjOsKD9',
    '0Eq6Ez76vZ0bqoJcaJv4atVlqwKBgQDUjj4UaUW/U4kjOjfCkmtf7o4DZfX0W5Fr',
    'cZX27/WM4KuNc1mAhhlnHx/VoO+QsFyQiezxifTsLWkwC3U9k5r2AJeI5qzkd8Yv',
    'fer3W3EhJNqZtcIm9c11QsOYjeRHwbf2wNDie5xJRw7L+k33eJd4+ua9P4oW1cbQ',
    'jv6RqlBtzQKBgEHJWpMcfCtxbzu++JksUuHoMaNOgxEg4AFYInU5fKNoDgERUOll',
    'vX32Xrw+GlAk8Z5504RWJSCU3UGO/jyuiNlD0t5Dgo+h+mD3+3/35WqDMOghQc51',
    'kgjn3vzvxuIJYPacfdKha/Ii4q9DoeRh+wB1gd3InznX3Ezv6riCe9AdAoGBAL+Z',
    'yRQVIS4qWwBKRmE6I1hCbflaO6+dqyQzK3+BJtNq4rmLNS7JsrRmNggYHltK3uXb',
    'rp68QO90r9EDQxfSqmj+d5qMdWUtIpVE6D05TG0YD4VndjAwepgtKqulnBWi5fWk',
    'Mac2zdawGwJ8CzP8nG4NnVkSoaOb6K+vdoJQCFgxAoGAJ8pVEJJD+p5ysz92bkUN',
    'HyIR6QBwPokW2PJwuDC0eaJ0qgHuKasuwCQfBMvU+85szsuXTDHxNbP6gnwVQdZq',
    'Pq5yDDEH4RUyufYsRGaDuuQTXSc/KjZNAkdCCp7mb0lkScTd79PVENyNTKz6EamT',
    'XemBgb0YYMDTuC3vSnJfV9U=',
    '-----END PRIVATE KEY-----',
])

ED25519_PEM = '\n'.join([
    '-----BEGIN PRIVATE KEY-----',
    'MC4CAQAwBQYDK2VwBCIEIAZhwtpwBy1aqlI07EHwvIxQiunYRzMjl/zzucczYQS8',
    '-----END PRIVATE KEY-----',
])

P256_PEM = '\n'.join([
    '-----BEGIN PRIVATE KEY-----',
    'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg4t0cno7h6EnpunPJ',
    'rf3baPPgzH4jIufaE/OlfOQOjnOhRANCAARcZJT6V0gz0W18VlVsGJWjUBer/hJ6',
    'Uk7pSyt44OI/t3ByOPVYUhZCN/Wo9PVI6c2yyYQ4Y/Y+7qEUYzi1ZVfu',
    '-----END PRIVATE KEY-----',
])

P384_PEM = '\n'.join([
    '-----BEGIN PRIVATE KEY-----',
    'MIG2AgEAMBAGByqGSM49AgEGBSuBBAAiBIGeMIGbAgEBBDBJnPallP0+ZekorLxg',
    'olGF8eyt63VKluMnZpSfmnWEPqcA5P3ZhXNp8KcpVu380cihZANiAAS3S9+tAEPv',
    'WDuDn7rVBwtCkR7e2/yt1HhwZnKZQa7OXswMYitN6z9dPM+bDGd7kOAk9SRYFpxb',
    'fx5aj+T5Kuxi7vSZipGc6b/DKOtQnD+hFuQqG6UeWwohXr6HRefsNRU=',
    '-----END PRIVATE KEY-----',
])

SECP256K1_PEM = '\n'.join([
    '-----BEGIN PRIVATE KEY-----',
    'MIGEAgEAMBAGByqGSM49AgEGBSuBBAAKBG0wawIBAQQgF3xdVAx+8mu9jHtYIXa9',
    'qOWE73d4tUSO1ftS71cKq7ChRANCAAS45Ma2WCEURKT6yE74FuH0LwQUYX2oLNgP',
    'mpcp0oflGEe1Xxr+dBDdCMqDjqQjlI6+1ykkrfUI6RWfTtuGdLtk',
    '-----END PRIVATE KEY-----',
])

RSA_SHA256 = 'itO4XECc53z0tX8NxdlKtS/euHWPVTOPcXk9LGxOjzxa/+pwVNcwHdDQEGgdyNXI6OTnSN47hDGrtIzjG9asezAA9iCLBjwyAAYAkjC/2VhrLCwtP75PiyVFdP6RB9d/SfFG6ciaUa0YXPH15LQd64YoqGv2ni+F4SkXwXET9Le1mq4Ra38ZjRjzsEv5F2XNlLMJOX16hDZm2cgjBmdzciwuQ/L6mUWS1jU1G4sDJunv4rdGMvR2f50AvkBM3A2uy7K5UWyJSZiG0hK/aFoqc7WGPRaT1RwUf7GEO1RCaMlWrNnnnqLMZC3abgQmF7Xas2WfJacdKHTjlEBEZATMpA=='
RSA_SHA512 = 'TzG1jXvBWr8UjG0A2FPw2Yq/M6focnzMly8LRCmFC28oXwo0UHbm00Z9wfDqk2gs8LUCkz9qPi7XGNva4OLOtKYk9GDeKX75nkFcexzMpsAAClxasrfIvJjOsn2yb+JiLrTmdogRMhIccpzfPqDqxIdc1Gk5LhjMHc1eb0ep73jYHZsZ6FXsK36t8pbOVKZx4kfyi453Xnr8aICS7ZhE0d7NKZAksSqInlkIokoaWgQxk6Kr70ivBKBJ64StNG4yMtR/o6OlMKOSJY9PrDlUtjy2fdajmOIIQ4yk0VvRMIYDVlBssqVMmew/nPglpU925Vvzjrl9qJcYoYNjSDDaCw=='
ED25519 = '5TDYZSKlO/WsDQOFwQmFHjeFC8Vlr0VnO/nWRyqOkRNDo1x6GZeh2aimCLo1fNotsLx81tg0myfCwyQOLk5yBw=='
ECDSA = {
    'p256': {
        'r': 'a31fc507832a88d10836a1e27acccfacc2cdc3ecce043cf3fba7ec06ca4f7995',
        's': '76b33775437de596c7a0a4508fad177a5b7e48d9908b8ce486c5dcb2cffce9c7',
        'v': 0,
    },
    'p384': {
        'r': '7b7b038719061b46e26d8039a35309eb9dc1aaaebf20398dccb9ad77dd22df09b44a8416c519e6808399911ba7083fa9',
        's': '13b5111828692ca494cef45cb06cb9ec5a5fffc64b722690cc1fe9febad7a516518dd2712870c298cda0b7ca5200a768',
        'v': 0,
    },
    'secp256k1': {
        'r': '07921f08e2186ed50f9b3d26e2c8bff0c7bed207888e68b4196dea18e48fd9e0',
        's': '1bee5368d29e34025d0099f134a65400cb687ee8b9b04413fe94fae6f0418899',
        'v': 1,
    },
}
JWT_RS256 = 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJhIjoxfQ.PQngUal3BExJOIt6heKq_59Bnqz7KWvwfzpxLxwNUdsfkVo3lPIwDU_bd6F_t3qSMl2kun2fja2n0ULQD_hWVx9ARwDdeqvf3gG3lM61Oej8wPGgy-MxNAACmszhFgJvwdc8jKSBB3y9nysahQNjfGUvYubalfBzgrpYr4mJpdn3U58ZkGaVrYvghVh8VreL_ar2W8g8N1xW9HtJElc_ZZrni0ZY0kqUgEgo5D8hA7ULuDA4xNN1RHfMMExvoL-Hsn8yKmaN3lL1KP7shro5Sf14PYmm7wXZCwTJPFhJHSz-yf_vO5BoLTxiOqe0lkCPOh2VM7XDV2rejRRweMLt3g'
JWT_ES256 = 'eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9.eyJhIjoxfQ.uOdz3U4IQ-cqabwiBeZKET1d-Bnlgy-LLNMlm_cZXHonlVdQ1gjprkvtuSKrKOrLv0Fvhr4Aanj7V4tTnZnwgA'
JWT_EDDSA = 'eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJhIjoxfQ.RSVERWt4yre9hY1wq3b0HZOoB0IaGv91bzWzgad-jeOvs6Ky6OPLP64Hsb3l8wQSshced8n4ZAx_4aYi5kxlBA'


def convert_pem(pem, private_format, encryption=NoEncryption()):
    return load_pem_private_key(pem.encode(), None).private_bytes(Encoding.PEM, private_format, encryption).decode()


def traditional(pem):
    return convert_pem(pem, PrivateFormat.TraditionalOpenSSL)


def get_error(method, *args):
    try:
        method(*args)
    except Exception as e:
        return type(e), str(e)
    raise AssertionError('expected an error')


def get_key_locals(method, *args):
    # names of the locals holding key text, in every frame below this one
    try:
        method(*args)
    except Exception as e:
        frames = traceback.walk_tb(e.__traceback__.tb_next)
        return [name for (frame, _) in frames for (name, value) in frame.f_locals.items() if 'PRIVATE KEY' in repr(value)]
    raise AssertionError('expected an error')


def check_signatures(exchange):
    # the second round is served from the cache
    for _ in range(2):
        for pem in (RSA_PEM, traditional(RSA_PEM)):
            assert exchange.rsa('hello', pem, 'sha256') == RSA_SHA256
            assert exchange.rsa('hello', pem, 'sha512') == RSA_SHA512
            assert exchange.jwt({'a': 1}, pem.encode(), 'sha256', True) == JWT_RS256
        for secret in (ED25519_PEM, ED25519_PEM.encode(), bytearray(ED25519_PEM.encode())):
            assert exchange.eddsa(b'hello', secret) == ED25519
            assert exchange.jwt({'a': 1}, secret, 'sha256', False, {'alg': 'EdDSA'}) == JWT_EDDSA
        for (curve, algorithm, pem) in (('p256', 'sha256', P256_PEM), ('p384', 'sha384', P384_PEM), ('secp256k1', 'sha256', SECP256K1_PEM)):
            for secret in (pem, traditional(pem), pem.encode(), bytearray(pem.encode())):
                assert exchange.ecdsa('hello', secret, curve, algorithm) == ECDSA[curve]
        assert exchange.jwt({'a': 1}, P256_PEM.encode(), 'sha256', False, {'alg': 'ES256'}) == JWT_ES256
        # pss is randomised, so the signature is verified instead of compared
        signature = exchange.base64_to_binary(exchange.rsa('hello', RSA_PEM, 'sha256', 'pss'))
        pss = padding.PSS(mgf=padding.MGF1(hashes.SHA256()), salt_length=padding.PSS.DIGEST_LENGTH)
        load_pem_private_key(RSA_PEM.encode(), None).public_key().verify(signature, b'hello', pss, hashes.SHA256())


def check_errors(exchange):
    encrypted = convert_pem(RSA_PEM, PrivateFormat.PKCS8, BestAvailableEncryption(b'password'))
    malformed = [
        encrypted,
        RSA_PEM[:-60],
        P256_PEM.replace('PRIVATE', 'PUBLIC'),
        '-----BEGIN PRIVATE KEY-----',
    ]
    load_cached_private_key.cache_clear()
    for pem in malformed:
        expected = get_error(load_pem_private_key, pem.encode(), None)
        for _ in range(2):
            assert get_error(exchange.rsa, 'hello', pem) == expected
            assert get_error(exchange.ecdsa, 'hello', pem, 'p256', 'sha256') == expected
            assert get_error(exchange.eddsa, b'hello', pem) == expected
            assert get_error(exchange.jwt, {'a': 1}, pem.encode(), 'sha256', True) == expected
    assert load_cached_private_key.cache_info().currsize == 0, 'a failed load must not be cached'
    # a key of another type is cached, and still refused on every call
    for _ in range(2):
        assert get_error(exchange.rsa, 'hello', ED25519_PEM)[0] is TypeError
        assert get_error(exchange.eddsa, b'hello', RSA_PEM)[0] is TypeError


def check_error_locals(exchange):
    # error reporters redact a local by its name, so key text must not appear under another one
    pem = RSA_PEM[:-60]
    for secret in (pem, pem.encode(), bytearray(pem.encode())):
        assert set(get_key_locals(exchange.ecdsa, 'hello', secret, 'p256', 'sha256')) == {'secret'}
        assert set(get_key_locals(exchange.eddsa, b'hello', secret)) == {'secret'}
    assert set(get_key_locals(exchange.rsa, 'hello', pem)) == {'secret'}
    assert set(get_key_locals(exchange.jwt, {'a': 1}, pem.encode(), 'sha256', True)) == {'secret'}


def check_exchange_sign(exchange):
    # the same instance has to follow a changed secret
    for _ in range(2):
        for (secret, is_ed25519) in ((RSA_PEM, False), (ED25519_PEM, True)):
            exchange.secret = secret
            signed = exchange.sign('order', ['private'], 'POST', {'symbol': 'BTCUSDT'})
            query, signature = signed['body'].split('&signature=')
            expected = exchange.eddsa(query.encode(), secret) if is_ed25519 else exchange.rsa(query, secret)
            assert signature == exchange.encode_uri_component(expected)


def test_private_key_cache_reuse():
    for (method, args) in (
        ('rsa', ('hello', RSA_PEM)),
        ('ecdsa', ('hello', P256_PEM, 'p256', 'sha256')),
        ('eddsa', (b'hello', ED25519_PEM)),
    ):
        load_cached_private_key.cache_clear()
        for _ in range(3):
            getattr(ccxt.Exchange, method)(*args)
            getattr(ccxt_async.Exchange, method)(*args)
        info = load_cached_private_key.cache_info()
        assert (info.misses, info.hits, info.currsize) == (1, 5, 1), method + '() should parse a key once'
    assert 'PRIVATE KEY' not in repr(load_cached_private_key)


def test_private_key_cache_eviction():
    # more keys than the cache holds: every key still gets its own signature
    maxsize = load_cached_private_key.cache_info().maxsize
    seeds = [hashlib.sha256(str(i).encode()).digest() for i in range(maxsize + 10)]
    # an Ed25519 PKCS8 key is a constant prefix followed by the 32-byte seed
    prefix = bytes.fromhex('302e020100300506032b657004220420')
    for _ in range(2):
        for seed in seeds:
            pem = '-----BEGIN PRIVATE KEY-----\n' + ccxt.Exchange.binary_to_base64(prefix + seed) + '\n-----END PRIVATE KEY-----'
            assert ccxt.Exchange.eddsa(b'hello', pem) == ccxt.Exchange.eddsa(b'hello', seed)
    assert load_cached_private_key.cache_info().currsize == maxsize


def test_private_key_cache_threads():
    def sign(i):
        if i % 2:
            return ccxt.Exchange.rsa('hello', RSA_PEM) == RSA_SHA256
        return ccxt.Exchange.ecdsa('hello', P256_PEM, 'p256', 'sha256') == ECDSA['p256']

    load_cached_private_key.cache_clear()
    # switch threads as often as possible, a race would otherwise rarely show
    interval = sys.getswitchinterval()
    sys.setswitchinterval(1e-6)
    try:
        with ThreadPoolExecutor(8) as executor:
            assert all(executor.map(sign, range(400)))
    finally:
        sys.setswitchinterval(interval)


def test_private_key_cache_fork():
    # a forked child must not reuse a key another thread may have locked
    if not hasattr(os, 'fork'):
        return
    ccxt.Exchange.rsa('hello', RSA_PEM)
    pid = os.fork()
    if pid == 0:
        os._exit(load_cached_private_key.cache_info().currsize)
    status = os.waitpid(pid, 0)[1]
    assert status == 0, 'the cache should be empty in a forked child'
    assert load_cached_private_key.cache_info().currsize > 0


def test_private_key_signing():
    for module in (ccxt, ccxt_async):
        exchange = module.binance({'apiKey': 'key', 'secret': 'secret'})
        load_cached_private_key.cache_clear()
        check_signatures(exchange)
        check_errors(exchange)
        check_error_locals(exchange)
        check_exchange_sign(exchange)
    test_private_key_cache_reuse()
    test_private_key_cache_eviction()
    test_private_key_cache_threads()
    test_private_key_cache_fork()
