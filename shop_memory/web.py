"""Zero-dependency web interface for the Shop Memory shared agent demo.

Wraps the existing BillAgent, StockAgent, ReminderAgent, LocalMemory, and
MekoMemory APIs without changing any agent or memory logic.

Run it with: python3 -m shop_memory.web
"""

from __future__ import annotations

import argparse
import json
import os
import re
import threading
import time
import urllib.error
from collections import deque
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from .agents import BillAgent, ReminderAgent, StockAgent
from .memory import (
    MEKO_MCP_URL,
    MEKO_REST_BASE,
    LocalMemory,
    Memory,
    MemoryOp,
    MekoMemory,
    MekoNotConfigured,
    make_memory,
    missing_meko_env,
    redact_secrets,
)

STATIC_DIR = Path(__file__).resolve().parent / "static"
MAX_BODY_BYTES = 64 * 1024
MAX_PATH_BYTES = 2048
MAX_SEARCH_LEN = 200
MAX_LOCAL_RECORDS = 500
RATE_WINDOW_SECONDS = 60.0
DEFAULT_READ_RATE_LIMIT = 240
DEFAULT_WRITE_RATE_LIMIT = 60
CSP_POLICY = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self'; "
    "img-src 'self' data:; "
    "font-src 'self'; "
    "connect-src 'self'; "
    "frame-ancestors 'none'; "
    "base-uri 'self'; "
    "form-action 'self'; "
    "object-src 'none'"
)
ALLOWED_STATIC_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
}
SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9._-]+$")
FACT_STRIP_RE = re.compile(r"\s+\w+=[^\s]+")


def _clean_text(text: str) -> str:
    return FACT_STRIP_RE.sub("", text).strip()


def _serialize_record(record: Memory) -> dict[str, Any]:
    return {
        "seq": record.seq,
        "agent": record.agent,
        "kind": record.kind,
        "clean_text": _clean_text(record.text),
        "raw_text": record.text,
        "facts": record.facts,
    }


def _serialize_op(op: MemoryOp) -> dict[str, Any]:
    return {
        "op_id": op.op_id,
        "op": op.op,
        "mcp_tool": op.mcp_tool,
        "backend": op.backend,
        "agent": op.agent,
        "detail": op.detail,
        "result_count": op.result_count,
        "matched_seqs": list(op.matched_seqs),
        "source_agents": list(op.source_agents),
        "elapsed_ms": op.elapsed_ms,
    }


def _latest_by_ts(records: list[Memory]) -> Memory:
    def _key(r: Memory) -> int:
        raw = r.facts.get("ts")
        if raw is None:
            return r.seq
        try:
            return int(raw)
        except (TypeError, ValueError):
            return r.seq

    return max(records, key=_key)


def _build_summary(records: list[Memory]) -> dict[str, Any]:
    by_kind: dict[str, int] = {}
    by_agent: dict[str, int] = {}
    bills_by_customer: dict[str, list[Memory]] = {}
    prefs_by_customer: dict[str, list[Memory]] = {}
    alerts_by_item: dict[str, Memory] = {}
    decisions: list[dict[str, Any]] = []

    for rec in records:
        by_kind[rec.kind] = by_kind.get(rec.kind, 0) + 1
        by_agent[rec.agent] = by_agent.get(rec.agent, 0) + 1
        facts = rec.facts
        if rec.kind == "bill" and facts.get("customer"):
            bills_by_customer.setdefault(facts["customer"], []).append(rec)
        elif rec.kind == "preference" and facts.get("customer"):
            prefs_by_customer.setdefault(facts["customer"], []).append(rec)
        elif rec.kind == "stock_alert" and facts.get("item"):
            alerts_by_item[facts["item"]] = rec
        elif rec.kind == "decision":
            decisions.append(
                {
                    "seq": rec.seq,
                    "customer": facts.get("customer", ""),
                    "today": facts.get("today", ""),
                    "pay_day": facts.get("pay_day", ""),
                    "due": _safe_int(facts.get("due")),
                    "sent": facts.get("sent", "").lower() == "true",
                    "message": _clean_text(rec.text),
                }
            )

    customers: list[dict[str, Any]] = []
    for name in sorted(set(bills_by_customer) | set(prefs_by_customer)):
        bill = _latest_by_ts(bills_by_customer[name]) if name in bills_by_customer else None
        pref = _latest_by_ts(prefs_by_customer[name]) if name in prefs_by_customer else None
        bf = bill.facts if bill else {}
        pf = pref.facts if pref else {}
        customers.append(
            {
                "customer": name,
                "item": bf.get("item", ""),
                "qty": _safe_int(bf.get("qty")),
                "total": _safe_int(bf.get("total")),
                "due": _safe_int(bf.get("due")),
                "pay_day": pf.get("pay_day") or bf.get("pay_day", ""),
                "delivery": pf.get("delivery") or bf.get("delivery", ""),
                "corrected": bool(pref and "Correction." in pref.text),
            }
        )

    stock_alerts: list[dict[str, Any]] = []
    for item in sorted(alerts_by_item):
        rec = alerts_by_item[item]
        sf = rec.facts
        stock_alerts.append(
            {
                "seq": rec.seq,
                "item": item,
                "stock_left": _safe_int(sf.get("stock_left")),
                "sold": _safe_int(sf.get("sold")),
                "reserve": _safe_int(sf.get("reserve")),
                "message": _clean_text(rec.text),
            }
        )

    return {
        "total_records": len(records),
        "by_kind": by_kind,
        "by_agent": by_agent,
        "customers": customers,
        "stock_alerts": stock_alerts,
        "decisions": list(reversed(decisions)),
    }


def _safe_int(value: Any) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _require_text(
    data: dict[str, Any],
    key: str,
    label: str,
    *,
    allow_spaces: bool = True,
) -> str:
    raw = data.get(key)
    if not isinstance(raw, str):
        raise ValueError(f"{label} is required.")
    value = raw.strip()
    if not value:
        raise ValueError(f"{label} cannot be empty.")
    if len(value) > 80:
        raise ValueError(f"{label} must be 80 characters or fewer.")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in value):
        raise ValueError(f"{label} contains invalid control characters.")
    if "=" in value:
        raise ValueError(f"{label} cannot contain '='.")
    if not allow_spaces and any(ch.isspace() for ch in value):
        example = "Ravi-Kumar" if "customer" in label.lower() else "basmati-rice"
        raise ValueError(f"{label} cannot contain spaces (use a hyphen, e.g. {example}).")
    return value


def _require_int(
    data: dict[str, Any],
    key: str,
    label: str,
    *,
    minimum: int = 0,
    maximum: int = 10_000_000,
) -> int:
    raw = data.get(key)
    if isinstance(raw, bool) or raw is None or raw == "":
        raise ValueError(f"{label} must be a whole number.")
    try:
        if isinstance(raw, float) and not raw.is_integer():
            raise ValueError(f"{label} must be a whole number.")
        num = int(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{label} must be a whole number.") from exc
    if num < minimum:
        raise ValueError(f"{label} must be at least {minimum}.")
    if num > maximum:
        raise ValueError(f"{label} must be {maximum} or less.")
    return num


class _RateLimiter:
    """Thread-safe in-memory sliding-window rate limiter keyed by client + bucket."""

    def __init__(self, read_limit: int, write_limit: int, window_seconds: float = RATE_WINDOW_SECONDS) -> None:
        self.read_limit = read_limit
        self.write_limit = write_limit
        self.window_seconds = window_seconds
        self._hits: dict[tuple[str, str], deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, client_ip: str, bucket: str) -> tuple[bool, int]:
        limit = self.write_limit if bucket == "write" else self.read_limit
        if limit <= 0:
            return True, 0
        now = time.monotonic()
        cutoff = now - self.window_seconds
        key = (client_ip or "unknown", bucket)
        with self._lock:
            q = self._hits.setdefault(key, deque())
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= limit:
                retry_after = max(1, int(self.window_seconds - (now - q[0])) + 1)
                return False, retry_after
            q.append(now)
            # Keep memory bounded if many unique client keys appear.
            if len(self._hits) > 2048:
                stale = [k for k, v in self._hits.items() if not v or v[-1] <= cutoff]
                for k in stale:
                    del self._hits[k]
            return True, 0


def _parse_allowed_origins() -> set[str]:
    raw = os.environ.get("ALLOWED_ORIGINS", "")
    origins: set[str] = set()
    for part in raw.split(","):
        item = part.strip().rstrip("/").lower()
        if not item or item == "*":
            continue
        parsed = urlparse(item)
        if parsed.scheme in ("http", "https") and parsed.netloc:
            origins.add(f"{parsed.scheme}://{parsed.netloc}")
    return origins


class _HttpStatusError(Exception):
    def __init__(self, status: HTTPStatus, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


class ShopApp:
    """Thread-safe wrapper around the active shared memory store."""

    def __init__(self, memory: LocalMemory | MekoMemory | None = None) -> None:
        self.memory: LocalMemory | MekoMemory = memory if memory is not None else make_memory()
        self.lock = threading.Lock()

    def _guard_local_capacity(self) -> None:
        if isinstance(self.memory, LocalMemory) and len(self.memory.records) >= MAX_LOCAL_RECORDS:
            raise ValueError(
                f"Local store limit ({MAX_LOCAL_RECORDS} records) reached. Reset local store to continue."
            )

    def _state_unlocked(self) -> dict[str, Any]:
        records = self.memory.all()
        ops = self.memory.ops()
        return {
            "backend": self.memory.name,
            "status": self.memory.status(),
            "missing_env": missing_meko_env() if isinstance(self.memory, LocalMemory) else [],
            "resettable": isinstance(self.memory, LocalMemory),
            "endpoints": {
                "mcp": MEKO_MCP_URL,
                "rest": MEKO_REST_BASE,
            },
            "records": [_serialize_record(r) for r in records],
            "trace": [_serialize_op(op) for op in ops],
            "summary": _build_summary(records),
        }

    def state(self) -> dict[str, Any]:
        with self.lock:
            return self._state_unlocked()

    def create_bill(self, payload: dict[str, Any]) -> dict[str, Any]:
        customer = _require_text(payload, "customer", "Customer name", allow_spaces=False)
        item = _require_text(payload, "item", "Item name", allow_spaces=False)
        qty = _require_int(payload, "qty", "Quantity", minimum=1, maximum=100_000)
        price_each = _require_int(payload, "price_each", "Price each", minimum=0, maximum=1_000_000)
        paid = _require_int(payload, "paid", "Amount paid", minimum=0, maximum=10_000_000)
        total = qty * price_each
        if paid > total:
            raise ValueError(f"Amount paid ({paid}) cannot exceed total ({total}).")
        pay_day = _require_text(payload, "pay_day", "Pay day", allow_spaces=False)
        delivery = _require_text(payload, "delivery", "Delivery window", allow_spaces=False)
        with self.lock:
            self._guard_local_capacity()
            result = BillAgent(self.memory).create_bill(
                customer=customer,
                item=item,
                qty=qty,
                price_each=price_each,
                paid=paid,
                pay_day=pay_day,
                delivery=delivery,
            )
            return {"action": "create_bill", "result": result, "state": self._state_unlocked()}

    def correct_pay_day(self, payload: dict[str, Any]) -> dict[str, Any]:
        customer = _require_text(payload, "customer", "Customer name", allow_spaces=False)
        new_day = _require_text(payload, "new_day", "New pay day", allow_spaces=False)
        with self.lock:
            self._guard_local_capacity()
            result = BillAgent(self.memory).correct_pay_day(customer=customer, new_day=new_day)
            return {
                "action": "correct_pay_day",
                "result": {"customer": customer, "pay_day": result},
                "state": self._state_unlocked(),
            }

    def check_stock(self, payload: dict[str, Any]) -> dict[str, Any]:
        item = _require_text(payload, "item", "Item name", allow_spaces=False)
        stock_left = _require_int(payload, "stock_left", "Stock left", minimum=0, maximum=1_000_000)
        raw_low_at = payload.get("low_at")
        low_at = 10 if raw_low_at in (None, "") else _require_int(
            payload, "low_at", "Low threshold", minimum=0, maximum=1_000_000
        )
        with self.lock:
            self._guard_local_capacity()
            result = StockAgent(self.memory).check_stock(item=item, stock_left=stock_left, low_at=low_at)
            return {"action": "check_stock", "result": result, "state": self._state_unlocked()}

    def remind(self, payload: dict[str, Any]) -> dict[str, Any]:
        customer = _require_text(payload, "customer", "Customer name", allow_spaces=False)
        today = _require_text(payload, "today", "Today", allow_spaces=False)
        with self.lock:
            self._guard_local_capacity()
            result = ReminderAgent(self.memory).remind(customer=customer, today=today)
            return {"action": "remind", "result": result, "state": self._state_unlocked()}

    def run_demo(self) -> dict[str, Any]:
        with self.lock:
            if isinstance(self.memory, LocalMemory):
                self.memory = LocalMemory()
            bill = BillAgent(self.memory)
            stock = StockAgent(self.memory)
            reminder = ReminderAgent(self.memory)

            bill_result = bill.create_bill(
                customer="Ravi",
                item="rice",
                qty=5,
                price_each=60,
                paid=100,
                pay_day="Thursday",
                delivery="evening",
            )
            new_day = bill.correct_pay_day("Ravi", "Friday")
            stock_result = stock.check_stock("rice", stock_left=8)
            early = reminder.remind("Ravi", today="Thursday")
            on_day = reminder.remind("Ravi", today="Friday")

            return {
                "action": "run_demo",
                "result": {
                    "bill": bill_result,
                    "corrected_pay_day": new_day,
                    "stock": stock_result,
                    "thursday_reminder": early,
                    "friday_reminder": on_day,
                },
                "state": self._state_unlocked(),
            }

    def search(self, query: str, limit: int = 10) -> dict[str, Any]:
        cleaned = query.strip()
        if not cleaned:
            raise ValueError("Enter a search query.")
        if len(cleaned) > MAX_SEARCH_LEN:
            raise ValueError(f"Search query must be {MAX_SEARCH_LEN} characters or fewer.")
        if any(ord(ch) < 32 or ord(ch) == 127 for ch in cleaned):
            raise ValueError("Search query contains invalid control characters.")
        bounded_limit = max(1, min(limit, 50))
        with self.lock:
            results = self.memory.recall(cleaned, limit=bounded_limit, agent="ui_search")
            ops = self.memory.ops()
            return {
                "query": cleaned,
                "backend": self.memory.name,
                "results": [_serialize_record(r) for r in results],
                "op": _serialize_op(ops[-1]) if ops else None,
                "trace": [_serialize_op(op) for op in ops],
            }

    def reset(self) -> dict[str, Any]:
        with self.lock:
            if not isinstance(self.memory, LocalMemory):
                raise ValueError(
                    "Reset is only available for LocalMemory. Remote Meko datapacks are not wiped by this UI."
                )
            self.memory = LocalMemory()
            return {"action": "reset", "state": self._state_unlocked()}


def _default_port() -> int:
    raw = os.environ.get("PORT", "8000").strip()
    try:
        port = int(raw)
    except ValueError:
        return 8000
    return port if 1 <= port <= 65535 else 8000


def _trust_proxy_enabled() -> bool:
    return os.environ.get("TRUST_PROXY", "").strip().lower() in ("1", "true", "yes")


def _make_handler(
    app: ShopApp,
    limiter: _RateLimiter,
    allowed_origins: set[str],
    trust_proxy: bool = False,
) -> type[BaseHTTPRequestHandler]:
    class ShopHandler(BaseHTTPRequestHandler):
        server_version = "ShopMemory"
        sys_version = ""
        timeout = 15

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            # Keep server output concise unless debugging.
            pass

        def _client_ip(self) -> str:
            if trust_proxy:
                fwd = self.headers.get("X-Forwarded-For", "")
                if fwd:
                    # Use the rightmost hop appended by the trusted proxy to avoid client spoofing.
                    hops = [h.strip() for h in fwd.split(",") if h.strip()]
                    if hops:
                        return hops[-1][:64]
            return self.client_address[0] if self.client_address else "unknown"

        def _origin_allowed(self, origin: str) -> tuple[bool, str]:
            norm = origin.strip().rstrip("/").lower()
            parsed = urlparse(norm)
            if parsed.scheme not in ("http", "https") or not parsed.netloc:
                return False, ""
            canonical = f"{parsed.scheme}://{parsed.netloc}"
            host_header = (self.headers.get("Host") or "").strip().lower()
            if host_header and parsed.netloc == host_header:
                return True, canonical
            if canonical in allowed_origins:
                return True, canonical
            return False, ""

        def _send_security_headers(self, cors_origin: str | None = None) -> None:
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.send_header("Content-Security-Policy", CSP_POLICY)
            if (self.headers.get("X-Forwarded-Proto") or "").lower() == "https":
                self.send_header("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
            if cors_origin:
                self.send_header("Access-Control-Allow-Origin", cors_origin)
                self.send_header("Vary", "Origin")

        def _send_json(
            self,
            status: int,
            body: dict[str, Any],
            *,
            extra_headers: dict[str, str] | None = None,
            cors_origin: str | None = None,
        ) -> None:
            data = json.dumps(body).encode("utf-8")
            try:
                self.send_response(status)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                if extra_headers:
                    for k, v in extra_headers.items():
                        self.send_header(k, v)
                self._send_security_headers(cors_origin=cors_origin)
                self.end_headers()
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def _send_file(self, path: Path, content_type: str) -> None:
            data = path.read_bytes()
            try:
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                self._send_security_headers()
                self.end_headers()
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def _check_rate_limit(self, bucket: str) -> None:
            ok, retry_after = limiter.allow(self._client_ip(), bucket)
            if not ok:
                self._send_json(
                    HTTPStatus.TOO_MANY_REQUESTS,
                    {"error": "Too many requests. Please wait a moment and try again."},
                    extra_headers={"Retry-After": str(retry_after)},
                )
                raise _HttpStatusError(HTTPStatus.TOO_MANY_REQUESTS, "rate_limited")

        def _read_json(self) -> dict[str, Any]:
            raw_len = self.headers.get("Content-Length", "0")
            try:
                length = int(raw_len)
            except ValueError as exc:
                raise ValueError("Invalid Content-Length header.") from exc
            if length < 0 or length > MAX_BODY_BYTES:
                raise _HttpStatusError(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "Request body is too large.")
            if length == 0:
                return {}
            ctype = (self.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
            if ctype and ctype != "application/json":
                raise _HttpStatusError(
                    HTTPStatus.UNSUPPORTED_MEDIA_TYPE,
                    "Content-Type must be application/json.",
                )
            body = self.rfile.read(length)
            if len(body) != length:
                raise ValueError("Incomplete request body.")
            try:
                parsed = json.loads(body.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                raise ValueError("Request body must be valid JSON.") from exc
            if not isinstance(parsed, dict):
                raise ValueError("Request body must be a JSON object.")
            return parsed

        def _handle_error(self, exc: Exception) -> None:
            if isinstance(exc, _HttpStatusError):
                if exc.status == HTTPStatus.TOO_MANY_REQUESTS:
                    return
                self._send_json(exc.status, {"error": exc.message})
            elif isinstance(exc, ValueError):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": redact_secrets(str(exc))})
            elif isinstance(exc, MekoNotConfigured):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            elif isinstance(exc, urllib.error.URLError):
                self._send_json(
                    HTTPStatus.BAD_GATEWAY,
                    {"error": "Could not reach Meko Cloud."},
                )
            elif isinstance(exc, RuntimeError):
                self._send_json(
                    HTTPStatus.BAD_GATEWAY,
                    {"error": redact_secrets(str(exc))},
                )
            else:
                self._send_json(
                    HTTPStatus.INTERNAL_SERVER_ERROR,
                    {"error": "Unexpected server error while handling request."},
                )

        def do_HEAD(self) -> None:  # noqa: N802
            if len(self.path) > MAX_PATH_BYTES:
                self.send_response(HTTPStatus.REQUEST_URI_TOO_LONG)
                self._send_security_headers()
                self.end_headers()
                return
            path = urlparse(self.path).path
            if path in ("/", "/index.html"):
                index_path = STATIC_DIR / "index.html"
                status = HTTPStatus.OK if index_path.is_file() else HTTPStatus.NOT_FOUND
                ctype = "text/html; charset=utf-8" if status == HTTPStatus.OK else "application/json; charset=utf-8"
            elif path == "/api/health":
                status = HTTPStatus.OK
                ctype = "application/json; charset=utf-8"
            else:
                status = HTTPStatus.NOT_FOUND
                ctype = "application/json; charset=utf-8"
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-store")
            self._send_security_headers()
            self.end_headers()

        def do_OPTIONS(self) -> None:  # noqa: N802
            origin = self.headers.get("Origin")
            if not origin:
                self.send_response(HTTPStatus.NO_CONTENT)
                self._send_security_headers()
                self.end_headers()
                return
            allowed, canonical = self._origin_allowed(origin)
            if not allowed:
                self._send_json(HTTPStatus.FORBIDDEN, {"error": "Origin not allowed."})
                return
            self.send_response(HTTPStatus.NO_CONTENT)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Max-Age", "300")
            self._send_security_headers(cors_origin=canonical)
            self.end_headers()

        def do_GET(self) -> None:  # noqa: N802
            if len(self.path) > MAX_PATH_BYTES:
                self._send_json(HTTPStatus.REQUEST_URI_TOO_LONG, {"error": "Request URI is too long."})
                return
            parsed = urlparse(self.path)
            path = parsed.path

            if path == "/favicon.ico":
                self.send_response(HTTPStatus.NO_CONTENT)
                self._send_security_headers()
                self.end_headers()
                return

            if path == "/" or path == "/index.html":
                index_path = STATIC_DIR / "index.html"
                if not index_path.is_file():
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "UI assets missing."})
                    return
                self._send_file(index_path, "text/html; charset=utf-8")
                return

            if path.startswith("/static/"):
                rel = path[len("/static/") :]
                if not SAFE_FILENAME_RE.match(rel):
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Asset not found."})
                    return
                target = (STATIC_DIR / rel).resolve()
                try:
                    target.relative_to(STATIC_DIR.resolve())
                except ValueError:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Asset not found."})
                    return
                content_type = ALLOWED_STATIC_TYPES.get(target.suffix.lower())
                if not content_type or not target.is_file():
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Asset not found."})
                    return
                self._send_file(target, content_type)
                return

            try:
                origin = self.headers.get("Origin")
                cors_origin = None
                if origin:
                    allowed, canonical = self._origin_allowed(origin)
                    if allowed:
                        cors_origin = canonical
                if path == "/api/health":
                    self._send_json(HTTPStatus.OK, {"ok": True, "backend": app.memory.name}, cors_origin=cors_origin)
                elif path == "/api/state":
                    self._check_rate_limit("read")
                    self._send_json(HTTPStatus.OK, app.state(), cors_origin=cors_origin)
                elif path == "/api/search":
                    self._check_rate_limit("write")
                    qs = parse_qs(parsed.query)
                    query = (qs.get("q") or [""])[0]
                    raw_limit = (qs.get("limit") or ["10"])[0]
                    try:
                        limit = int(raw_limit)
                    except ValueError as exc:
                        raise ValueError("limit must be a whole number.") from exc
                    self._send_json(HTTPStatus.OK, app.search(query, limit=limit), cors_origin=cors_origin)
                else:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Route not found."})
            except Exception as exc:  # noqa: BLE001
                self._handle_error(exc)

        def do_POST(self) -> None:  # noqa: N802
            if len(self.path) > MAX_PATH_BYTES:
                self._send_json(HTTPStatus.REQUEST_URI_TOO_LONG, {"error": "Request URI is too long."})
                return
            parsed = urlparse(self.path)
            path = parsed.path
            try:
                origin = self.headers.get("Origin")
                cors_origin = None
                if origin:
                    allowed, canonical = self._origin_allowed(origin)
                    if not allowed:
                        raise _HttpStatusError(HTTPStatus.FORBIDDEN, "Origin not allowed.")
                    cors_origin = canonical
                self._check_rate_limit("write")
                payload = self._read_json()
                if path == "/api/bill":
                    self._send_json(HTTPStatus.OK, app.create_bill(payload), cors_origin=cors_origin)
                elif path == "/api/correction":
                    self._send_json(HTTPStatus.OK, app.correct_pay_day(payload), cors_origin=cors_origin)
                elif path == "/api/stock":
                    self._send_json(HTTPStatus.OK, app.check_stock(payload), cors_origin=cors_origin)
                elif path == "/api/remind":
                    self._send_json(HTTPStatus.OK, app.remind(payload), cors_origin=cors_origin)
                elif path == "/api/demo":
                    self._send_json(HTTPStatus.OK, app.run_demo(), cors_origin=cors_origin)
                elif path == "/api/reset":
                    self._send_json(HTTPStatus.OK, app.reset(), cors_origin=cors_origin)
                else:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Route not found."})
            except Exception as exc:  # noqa: BLE001
                self._handle_error(exc)

    return ShopHandler


def create_server(
    host: str = "127.0.0.1",
    port: int = 8000,
    memory: LocalMemory | MekoMemory | None = None,
    *,
    rate_limit_read: int = DEFAULT_READ_RATE_LIMIT,
    rate_limit_write: int = DEFAULT_WRITE_RATE_LIMIT,
    trust_proxy: bool | None = None,
) -> ThreadingHTTPServer:
    """Create the HTTP server bound to host:port using the provided or default memory."""
    app = ShopApp(memory=memory)
    limiter = _RateLimiter(read_limit=rate_limit_read, write_limit=rate_limit_write)
    allowed_origins = _parse_allowed_origins()
    resolved_trust = _trust_proxy_enabled() if trust_proxy is None else trust_proxy
    return ThreadingHTTPServer((host, port), _make_handler(app, limiter, allowed_origins, trust_proxy=resolved_trust))


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Run the Shop Memory web interface.")
    parser.add_argument("--host", default="127.0.0.1", help="Host interface to bind (default: 127.0.0.1)")
    parser.add_argument(
        "--port",
        type=int,
        default=_default_port(),
        help="Port to listen on (default: $PORT or 8000)",
    )
    args = parser.parse_args(argv)
    if not (1 <= args.port <= 65535):
        parser.error("--port must be between 1 and 65535")

    server = create_server(host=args.host, port=args.port)
    host, port = server.server_address[:2]
    print(f"Shop Memory web UI listening on http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
