"""Export the council.sofia.bg session of a local Chromium/Chrome profile for fetch.py.

usage: python3 -I cookies.py <chromium config dir> <auth dir>

<chromium config dir> holds "Default/Cookies" and "Last Version".
Writes <auth dir>/jar.txt (Netscape cookie jar, mode 600, only *sofia.bg cookies) and <auth dir>/ua.txt
(the browser's User-Agent). The keyring secret stays in memory; cookie values are never printed.
Needs the system python modules gi (libsecret) and cryptography. Linux only.
"""
import hashlib, os, pathlib, shutil, sqlite3, sys, tempfile

import gi
gi.require_version('Secret', '1')
from gi.repository import Secret
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

SUFFIX = 'sofia.bg'  # fixed on purpose: this script exports nothing else
config, auth = map(pathlib.Path, sys.argv[1:3])
auth.mkdir(parents=True, exist_ok=True)


def keyring_password():
    for schema_name in ('chrome_libsecret_os_crypt_password_v2', 'chrome_libsecret_os_crypt_password_v1'):
        schema = Secret.Schema.new(schema_name, Secret.SchemaFlags.DONT_MATCH_NAME,
                                   {'application': Secret.SchemaAttributeType.STRING})
        for app in ('chromium', 'chrome'):
            pw = Secret.password_lookup_sync(schema, {'application': app}, None)
            if pw:
                return pw.encode(), f'{schema_name}/{app}'
    return b'peanuts', 'fallback peanuts'


pw, source = keyring_password()
print('key source:', source)
keys = {b'v11': hashlib.pbkdf2_hmac('sha1', pw, b'saltysalt', 1, 16),
        b'v10': hashlib.pbkdf2_hmac('sha1', b'peanuts', b'saltysalt', 1, 16)}

tmp = tempfile.mkdtemp()  # copy: the browser keeps the database locked
shutil.copy(config / 'Default' / 'Cookies', os.path.join(tmp, 'c.db'))
con = sqlite3.connect(os.path.join(tmp, 'c.db'))
meta_version = int(con.execute("select value from meta where key='version'").fetchone()[0])


def decrypt(host, enc):
    prefix, body = enc[:3], enc[3:]
    d = Cipher(algorithms.AES(keys[prefix]), modes.CBC(b' ' * 16)).decryptor()
    p = d.update(body) + d.finalize()
    p = p[:-p[-1]]
    if meta_version >= 24 and p[:32] == hashlib.sha256(host.encode()).digest():
        p = p[32:]
    return p.decode()


rows = con.execute("select host_key,name,path,is_secure,expires_utc,encrypted_value,value from cookies "
                   "where host_key like ?", ('%' + SUFFIX,)).fetchall()
con.close()
shutil.rmtree(tmp)
fd = os.open(auth / 'jar.txt', os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, 'w') as f:
    f.write('# Netscape HTTP Cookie File\n')
    for host, name, path, secure, exp, enc, val in rows:
        v = decrypt(host, enc) if enc else val
        expires = max(0, exp // 1_000_000 - 11644473600) if exp else 0
        flag = 'TRUE' if host.startswith('.') else 'FALSE'
        f.write('\t'.join([host, flag, path, 'TRUE' if secure else 'FALSE', str(expires), name, v]) + '\n')

major = (config / 'Last Version').read_text().strip().split('.')[0]
ua = f'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{major}.0.0.0 Safari/537.36'
(auth / 'ua.txt').write_text(ua + '\n')
print(f'wrote {len(rows)} cookies for *{SUFFIX} to {auth}/jar.txt (db meta v{meta_version}); UA Chrome/{major}')
if not rows:
    sys.exit('no cookies: open https://council.sofia.bg/municipal-meetings in the browser first')
