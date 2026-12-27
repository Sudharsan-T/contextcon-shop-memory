# Shop Memory

Three small agents run one small shop. They never message each other directly; instead, they share one memory store so what one agent learns, the other two can immediately read.

## Why it was built

In a small shop, the bill book, stock list and reminder notes live in different places, so customers get nudged on the wrong day or for the wrong amount. This project was built for ContextCon (source notes list the deadline as 18 Jan 2027 at 1.29 pm IST) to show three focused agents coordinating solely through a shared memory layer, with a clear trace of every decision.

## What it does

* `BillAgent` creates a bill, saves what the customer owes, and records pay day corrections.
* `StockAgent` reads bills from shared memory and flags low stock when remaining quantity is low.
* `ReminderAgent` reads the latest bill and correction from shared memory, holds the reminder until the updated pay day, and sends the right amount and delivery time on that day.
* Every decision writes a short trace back to shared memory.
* Uses `LocalMemory` when no Meko credentials are set, and `MekoMemory` (MCP endpoint at `https://mcp.mekodata.ai/mcp`) when `MEKO_API_KEY` and `MEKO_DATAPACK_ID` are provided.

## Tech used

* Python standard library only (zero external packages needed for the local demo and tests)
* Meko MCP adapter in `shop_memory/memory.py` written from the official Meko docs (notes in `docs/meko-notes.md`, read 26 Dec 2026)
* `unittest` for story and Meko boundary tests in `tests/test_shop.py`

## How to run it

Run the local demo with no keys or network access:

```bash
python3 -m shop_memory.demo
```

To run against a real Meko account and datapack, copy `.env.example` names into your shell and run the same command:

```bash
export MEKO_API_KEY=your_key_here
export MEKO_DATAPACK_ID=your_datapack_id_here
python3 -m shop_memory.demo
```

## How to test it

```bash
python3 -m unittest discover -s tests -v
```

## Current status and limits

* All 16 tests pass offline with no keys.
* Exact verified offline proof output and live Meko blocker: [docs/offline-proof.md](docs/offline-proof.md).
* The local demo clearly states that it is using local memory and not connected to Meko.
* `MekoMemory` refuses to fake success when keys are missing. It was written from the official Meko documentation and has not yet been tested live against a real Meko API key and datapack.
* Agent logic is deterministic Python tailored to the shop scenario, not a language model.

## Licence

MIT. See `LICENSE`.
