"""Contract tests for the agent decision schema (contracts/agent.md)."""

from __future__ import annotations

from travel_assistant_speckit.agents.decision import parse_decision


def test_parse_valid_decision():
    decision = parse_decision(
        '{"action": "generate", "reply": "好的", "slots": {"destination": "东京", "travelers": 2}}'
    )

    assert decision.action == "generate"
    assert decision.reply == "好的"
    assert decision.slots.destination == "东京"
    assert decision.slots.travelers == 2


def test_action_is_enumerated():
    decision = parse_decision('{"action": "nonsense", "reply": "x", "slots": {}}')

    assert decision.action == "ask"
    assert decision.reply == "x"


def test_bad_json_falls_back_to_ask():
    decision = parse_decision("no json here")

    assert decision.action == "ask"
    assert decision.reply


def test_slots_whitelist_ignores_unknown_keys():
    decision = parse_decision(
        '{"action": "ask", "reply": "x", "slots": {"destination": "东京", "hack": "x"}}'
    )

    assert "hack" not in decision.as_slots_dict()
    assert decision.as_slots_dict()["destination"] == "东京"


def test_empty_reply_falls_back():
    decision = parse_decision('{"action": "ask", "reply": "", "slots": {}}')

    assert decision.action == "ask"
    assert decision.reply