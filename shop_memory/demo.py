"""One short story that shows why shared memory matters.

Run it with: python3 -m shop_memory.demo
No key is needed. With Meko values set, the same story uses Meko.
"""

import re

from .agents import BillAgent, ReminderAgent, StockAgent
from .memory import make_memory, missing_meko_env


def run(memory=None):
    memory = memory or make_memory()
    bill = BillAgent(memory)
    stock = StockAgent(memory)
    reminder = ReminderAgent(memory)
    lines = []

    lines.append(f"Memory: {memory.status()}")
    if memory.name == "local":
        missing = missing_meko_env()
        if missing:
            lines.append(
                f"Missing Meko env vars: {', '.join(missing)}. "
                "Export both to switch to live Meko Cloud MCP."
            )
    lines.append("")
    lines.append("Day one. Ravi buys rice at the shop.")
    result = bill.create_bill(
        customer="Ravi", item="rice", qty=5, price_each=60,
        paid=100, pay_day="Thursday", delivery="evening",
    )
    lines.append(
        f"Bill agent: total {result['total']} rupees, paid 100, "
        f"{result['due']} rupees pending. Ravi said Thursday."
    )
    lines.append("")
    lines.append("Ravi corrects the shop. He gets salary on Friday.")
    bill.correct_pay_day("Ravi", "Friday")
    lines.append("Bill agent saves the correction once.")
    lines.append("")
    lines.append("The stock agent was never told any of this directly.")
    check = stock.check_stock("rice", stock_left=8)
    lines.append(
        f"Stock agent reads shared memory. Rice sold: {check['sold']}. "
        f"Left: {check['stock_left']}. Low: {check['low']}. "
        f"Keep {check['reserve']} aside for the regular customer."
    )
    lines.append("")
    lines.append("Thursday. The reminder agent checks before sending.")
    early = reminder.remind("Ravi", today="Thursday")
    lines.append(f"Reminder agent: {early['message']}")
    lines.append("")
    lines.append("Friday. Now the reminder goes out.")
    on_day = reminder.remind("Ravi", today="Friday")
    lines.append(f"Reminder agent: {on_day['message']}")
    lines.append("")
    lines.append("Shared memory trace. Every agent wrote here. Every agent read here.")
    for record in memory.all():
        clean = re.sub(r"\s+\w+=[^\s]+", "", record.text)
        lines.append(f"{record.seq}. {record.agent} [{record.kind}] {clean}")
    recall_ops = [op for op in memory.ops() if op.op == "recall"]
    if recall_ops:
        lines.append("")
        mode_note = (
            "live Meko MCP memory_search"
            if memory.name == "meko"
            else "local mirror of memory_search; no Meko call made"
        )
        lines.append(f"Retrieval evidence ({mode_note}).")
        for op in recall_ops:
            seqs = ", ".join(f"#{s}" for s in op.matched_seqs) or "none"
            sources = ", ".join(op.source_agents) or "none"
            lines.append(
                f"{op.op_id}. {op.agent} -> {op.mcp_tool}(\"{op.detail}\") "
                f"read [{seqs}] from [{sources}] ({op.elapsed_ms:.2f} ms)"
            )
    return "\n".join(lines)


if __name__ == "__main__":
    print(run())
