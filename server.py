#!/usr/bin/env python3
"""V10.7 local classroom control server. Standard-library only."""
from __future__ import annotations
import base64, hashlib, hmac, json, mimetypes, os, secrets, socket, struct, threading, time, ipaddress
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, unquote

BASE_DIR = Path(__file__).resolve().parent
PORT_START = 8765
PIN = f"{secrets.randbelow(1_000_000):06d}"
HOST_TOKEN = secrets.token_urlsafe(32)
ALLOWED_ACTIONS = {
    'switchMode','setStep','studentScore','allScore','undo','toggleLight',
    'resetLights','timerToggle','timerReset','timerAdd','timerSet'
}
GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

class SharedState:
    def __init__(self):
        self.lock = threading.RLock()
        self.host = None
        self.remotes = set()
    def count(self):
        with self.lock: return len(self.remotes)
    def send_host(self, payload):
        with self.lock: host = self.host
        if host:
            try: host.send_json(payload)
            except Exception: pass
    def broadcast(self, payload):
        with self.lock: clients = list(self.remotes)
        stale = []
        for client in clients:
            try: client.send_json(payload)
            except Exception: stale.append(client)
        if stale:
            with self.lock:
                for client in stale: self.remotes.discard(client)

STATE = SharedState()

def get_local_ipv4():
    found = set()
    try:
        for item in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET, socket.SOCK_STREAM):
            ip = item[4][0]
            if not ip.startswith('127.'):
                try:
                    if ipaddress.ip_address(ip).is_private: found.add(ip)
                except ValueError: pass
    except OSError: pass
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.connect(('192.0.2.1', 80))
        ip = sock.getsockname()[0]
        if ip and not ip.startswith('127.'): found.add(ip)
        sock.close()
    except OSError: pass
    return sorted(found)

class WebSocket:
    def __init__(self, sock, rfile):
        self.sock = sock
        self.rfile = rfile
        self.send_lock = threading.Lock()
        self.closed = False
    def _read_exact(self, count):
        chunks = bytearray()
        while len(chunks) < count:
            part = self.rfile.read(count - len(chunks))
            if not part: raise ConnectionError('socket closed')
            chunks.extend(part)
        return bytes(chunks)
    def recv_text(self):
        while True:
            head = self._read_exact(2)
            b1, b2 = head[0], head[1]
            fin, opcode = bool(b1 & 0x80), b1 & 0x0f
            masked = bool(b2 & 0x80)
            length = b2 & 0x7f
            if length == 126: length = struct.unpack('!H', self._read_exact(2))[0]
            elif length == 127: length = struct.unpack('!Q', self._read_exact(8))[0]
            if length > 1_000_000: raise ValueError('message too large')
            mask = self._read_exact(4) if masked else b''
            payload = self._read_exact(length) if length else b''
            if masked: payload = bytes(value ^ mask[i % 4] for i, value in enumerate(payload))
            if opcode == 0x8:
                self.close(); return None
            if opcode == 0x9:
                self._send_frame(0xA, payload); continue
            if opcode == 0xA: continue
            if opcode != 0x1 or not fin:
                # This app only sends short, unfragmented JSON text messages.
                continue
            return payload.decode('utf-8', errors='replace')
    def _send_frame(self, opcode, payload):
        if isinstance(payload, str): payload = payload.encode('utf-8')
        length = len(payload)
        if length < 126: header = bytes([0x80 | opcode, length])
        elif length < 65536: header = bytes([0x80 | opcode, 126]) + struct.pack('!H', length)
        else: header = bytes([0x80 | opcode, 127]) + struct.pack('!Q', length)
        with self.send_lock:
            if self.closed: raise ConnectionError('socket closed')
            self.sock.sendall(header + payload)
    def send_json(self, payload): self._send_frame(0x1, json.dumps(payload, ensure_ascii=False, separators=(',', ':')))
    def close(self):
        with self.send_lock:
            if self.closed: return
            self.closed = True
            try: self.sock.sendall(b'\x88\x00')
            except OSError: pass

class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    server_version = 'ClassroomAssistantV107'
    def log_message(self, fmt, *args):
        # Keep console output useful without logging remote PIN values or every snapshot.
        if args and 'GET /api/info' in str(fmt): return
        super().log_message(fmt, *args)
    def _send_bytes(self, data, content_type='application/octet-stream', status=200):
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        if path == '/api/info':
            info = {'port': self.server.server_port, 'addresses': get_local_ipv4()}
            try:
                if ipaddress.ip_address(self.client_address[0]).is_loopback:
                    info.update({'pin': PIN, 'hostToken': HOST_TOKEN, 'remoteCount': STATE.count(), 'hostConnected': STATE.host is not None})
            except ValueError: pass
            self._send_bytes(json.dumps(info).encode('utf-8'), 'application/json; charset=utf-8')
            return
        if path == '/ws':
            self._handle_websocket(); return
        if path in ('/', '/index.html'): file_path = BASE_DIR / 'index.html'
        elif path == '/remote': file_path = BASE_DIR / 'remote.html'
        else:
            relative = path.lstrip('/')
            file_path = (BASE_DIR / relative).resolve()
            try: file_path.relative_to(BASE_DIR.resolve())
            except ValueError:
                self._send_bytes(b'Not found', 'text/plain; charset=utf-8', 404); return
        if not file_path.is_file():
            self._send_bytes(b'File not found. Please extract the complete V10.7 package.', 'text/plain; charset=utf-8', 404); return
        content_type = mimetypes.guess_type(str(file_path))[0] or 'application/octet-stream'
        if content_type.startswith('text/') or content_type in ('application/javascript', 'application/json'):
            content_type += '; charset=utf-8'
        try: self._send_bytes(file_path.read_bytes(), content_type)
        except OSError: self._send_bytes(b'Unable to read file', 'text/plain; charset=utf-8', 500)
    def _handle_websocket(self):
        key = self.headers.get('Sec-WebSocket-Key')
        if not key or self.headers.get('Upgrade', '').lower() != 'websocket':
            self._send_bytes(b'WebSocket upgrade required', 'text/plain; charset=utf-8', 400); return
        accept = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()
        self.send_response(101, 'Switching Protocols')
        self.send_header('Upgrade', 'websocket')
        self.send_header('Connection', 'Upgrade')
        self.send_header('Sec-WebSocket-Accept', accept)
        self.end_headers()
        ws = WebSocket(self.connection, self.rfile)
        role = None
        try:
            self.connection.settimeout(12)
            first = ws.recv_text()
            if not first: return
            msg = json.loads(first)
            if msg.get('type') == 'hello' and msg.get('role') == 'host' and hmac.compare_digest(str(msg.get('token','')), HOST_TOKEN):
                role = 'host'
                with STATE.lock:
                    old = STATE.host
                    STATE.host = ws
                if old and old is not ws:
                    try: old.send_json({'type':'error','message':'主控端已由另一個頁面接管。'}); old.close()
                    except Exception: pass
                ws.send_json({'type':'host_ready','remoteCount':STATE.count()})
            elif msg.get('type') == 'pair' and hmac.compare_digest(str(msg.get('pin','')), PIN):
                with STATE.lock:
                    if STATE.host is None:
                        ws.send_json({'type':'error','message':'教室主控端尚未連線，請先在電腦開啟 V10.7。'}); return
                    STATE.remotes.add(ws)
                role = 'remote'
                ws.send_json({'type':'paired'})
                STATE.send_host({'type':'paired_count','count':STATE.count()})
                STATE.send_host({'type':'request_snapshot'})
            else:
                ws.send_json({'type':'error','message':'配對碼錯誤，或此連線沒有主控端授權。'}); return
            self.connection.settimeout(None)
            while True:
                raw = ws.recv_text()
                if raw is None: break
                try: incoming = json.loads(raw)
                except (ValueError, TypeError): continue
                if role == 'host':
                    if incoming.get('type') == 'snapshot' and isinstance(incoming.get('data'), dict):
                        STATE.broadcast({'type':'snapshot','data':incoming['data']})
                elif role == 'remote':
                    action = incoming.get('action')
                    payload = incoming.get('payload') or {}
                    if incoming.get('type') == 'action' and action in ALLOWED_ACTIONS and isinstance(payload, dict):
                        STATE.send_host({'type':'action','action':action,'payload':payload})
        except (ConnectionError, OSError, ValueError, json.JSONDecodeError, socket.timeout):
            pass
        finally:
            if role == 'host':
                with STATE.lock:
                    if STATE.host is ws: STATE.host = None
                    remotes = list(STATE.remotes)
                for remote in remotes:
                    try: remote.send_json({'type':'host_offline'})
                    except Exception: pass
            elif role == 'remote':
                with STATE.lock: STATE.remotes.discard(ws)
                STATE.send_host({'type':'paired_count','count':STATE.count()})
            try: ws.close()
            except Exception: pass
    def do_POST(self):
        self._send_bytes(b'Method not allowed', 'text/plain; charset=utf-8', 405)

def main():
    server = None
    for port in range(PORT_START, PORT_START + 20):
        try:
            server = Server(('0.0.0.0', port), Handler)
            break
        except OSError:
            continue
    if server is None:
        raise SystemExit('找不到可用連接埠（8765–8784），請關閉其他服務後重試。')
    port = server.server_port
    ips = get_local_ipv4()
    print('\n' + '='*62)
    print('  多功能智慧教室助手 V10.7｜區網遠端控制服務')
    print('='*62)
    print(f'  電腦主控網址：http://127.0.0.1:{port}/')
    print(f'  手機配對碼：  {PIN}')
    if ips:
        print('  手機遙控網址：')
        for ip in ips: print(f'    http://{ip}:{port}/remote?pin={PIN}')
    else:
        print('  尚未偵測到區網 IPv4；請確認電腦已連上 Wi-Fi。')
    print('\n  請讓手機與電腦連接同一個 Wi-Fi。第一次啟動若出現防火牆提示，')
    print('  請允許「私人網路」存取。按 Ctrl+C 可停止服務。')
    print('='*62 + '\n')
    try:
        import webbrowser
        webbrowser.open(f'http://127.0.0.1:{port}/')
    except Exception: pass
    try: server.serve_forever(poll_interval=0.4)
    except KeyboardInterrupt: print('\n收到停止指令，服務已關閉。')
    finally: server.server_close()

if __name__ == '__main__': main()
