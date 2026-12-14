"""OAuth for ChatGPT, which can connect to an MCP server no other way.

ChatGPT gets its own process (EPISTEME_OAUTH=chatgpt, EPISTEMIC_AGENT=chatgpt),
so what it writes is attributed to agent:chatgpt: the actor is a property of the
channel, as everywhere else. That process serves /chatgpt/mcp and the few OAuth
routes below, and refuses every other path.

The owner approves a connection by typing the Episteme access key (EPISTEME_TOKEN)
on our own page; ChatGPT never sees it. What ChatGPT holds is a short-lived token
good only for /chatgpt/mcp, never for /mcp or the web API. Changing EPISTEME_TOKEN
ends every connection; `python -m epist.oauth revoke` does so without changing it.

There is no client registration. ChatGPT names itself with a chatgpt.com URL
(a client ID metadata document), and codes are only ever sent to chatgpt.com.
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import html
import os
import re
import secrets
import sqlite3
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import parse_qsl, urlencode

from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, RedirectResponse
from starlette.routing import Route

from epist.auth import token as owner_key

MCP_PATH = "/chatgpt/mcp"
AUTHORIZE_PATH = "/chatgpt/oauth/authorize"
TOKEN_PATH = "/chatgpt/oauth/token"
RESOURCE_METADATA_PATH = "/.well-known/oauth-protected-resource"
SERVER_METADATA_PATH = "/.well-known/oauth-authorization-server"
SCOPE = "episteme"

CODE_TTL = 5 * 60
ACCESS_TTL = 60 * 60
REFRESH_TTL = 90 * 24 * 3600
ROTATION_GRACE = 60        # a refresh whose response was lost may be repeated this long
MAX_FORM = 16 * 1024

_CLIENT = re.compile(r"https://chatgpt\.com/oauth/(?:[A-Za-z0-9_-]+/)?client\.json")
_REDIRECT = re.compile(r"https://chatgpt\.com/(?:connector_platform_oauth_redirect|connector/oauth/[A-Za-z0-9_-]+)")
_CHALLENGE = re.compile(r"[A-Za-z0-9_-]{43}")
_PARAMS = ("response_type", "client_id", "redirect_uri", "state", "scope",
           "code_challenge", "code_challenge_method", "resource")


def _hash(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


def _same(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


def _key_id() -> str:
    """Ties a grant to the access key it was approved with."""
    return _hash("episteme-oauth:" + (owner_key() or ""))


class Grants:
    """Issued tokens, stored only as hashes. One grant is one approval by the owner."""

    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with self._db() as db:
            db.execute("""CREATE TABLE IF NOT EXISTS tokens (
                hash TEXT PRIMARY KEY, kind TEXT NOT NULL, grant_id TEXT NOT NULL,
                client_id TEXT NOT NULL, key_id TEXT NOT NULL,
                expires REAL NOT NULL, rotated REAL)""")
        self.path.chmod(0o600)

    @contextmanager
    def _db(self):
        db = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        db.row_factory = sqlite3.Row
        try:
            db.execute("BEGIN IMMEDIATE")
            yield db
            db.execute("COMMIT")
        except BaseException:
            if db.in_transaction:
                db.execute("ROLLBACK")
            raise
        finally:
            db.close()

    def _issue(self, db, client_id: str, grant_id: str) -> dict:
        now = time.time()
        access, refresh = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        db.execute("DELETE FROM tokens WHERE expires < ?", (now,))
        for value, kind, ttl in ((access, "access", ACCESS_TTL), (refresh, "refresh", REFRESH_TTL)):
            db.execute("INSERT INTO tokens VALUES (?,?,?,?,?,?,NULL)",
                       (_hash(value), kind, grant_id, client_id, _key_id(), now + ttl))
        return {"access_token": access, "token_type": "Bearer", "expires_in": ACCESS_TTL,
                "refresh_token": refresh, "scope": SCOPE}

    def _find(self, db, value: str, kind: str):
        return db.execute("SELECT * FROM tokens WHERE hash=? AND kind=? AND key_id=? AND expires>?",
                          (_hash(value), kind, _key_id(), time.time())).fetchone()

    def issue(self, client_id: str) -> dict:
        with self._db() as db:
            return self._issue(db, client_id, secrets.token_hex(16))

    def refresh(self, value: str, client_id: str) -> dict | None:
        with self._db() as db:
            row = self._find(db, value, "refresh")
            if row is None or row["client_id"] != client_id:
                return None
            now = time.time()
            if row["rotated"] is not None and now - row["rotated"] > ROTATION_GRACE:
                # An old refresh token came back: it has leaked, so end the connection.
                db.execute("DELETE FROM tokens WHERE grant_id=?", (row["grant_id"],))
                return None
            db.execute("UPDATE tokens SET rotated=COALESCE(rotated, ?) WHERE hash=?", (now, row["hash"]))
            return self._issue(db, client_id, row["grant_id"])

    def valid_access(self, value: str) -> bool:
        with self._db() as db:
            return self._find(db, value, "access") is not None

    def revoke_all(self) -> int:
        with self._db() as db:
            n = db.execute("SELECT COUNT(DISTINCT grant_id) FROM tokens").fetchone()[0]
            db.execute("DELETE FROM tokens")
            return n


def default_db() -> Path:
    explicit = os.environ.get("EPISTEME_OAUTH_DB", "").strip()
    if not explicit:
        raise RuntimeError("EPISTEME_OAUTH_DB must name the file that holds OAuth grants")
    return Path(explicit)


# chatgpt.com is in form-action because browsers apply it to the redirect after the form too.
_PAGE_HEADERS = {
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; "
                               "form-action 'self' https://chatgpt.com; frame-ancestors 'none'; base-uri 'none'",
    "X-Frame-Options": "DENY", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
}


def _page(body: str, status: int = 200) -> HTMLResponse:
    return HTMLResponse(f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Connect ChatGPT to Episteme</title>
<style>:root{{color-scheme:light dark}}body{{font:16px/1.5 system-ui,sans-serif;max-width:26rem;margin:12vh auto;padding:0 1.25rem}}
h1{{font-size:1.3rem}}label{{display:block;margin:1.25rem 0 .35rem}}input,button{{font:inherit;padding:.6rem .75rem;box-sizing:border-box}}
input{{width:100%}}button{{margin:1rem .5rem 0 0}}.error{{color:light-dark(#b00020,#ff8a80)}}</style></head>
<body>{body}</body></html>""", status_code=status, headers=_PAGE_HEADERS)


def _consent(params: dict, error: str = "") -> HTMLResponse:
    hidden = "".join(f'<input type="hidden" name="{k}" value="{html.escape(params[k], quote=True)}">'
                     for k in _PARAMS if k in params)
    err = f'<p class="error" role="alert">{html.escape(error)}</p>' if error else ""
    return _page(f"""<h1>Connect ChatGPT to Episteme?</h1>
<p>ChatGPT will be able to read and change your library and workspaces. Its writes are recorded as <b>agent:chatgpt</b>.</p>
<p>Continue only if you just started this from your own ChatGPT account.</p>
<form method="post" action="{AUTHORIZE_PATH}">{hidden}{err}
<label for="key">Episteme access key</label>
<input id="key" name="key" type="password" autocomplete="current-password" autofocus>
<button name="decision" value="allow">Connect</button><button name="decision" value="deny">Cancel</button></form>""",
                 401 if error else 200)


class OAuth:
    def __init__(self, public_url: str, grants: Grants):
        self.issuer = public_url.rstrip("/")
        self.resource = self.issuer + MCP_PATH
        self.grants = grants
        self.codes: dict[str, dict] = {}     # one process, five minutes: no need to store them

    # ── discovery ────────────────────────────────────────────────────
    async def resource_metadata(self, request: Request):
        return JSONResponse({"resource": self.resource, "authorization_servers": [self.issuer],
                             "scopes_supported": [SCOPE], "bearer_methods_supported": ["header"],
                             "resource_name": "Episteme"})

    async def server_metadata(self, request: Request):
        return JSONResponse({
            "issuer": self.issuer,
            "authorization_endpoint": self.issuer + AUTHORIZE_PATH,
            "token_endpoint": self.issuer + TOKEN_PATH,
            "response_types_supported": ["code"],
            "response_modes_supported": ["query"],
            "grant_types_supported": ["authorization_code", "refresh_token"],
            "code_challenge_methods_supported": ["S256"],
            "token_endpoint_auth_methods_supported": ["none"],
            "scopes_supported": [SCOPE],
            "client_id_metadata_document_supported": True,
            "authorization_response_iss_parameter_supported": True,
        })

    # ── the owner's approval ─────────────────────────────────────────
    def _back(self, params: dict, **result: str) -> RedirectResponse:
        if "state" in params:
            result["state"] = params["state"]
        result["iss"] = self.issuer
        return RedirectResponse(params["redirect_uri"] + "?" + urlencode(result), status_code=303,
                                headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})

    def _refusal(self, p: dict):
        # Until both of these hold there is nowhere safe to redirect to.
        if not _CLIENT.fullmatch(p.get("client_id", "")) or not _REDIRECT.fullmatch(p.get("redirect_uri", "")):
            return _page("<h1>This request did not come from ChatGPT</h1><p>Nothing was connected.</p>", 400)
        if p.get("response_type") != "code":
            return self._back(p, error="unsupported_response_type")
        if p.get("code_challenge_method") != "S256" or not _CHALLENGE.fullmatch(p.get("code_challenge", "")):
            return self._back(p, error="invalid_request", error_description="PKCE with S256 is required")
        if p.get("resource", self.resource) != self.resource:
            return self._back(p, error="invalid_target")
        return None

    async def authorize(self, request: Request):
        if request.method == "GET":
            params = dict(request.query_params)
            return self._refusal(params) or _consent(params)
        form = await _form(request)
        if form is None:
            return _page("<h1>Bad request</h1>", 400)
        refusal = self._refusal(form)
        if refusal:
            return refusal
        if form.get("decision") != "allow":
            return self._back(form, error="access_denied")
        expected = owner_key()
        if not expected or not _same(form.get("key", "").strip(), expected):
            await asyncio.sleep(0.5)
            return _consent(form, "That access key is not right.")
        now = time.time()
        self.codes = {h: c for h, c in self.codes.items() if c["expires"] > now}
        code = secrets.token_urlsafe(32)
        self.codes[_hash(code)] = {"client_id": form["client_id"], "redirect_uri": form["redirect_uri"],
                                   "challenge": form["code_challenge"], "key_id": _key_id(),
                                   "expires": now + CODE_TTL}
        return self._back(form, code=code)

    # ── tokens ───────────────────────────────────────────────────────
    async def token(self, request: Request):
        form = await _form(request)
        if form is None:
            return _token_error("invalid_request")
        if form.get("resource", self.resource) != self.resource:
            return _token_error("invalid_target")
        client_id = form.get("client_id", "")
        grant = form.get("grant_type")
        if grant == "authorization_code":
            c = self.codes.pop(_hash(form.get("code", "")), None)      # one use, right or wrong
            digest = hashlib.sha256(form.get("code_verifier", "").encode()).digest()
            challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode()
            if (c is None or c["expires"] < time.time() or c["key_id"] != _key_id()
                    or c["client_id"] != client_id or c["redirect_uri"] != form.get("redirect_uri")
                    or not _same(challenge, c["challenge"])):
                return _token_error("invalid_grant")
            issued = self.grants.issue(client_id)
        elif grant == "refresh_token":
            issued = self.grants.refresh(form.get("refresh_token", ""), client_id)
            if issued is None:
                return _token_error("invalid_grant")
        else:
            return _token_error("unsupported_grant_type")
        return JSONResponse(issued, headers={"Cache-Control": "no-store"})

    def routes(self) -> list[Route]:
        return [
            Route(RESOURCE_METADATA_PATH, self.resource_metadata),
            Route(RESOURCE_METADATA_PATH + MCP_PATH, self.resource_metadata),
            Route(SERVER_METADATA_PATH, self.server_metadata),
            Route(AUTHORIZE_PATH, self.authorize, methods=["GET", "POST"]),
            Route(TOKEN_PATH, self.token, methods=["POST"]),
        ]


async def _form(request: Request) -> dict | None:
    body = b""
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_FORM:
            return None
    try:
        pairs = parse_qsl(body.decode(), keep_blank_values=True)
    except (UnicodeDecodeError, ValueError):
        return None
    return dict(pairs) if len({k for k, _ in pairs}) == len(pairs) else None


def _token_error(error: str) -> JSONResponse:
    return JSONResponse({"error": error}, status_code=400, headers={"Cache-Control": "no-store"})


class OAuthMiddleware:
    """Everything needs an access token except the routes that lead to one."""

    OPEN = {"/healthz", AUTHORIZE_PATH, TOKEN_PATH, SERVER_METADATA_PATH,
            RESOURCE_METADATA_PATH, RESOURCE_METADATA_PATH + MCP_PATH}

    def __init__(self, app, oauth: OAuth):
        self.app, self.oauth = app, oauth

    async def __call__(self, scope, receive, send):
        if scope["type"] == "lifespan" or (scope["type"] == "http" and scope["path"] in self.OPEN):
            return await self.app(scope, receive, send)
        if scope["type"] != "http":
            return
        auth = Request(scope).headers.get("authorization", "")
        presented = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
        if presented and self.oauth.grants.valid_access(presented):
            return await self.app(scope, receive, send)
        challenge = f'Bearer resource_metadata="{self.oauth.issuer}{RESOURCE_METADATA_PATH}{MCP_PATH}", scope="{SCOPE}"'
        if presented:
            challenge += ', error="invalid_token"'
        await JSONResponse({"detail": "unauthorized"}, status_code=401,
                           headers={"WWW-Authenticate": challenge})(scope, receive, send)


if __name__ == "__main__":
    if sys.argv[1:] != ["revoke"]:
        raise SystemExit("usage: python -m epist.oauth revoke   (end every ChatGPT connection)")
    print(f"ended {Grants(default_db()).revoke_all()} connection(s)")
