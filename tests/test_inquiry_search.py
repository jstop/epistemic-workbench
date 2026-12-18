"""No real CLI prompts. Verify the account boundary and source checks."""
import json
from pathlib import Path
import subprocess
from unittest.mock import MagicMock

import pytest

from epist import inquiry_search as lookup


URL = "https://example.org/trails"
LOGIN = b"Logged in using ChatGPT\n"


def item(kind, **data):
    return dict(type="item.completed", item=dict(type=kind, **data))


def events(url=URL):
    page = dict(title="Test trail", finding="Access requires a pass.", url=url)
    return [
        dict(type="thread.started"),
        item("web_search", action={"type":"search", "query":"trail access"}),
        item("web_search", action={"type":"open_page", "url":url}),
        item("agent_message", text=json.dumps(dict(sources=[page, page])), phase="final_answer"),
        dict(type="turn.completed"),
    ]


def stream(items):
    return b"\n".join(json.dumps(e).encode() for e in items)


def completed(code=0, stdout=b"", stderr=LOGIN):
    return subprocess.CompletedProcess([], code, stdout, stderr)


@pytest.fixture
def runner(monkeypatch):
    fake = MagicMock()
    monkeypatch.setattr(lookup.shutil, "which", lambda name: "/bin/codex")
    monkeypatch.setattr(lookup.subprocess, "run", fake)
    for key in ("OPENAI_API_KEY", "ANTHROPIC_API_KEY", "CODEX_API_KEY", "CODEX_HOME",
                "OPENAI_BASE_URL", "CODEX_ACCESS_TOKEN", "EPIST_INQUIRY", "EPISTEME_TOKEN"):
        monkeypatch.setenv(key, "never-send-this")
    return fake


def test_chatgpt_only_isolated_invocation(runner):
    question = "Which trails allow hikers?"
    def run(cmd, **kwargs):
        assert "never-send-this" not in str((cmd, kwargs))
        assert lookup.AUTH_STORE in cmd
        assert kwargs["cwd"] != str(Path.cwd())
        if cmd[-2:] == ["login", "status"]:
            return completed()
        for flag in ("--search", "--ignore-user-config", "--no-subagents", "--ephemeral",
                     "read-only", 'forced_login_method="chatgpt"', 'model_provider="openai"'):
            assert flag in cmd
        assert not kwargs.get("shell") and cmd[-1] == "-"
        assert question not in str(cmd)
        assert kwargs["input"].decode() == lookup.TASK + json.dumps(question)
        assert json.loads(Path(cmd[cmd.index("--output-schema") + 1]).read_text()) == lookup.SCHEMA
        for tool in ("apps", "plugins", "shell_tool", "hooks", "unified_exec", "browser_use"):
            assert cmd[cmd.index(tool) - 1] == "--disable"
        return completed(stdout=stream(events()))
    runner.side_effect = run
    assert lookup.enabled()
    result = lookup.search(question)
    assert runner.call_count == 3
    assert result["query"] == question and result["model"] == "Codex (ChatGPT)"
    assert result["summary"] == "Access requires a pass. [1]"
    assert result["sources"] == [{"title":"Test trail", "url":URL}]


@pytest.mark.parametrize("response", [
    completed(stderr=b"Logged in using an API key - secret"), completed(stderr=b"Not logged in"),
    completed(1), completed(stderr=b"Logged in using ChatGPT-like proxy"),
    OSError("secret"), subprocess.TimeoutExpired(["secret"], 8),
])
def test_non_chatgpt_never_runs_a_prompt(runner, response):
    runner.side_effect = [response, response]
    assert not lookup.enabled()
    with pytest.raises(ValueError, match="signed in with ChatGPT"):
        lookup.search("Any public evidence?")
    assert all(c.args[0][-2:] == ["login", "status"] for c in runner.call_args_list)


def test_absent_binary_and_guarded_input(runner, monkeypatch):
    monkeypatch.setattr(lookup.shutil, "which", lambda name: None)
    for query in ("", " ", "two\nlines", "a" * 501, False, {"text": "private"}, "valid question"):
        with pytest.raises(ValueError):
            lookup.search(query)
    assert not lookup.enabled()
    runner.assert_not_called()


@pytest.mark.parametrize("url", [
    "http://", "//some.example.org", "javascript:alert(1)", "data:text/html,text", "file:///private",
    "https://127.0.0.1/", "http://localhost/", "https://user@example.org", "https://bad host.example",
    "https://example.org\n", "https://example.org:90000", "https://[::1", "https://a.example.org\\x",
    "https://example.org/" + "x" * 2048,
])
def test_no_unusable_sources(runner, url):
    runner.side_effect = [completed(), completed(stdout=stream(events(url)))]
    with pytest.raises(ValueError, match="No usable"):
        lookup.search("Public question")


@pytest.mark.parametrize("mutate", [
    lambda items: items.pop(1),
    lambda items: items.pop(2),
    lambda items: items.pop(),
    lambda items: items[2]["item"]["action"].update(url="https://other.example.org"),
    lambda items: items[3]["item"].update(phase="commentary"),
    lambda items: items[3]["item"].update(text="plain response"),
    lambda items: items[-1].update(type="turn.failed"),
    lambda items: items.insert(2, item("command_execution")),
    lambda items: items.insert(2, item("mcp_tool_call")),
])
def test_failed_or_incomplete_search_cannot_create_a_reference(runner, mutate):
    data = events()
    mutate(data)
    runner.side_effect = [completed(), completed(stdout=stream(data))]
    with pytest.raises(ValueError, match="No usable"):
        lookup.search("Public question")


@pytest.mark.parametrize("failure", [completed(1, b"secret"), OSError("secret"),
                                     subprocess.TimeoutExpired(["secret"], 2)])
def test_no_fallback_and_no_cli_error_disclosure(runner, failure):
    runner.side_effect = [completed(), failure]
    with pytest.raises(ValueError) as exc:
        lookup.search("What is the evidence?")
    assert "secret" not in str(exc.value)
    assert runner.call_count == 2
