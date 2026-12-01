"""
Dual HTTP (8000) + HTTPS (8443) server runner for SorSU x CTU Cultural Assistant.
Serves HTTPS using a self-signed certificate with LAN IP SANs so mobile browsers
allow in-app live camera QR scanning and live GPS tracking.
"""
import asyncio
import datetime
import ipaddress
import os
import socket
import sys
import uvicorn
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)


def _detect_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def ensure_self_signed_cert(cert_dir: str) -> tuple[str, str]:
    os.makedirs(cert_dir, exist_ok=True)
    cert_path = os.path.join(cert_dir, "cert.pem")
    key_path = os.path.join(cert_dir, "key.pem")
    lan_ip = _detect_lan_ip()

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = issuer = x509.Name([
        x509.NameAttribute(NameOID.COMMON_NAME, "SorSU-CTU-Cultural-App"),
    ])

    san_entries = [
        x509.DNSName("localhost"),
        x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
    ]
    try:
        if lan_ip != "127.0.0.1":
            san_entries.append(x509.IPAddress(ipaddress.ip_address(lan_ip)))
    except ValueError:
        pass

    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(minutes=5))
        .not_valid_after(now + datetime.timedelta(days=365))
        .add_extension(x509.SubjectAlternativeName(san_entries), critical=False)
        .sign(key, hashes.SHA256())
    )

    with open(key_path, "wb") as f:
        f.write(key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.TraditionalOpenSSL,
            encryption_algorithm=serialization.NoEncryption(),
        ))
    with open(cert_path, "wb") as f:
        f.write(cert.public_bytes(serialization.Encoding.PEM))

    print(f"[ssl] Generated certificate for localhost, 127.0.0.1, {lan_ip}")
    return cert_path, key_path


async def serve_both(cert_file: str, key_file: str):
    http_config = uvicorn.Config("backend.main:app", host="0.0.0.0", port=8000, log_level="info")
    https_config = uvicorn.Config(
        "backend.main:app",
        host="0.0.0.0",
        port=8443,
        ssl_certfile=cert_file,
        ssl_keyfile=key_file,
        log_level="info",
    )
    http_server = uvicorn.Server(http_config)
    https_server = uvicorn.Server(https_config)
    print("[startup] HTTP  server listening on http://0.0.0.0:8000")
    print("[startup] HTTPS server listening on https://0.0.0.0:8443")
    await asyncio.gather(http_server.serve(), https_server.serve())


if __name__ == "__main__":
    base_dir = os.path.dirname(os.path.abspath(__file__))
    cert_path, key_path = ensure_self_signed_cert(os.path.join(base_dir, "certs"))
    asyncio.run(serve_both(cert_path, key_path))
