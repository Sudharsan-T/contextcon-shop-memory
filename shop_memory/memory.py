"""Shared memory for the three shop agents.

One interface, two backends:

* LocalMemory  - in process store used for the demo and tests. No key needed.
* MekoMemory   - real adapter for Meko Cloud. It only runs when the user sets
                 MEKO_API_KEY and MEKO_DATAPACK_ID. It never pretends to call
                 Meko when those are missing.

Meko facts used here, from the official docs (docs.mekodata.ai):
* Agents connect to one MCP endpoint: https://mcp.mekodata.ai/mcp
* The API key comes from Settings > API Keys and starts with mko_tkn_
* Every project gets one datapack. Agents that share a datapack share memory.
  agent_id records who wrote a memory. It does not filter search results.
* memory_add stores a fact. memory_search and context_search recall facts.
  Memory add and search live on the MCP server, not the REST API.
* The REST API at https://api.mekodata.ai/api/v1 manages datapacks.
  It needs an Authorization Bearer header and a User-Agent header.
"""

from __future__ import annotations

import json
import os
import re
import time
import urllib.parse
import urllib.request
from dataclasses import dataclass, field

MEKO_MCP_URL = "https://mcp.mekodata.ai/mcp"
MEKO_REST_BASE = "https://api.mekodata.ai/api/v1"

_SECRET_PATTERNS = (
    re.compile(r"mko_tkn_[A-Za-z0-9_\-]+"),
    re.compile(r"(?i)bearer\s+[A-Za-z0-9_\-\.]{8,}"),
)
_LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}
_SAFE_DATAPACK_RE = re.compile(r"^[A-Za-z0-9._-]+$")


def redact_secrets(text: str) -> str:
    """Scrub token-like values from error strings before logging or returning."""
    out = str(text)
    for pat in _SECRET_PATTERNS:
        out = pat.sub("[REDACTED]", out)
    return out


def _validate_endpoint_url(url: str) -> str:
    """Allow https endpoints, or http strictly for loopback test hosts."""
    parsed = urllib.parse.urlparse(url)
    scheme = parsed.scheme.lower()
    host = (parsed.hostname or "").lower()
    if scheme == "https" and host:
        return url
    if scheme == "http" and host in _LOOPBACK_HOSTS:
        return url
    raise ValueError("Meko endpoint URL must use https (or loopback http for local tests).")


@dataclass
class Memory:
    agent: str
    kind: str
    text: str
    seq: int = 0

    @property
    def facts(self) -> dict:
        """Read key=value facts stored inside the memory text.

        Keeping facts inside the text means the same record works in the
        local store and in Meko, where only the text comes back.
        """
        out = {}
        for key, value in re.findall(r"(\w+)=([^\s]+)", self.text):
            out[key] = value
        return out


@dataclass
class MemoryOp:
    """One recorded write or retrieval against the shared memory store.

    ``mcp_tool`` names the Meko MCP tool (``memory_add`` or ``memory_search``)
    that corresponds to the operation. ``backend`` honestly records whether
    that call hit ``local`` memory or ``meko`` Cloud.
    """

    op_id: int
    op: str
    mcp_tool: str
    backend: str
    agent: str
    detail: str
    result_count: int
    matched_seqs: list[int] = field(default_factory=list)
    source_agents: list[str] = field(default_factory=list)
    elapsed_ms: float = 0.0


class LocalMemory:
    """Simple shared store. Every agent reads and writes the same list."""

    name = "local"

    def __init__(self) -> None:
        self.records: list[Memory] = []
        self._ops: list[MemoryOp] = []

    def remember(self, agent: str, kind: str, text: str) -> Memory:
        started = time.perf_counter()
        record = Memory(agent=agent, kind=kind, text=text, seq=len(self.records) + 1)
        self.records.append(record)
        self._ops.append(
            MemoryOp(
                op_id=len(self._ops) + 1,
                op="remember",
                mcp_tool="memory_add",
                backend=self.name,
                agent=agent,
                detail=kind,
                result_count=1,
                matched_seqs=[record.seq],
                source_agents=[agent],
                elapsed_ms=round((time.perf_counter() - started) * 1000, 3),
            )
        )
        return record

    def recall(self, query: str, limit: int = 10, agent: str = "") -> list[Memory]:
        started = time.perf_counter()
        words = {w.lower() for w in re.findall(r"\w+", query) if len(w) > 2}
        scored = []
        for record in self.records:
            haystack = f"{record.kind} {record.text}".lower()
            score = sum(1 for w in words if w in haystack)
            if score:
                scored.append((score, record.seq, record))
        scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
        results = [record for _, _, record in scored[:limit]]
        self._ops.append(
            MemoryOp(
                op_id=len(self._ops) + 1,
                op="recall",
                mcp_tool="memory_search",
                backend=self.name,
                agent=agent or "caller",
                detail=query,
                result_count=len(results),
                matched_seqs=[r.seq for r in results],
                source_agents=sorted({r.agent for r in results}),
                elapsed_ms=round((time.perf_counter() - started) * 1000, 3),
            )
        )
        return results

    def all(self) -> list[Memory]:
        return list(self.records)

    def ops(self) -> list[MemoryOp]:
        return list(self._ops)

    def status(self) -> str:
        return "local memory (in-process). Meko is not connected. No Meko call was made."


def missing_meko_env() -> list[str]:
    """Return missing Meko environment variable names (never values)."""
    missing = []
    if not os.environ.get("MEKO_API_KEY"):
        missing.append("MEKO_API_KEY")
    if not os.environ.get("MEKO_DATAPACK_ID"):
        missing.append("MEKO_DATAPACK_ID")
    return missing


class MekoNotConfigured(RuntimeError):
    pass


@dataclass
class MekoMemory:
    """Adapter that talks to Meko over MCP.

    This is the only place in the project that knows Meko exists.
    Agents never import this class directly. They use remember and recall.
    """

    api_key: str = field(default_factory=lambda: os.environ.get("MEKO_API_KEY", ""))
    datapack_id: str = field(
        default_factory=lambda: os.environ.get("MEKO_DATAPACK_ID", "")
    )
    mcp_url: str = MEKO_MCP_URL
    name: str = "meko"
    _seq: int = 0
    _local_trace: list[Memory] = field(default_factory=list)
    _seq_by_text: dict[str, int] = field(default_factory=dict)
    _ops: list[MemoryOp] = field(default_factory=list)

    def _require_config(self) -> None:
        missing = []
        if not self.api_key:
            missing.append("MEKO_API_KEY")
        if not self.datapack_id:
            missing.append("MEKO_DATAPACK_ID")
        if missing:
            raise MekoNotConfigured(
                "Meko is not set up. Missing " + " and ".join(missing) + ". "
                "Create a free account, make a datapack, make an API key, "
                "then set both values in your environment."
            )

    def _call_tool(self, tool: str, arguments: dict) -> dict:
        self._require_config()
        endpoint = _validate_endpoint_url(self.mcp_url)
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": tool, "arguments": arguments},
        }
        request = urllib.request.Request(
            endpoint,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
                "Accept": "application/json, text/event-stream",
                "User-Agent": "contextcon-shop-memory/1.0",
            },
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read().decode("utf-8", "replace")
        parsed = _parse_mcp_response(raw)
        if isinstance(parsed.get("error"), dict):
            msg = redact_secrets(parsed["error"].get("message") or str(parsed["error"]))
            raise RuntimeError(f"Meko MCP error: {msg}")
        result_obj = parsed.get("result")
        if isinstance(result_obj, dict) and result_obj.get("isError"):
            content = result_obj.get("content") or []
            msg = next(
                (str(part.get("text")) for part in content if isinstance(part, dict) and part.get("text")),
                "Meko tool returned an error.",
            )
            raise RuntimeError(f"Meko MCP tool error: {redact_secrets(msg)}")
        return parsed

    def remember(self, agent: str, kind: str, text: str) -> Memory:
        self._require_config()
        started = time.perf_counter()
        self._seq += 1
        full_text = f"[{kind}] {text}"
        self._call_tool(
            "memory_add",
            {
                "text": full_text,
                "agent_id": agent,
                "datapack_id": self.datapack_id,
                "metadata": {"kind": kind, "app": "contextcon-shop-memory"},
            },
        )
        record = Memory(agent=agent, kind=kind, text=text, seq=self._seq)
        self._local_trace.append(record)
        self._seq_by_text[full_text] = record.seq
        self._ops.append(
            MemoryOp(
                op_id=len(self._ops) + 1,
                op="remember",
                mcp_tool="memory_add",
                backend=self.name,
                agent=agent,
                detail=kind,
                result_count=1,
                matched_seqs=[record.seq],
                source_agents=[agent],
                elapsed_ms=round((time.perf_counter() - started) * 1000, 3),
            )
        )
        return record

    def recall(self, query: str, limit: int = 10, agent: str = "") -> list[Memory]:
        self._require_config()
        started = time.perf_counter()
        arguments: dict = {
            "query": query,
            "limit": limit,
            "datapack_id": self.datapack_id,
        }
        if agent:
            arguments["agent_id"] = agent
        result = self._call_tool("memory_search", arguments)
        records = []
        for index, item in enumerate(_extract_results(result)):
            text = str(item.get("text") or item.get("content") or "")
            kind_match = re.match(r"\[(\w+)\]\s*(.*)", text, re.S)
            kind = kind_match.group(1) if kind_match else "memory"
            body = kind_match.group(2) if kind_match else text
            matched_seq = self._seq_by_text.get(text)
            records.append(
                Memory(
                    agent=str(item.get("agent_id") or "meko"),
                    kind=kind,
                    text=body,
                    seq=matched_seq if matched_seq is not None else index + 1,
                )
            )
        self._ops.append(
            MemoryOp(
                op_id=len(self._ops) + 1,
                op="recall",
                mcp_tool="memory_search",
                backend=self.name,
                agent=agent or "caller",
                detail=query,
                result_count=len(records),
                matched_seqs=[r.seq for r in records],
                source_agents=sorted({r.agent for r in records}),
                elapsed_ms=round((time.perf_counter() - started) * 1000, 3),
            )
        )
        return records

    def all(self) -> list[Memory]:
        # Only what this process wrote. Full listing in Meko is memory_get_all.
        return list(self._local_trace)

    def ops(self) -> list[MemoryOp]:
        return list(self._ops)

    def check_datapack(self) -> dict:
        """Read the datapack through the REST API to prove the key works."""
        self._require_config()
        if not _SAFE_DATAPACK_RE.match(self.datapack_id):
            raise ValueError("MEKO_DATAPACK_ID contains unexpected characters.")
        safe_id = urllib.parse.quote(self.datapack_id, safe="")
        url = _validate_endpoint_url(f"{MEKO_REST_BASE}/datapacks/{safe_id}")
        request = urllib.request.Request(
            url,
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "User-Agent": "contextcon-shop-memory/1.0",
            },
        )
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))

    def status(self) -> str:
        if self.api_key and self.datapack_id:
            return "Meko is set up. Calls go to the Meko MCP endpoint."
        return "Meko is not set up yet. No Meko call will be made."


def _parse_mcp_response(raw: str) -> dict:
    """MCP replies can be plain JSON or server sent events. Handle both."""
    raw = raw.strip()
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        pass
    for line in raw.splitlines():
        line = line.strip()
        if line.startswith("data:"):
            try:
                return json.loads(line[5:].strip())
            except json.JSONDecodeError:
                continue
    raise RuntimeError("Could not read the Meko reply.")


def _extract_results(result: dict) -> list[dict]:
    """Pull memory rows out of the shapes an MCP tool reply can take."""
    if isinstance(result.get("results"), list):
        return result["results"]
    content = result.get("result", {}).get("content", [])
    for part in content:
        text = part.get("text") if isinstance(part, dict) else None
        if not text:
            continue
        try:
            parsed = json.loads(text)
        except (json.JSONDecodeError, TypeError):
            return [{"text": text}]
        if isinstance(parsed, dict) and isinstance(parsed.get("results"), list):
            return parsed["results"]
        if isinstance(parsed, list):
            return parsed
    structured = result.get("result", {}).get("structuredContent", {})
    if isinstance(structured.get("results"), list):
        return structured["results"]
    return []


def make_memory() -> LocalMemory | MekoMemory:
    """Use Meko only when both values are present. Else stay local and say so."""
    if os.environ.get("MEKO_API_KEY") and os.environ.get("MEKO_DATAPACK_ID"):
        return MekoMemory()
    return LocalMemory()
