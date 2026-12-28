"""Three small shop agents. They never call each other.

Each agent only reads and writes the shared memory. That is the whole point.
What the bill agent learns today, the stock agent and the reminder agent
already know tomorrow.
"""

from __future__ import annotations

import time


def _record_ts_key(record) -> int:
    raw = record.facts.get("ts")
    if raw is None:
        return record.seq
    try:
        return int(raw)
    except (TypeError, ValueError):
        return record.seq


def latest(records, kind):
    """Newest record of one kind. A correction wins over an old fact.

    The time stamp travels inside the memory text, so this still works
    when the record comes back from Meko search in relevance order.
    """
    matches = [r for r in records if r.kind == kind]
    if not matches:
        return None
    return max(matches, key=_record_ts_key)


class BillAgent:
    name = "bill_agent"

    def __init__(self, memory):
        self.memory = memory

    def create_bill(self, customer, item, qty, price_each, paid, pay_day, delivery):
        total = qty * price_each
        due = total - paid
        self.memory.remember(
            self.name,
            "bill",
            f"{customer} bought {qty} {item}. Total {total} rupees. "
            f"Paid {paid} rupees. customer={customer} item={item} qty={qty} "
            f"total={total} due={due} pay_day={pay_day} delivery={delivery} ts={time.time_ns()}",
        )
        self.memory.remember(
            self.name,
            "preference",
            f"{customer} pays on {pay_day} and wants {delivery} delivery. "
            f"customer={customer} pay_day={pay_day} delivery={delivery} ts={time.time_ns()}",
        )
        return {"customer": customer, "item": item, "total": total, "due": due}

    def correct_pay_day(self, customer, new_day):
        """The customer corrects us once. Every agent must learn it."""
        records = [
            r for r in self.memory.recall(f"{customer} preference pay_day", agent=self.name)
            if r.facts.get("customer") == customer
        ]
        old = latest(records, "preference")
        delivery = old.facts.get("delivery", "evening") if old else "evening"
        self.memory.remember(
            self.name,
            "preference",
            f"Correction. {customer} pays on {new_day}, not earlier. "
            f"customer={customer} pay_day={new_day} delivery={delivery} ts={time.time_ns()}",
        )
        return new_day


class StockAgent:
    name = "stock_agent"

    def __init__(self, memory):
        self.memory = memory

    def check_stock(self, item, stock_left, low_at=10):
        bills = [
            r for r in self.memory.recall(f"{item} bill qty", agent=self.name)
            if r.kind == "bill" and r.facts.get("item") == item
        ]
        sold = sum(int(r.facts.get("qty", 0)) for r in bills)
        usual = max((int(r.facts.get("qty", 0)) for r in bills), default=0)
        low = stock_left <= low_at
        if low:
            self.memory.remember(
                self.name,
                "stock_alert",
                f"{item} is running low. Only {stock_left} left after selling {sold}. "
                f"Order more soon and keep {usual} aside for the regular customer. "
                f"item={item} stock_left={stock_left} sold={sold} reserve={usual}",
            )
        return {"item": item, "stock_left": stock_left, "sold": sold, "low": low, "reserve": usual}


class ReminderAgent:
    name = "reminder_agent"

    def __init__(self, memory):
        self.memory = memory

    def remind(self, customer, today):
        records = [
            r for r in self.memory.recall(f"{customer} bill preference due pay_day", agent=self.name)
            if r.facts.get("customer") == customer
        ]
        bill = latest(records, "bill")
        preference = latest(records, "preference")
        if bill is None:
            return {"sent": False, "reason": f"No bill found for {customer}."}
        due = int(bill.facts.get("due", 0))
        pay_day = (preference or bill).facts.get("pay_day", "")
        delivery = (preference or bill).facts.get("delivery", "evening")
        if due <= 0:
            message = f"{customer} has paid in full. No reminder needed."
            sent = False
        elif today != pay_day:
            message = (
                f"Hold the reminder. {customer} pays on {pay_day}. "
                f"Today is {today}. Asking early will only annoy them."
            )
            sent = False
        else:
            message = (
                f"Hi {customer}, {due} rupees is pending for the {bill.facts.get('item')}. "
                f"Pay today if you can. We will deliver in the {delivery} as you like."
            )
            sent = True
        self.memory.remember(
            self.name,
            "decision",
            f"{message} customer={customer} today={today} pay_day={pay_day} due={due} sent={str(sent).lower()}",
        )
        return {"sent": sent, "message": message, "due": due, "pay_day": pay_day}
