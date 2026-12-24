"""Verify native SASL over an authenticated loopback TLS session (fixture credentials only)."""
import base64
import importlib.util
import os
from pathlib import Path
import socket
import ssl
import subprocess
import sys
import tempfile

spec = importlib.util.spec_from_file_location('tls_fixture', Path(__file__).with_name('tls-smoke.py'))
fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)


def exchange(client, directory, password, accept=True):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(directory / 'valid.pem', directory / 'server.key')
    with socket.socket() as server:
        server.bind(('127.0.0.1', 0))
        server.listen()
        server.settimeout(15)
        env = dict(HOME=str(directory), PATH=os.defpath, TERM='xterm', IRCSERVER='127.0.0.1',
                   SSL_CERT_FILE=str(directory / 'trusted.pem'))
        with subprocess.Popen([client, '-N', '-d', '-q', '-n', 'fixture'], cwd=directory, env=env,
                              stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as proc:
            try:
                port = server.getsockname()[1]
                proc.stdin.write(f'/server -ssl localhost:{port}::fixture:fixture:account:{password}\n'.encode())
                proc.stdin.flush()
                raw, _ = server.accept()
                with raw:
                    raw.settimeout(12)
                    with context.wrap_socket(raw, server_side=True) as peer, peer.makefile('rb') as stream:
                        registration = [stream.readline().rstrip(b'\r\n') for _ in range(3)]
                        assert set(line.split()[0] for line in registration) == {b'CAP', b'NICK', b'USER'}, [line.split()[:1] for line in registration]
                        assert b'CAP REQ :sasl' in registration
                        peer.sendall(b':fixture CAP * ACK :sasl\r\n')
                        assert stream.readline().rstrip(b'\r\n') == b'AUTHENTICATE PLAIN'
                        peer.sendall(b'AUTHENTICATE +\r\n')
                        encoded = base64.b64encode(b'\0account\0' + password.encode())
                        frames = [encoded[i:i + 400] for i in range(0, len(encoded), 400)]
                        if len(frames[-1]) == 400:
                            frames.append(b'+')
                        for frame in frames:
                            line = stream.readline().rstrip(b'\r\n')
                            assert line == b'AUTHENTICATE ' + frame, 'Unexpected SASL frame or length'
                        if accept:
                            peer.sendall(b':fixture 903 fixture :Authentication successful\r\n')
                            assert stream.readline().rstrip(b'\r\n') == b'CAP END'
                        else:
                            peer.sendall(b':fixture 904 fixture :Authentication failed\r\n')
                            try:
                                assert stream.readline() == b'', 'Authentication failure must not continue registration'
                            except (ConnectionResetError, ssl.SSLEOFError):
                                pass
            finally:
                proc.kill()


if __name__ == '__main__':
    client = Path(sys.argv[1]).resolve(strict=True)
    with tempfile.TemporaryDirectory() as temp:
        directory = Path(temp)
        fixture.certificate_files(directory)
        exchange(client, directory, 'fixture-password')
        exchange(client, directory, 'x' * 291)  # 300 PLAIN bytes => exact 400 base64 chars.
        exchange(client, directory, 'x' * 300, accept=False)
    print('Verified TLS SASL PLAIN: standard, exact-frame, split-frame and failure behavior')
