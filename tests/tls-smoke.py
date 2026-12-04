"""Check IRC registration and certificate rejection against a loopback TLS server."""
import os
from pathlib import Path
import socket
import ssl
import subprocess
import sys
import tempfile


def certificate_files(directory):
    def openssl(*args):
        subprocess.run(["openssl", *args], cwd=directory, check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    for ca in ("trusted", "other"):
        openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                "-subj", "/CN=" + ca, "-keyout", ca + ".key", "-out", ca + ".pem")
    openssl("req", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=fixture",
            "-keyout", "server.key", "-out", "server.csr")
    for name, dns, ca in (("valid", "localhost", "trusted"),
                          ("wrong-name", "other.invalid", "trusted"),
                          ("untrusted", "localhost", "other")):
        (directory / "extensions").write_text("subjectAltName=DNS:" + dns + "\n")
        openssl("x509", "-req", "-in", "server.csr", "-CA", ca + ".pem",
                "-CAkey", ca + ".key", "-CAcreateserial", "-days", "1",
                "-extfile", "extensions", "-out", name + ".pem")


def exercise(client, directory, case):
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(directory / (case + ".pem"), directory / "server.key")
    names = []
    ctx.set_servername_callback(lambda sock, name, context: names.append(name))
    with socket.socket() as server:
        server.bind(("127.0.0.1", 0))
        server.listen()
        server.settimeout(15)
        env = dict(HOME=str(directory), PATH=os.defpath, TERM="xterm",
                   IRCSERVER="127.0.0.1", SSL_CERT_FILE=str(directory / "trusted.pem"))
        with subprocess.Popen([client, "-N", "-d", "-q", "-n", "fixture"],
                              cwd=directory, env=env, stdin=subprocess.PIPE,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as proc:
            try:
                port = server.getsockname()[1]
                proc.stdin.write(f"/server -ssl localhost {port}\n".encode())
                proc.stdin.flush()
                raw, _ = server.accept()
                with raw:
                    raw.settimeout(10)
                    try:
                        conn = ctx.wrap_socket(raw, server_side=True)
                    except ssl.SSLError as err:
                        if case == "valid" or err.reason not in (
                                "SSLV3_ALERT_BAD_CERTIFICATE", "TLSV1_ALERT_UNKNOWN_CA",
                                "SSLV3_ALERT_CERTIFICATE_UNKNOWN"):
                            raise
                        print(f"{case}: rejected ({err.reason})")
                    else:
                        with conn, conn.makefile("rb") as stream:
                            if case != "valid":
                                raise AssertionError(f"{case}: handshake unexpectedly completed")
                            commands = {stream.readline().split()[0] for _ in range(2)}
                            assert commands == {b"NICK", b"USER"}, commands
                            print("valid: verified handshake and IRC registration")
                assert names == ["localhost"], names
            finally:
                proc.kill()


if __name__ == "__main__":
    client = Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory() as temp:
        directory = Path(temp)
        certificate_files(directory)
        for case in ("valid", "wrong-name", "untrusted"):
            exercise(client, directory, case)
