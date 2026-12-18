"""Isolated peer room. No author routes, grading API or study database."""
from pathlib import Path
import secrets
import threading
import time

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from epist.auth import BearerAuthMiddleware
from epist.peer import configured_room
from epist.peer_log import Stale


def create_app():
    return review_app(configured_room())


def review_app(room):
    app = FastAPI(openapi_url=None)
    app.add_middleware(BearerAuthMiddleware)
    dist = Path(__file__).parent / "frontend" / "dist"
    if dist.is_dir():
        app.mount("/assets", StaticFiles(directory=dist / "assets"))

    # One loopback process. Read proofs expire and cannot be reused. Mutations
    # are signed over the last seen head and serialized in the log transaction.
    pending = {}
    lock = threading.Lock()

    @app.middleware("http")
    async def privacy(request, call_next):
        if request.url.hostname not in ("127.0.0.1", "localhost", "::1"):
            return JSONResponse({"detail": "Open the review on loopback."}, status_code=403)
        origin = request.headers.get("origin")
        if origin and origin != f"{request.url.scheme}://{request.url.netloc}":
            return JSONResponse({"detail": "Open the review in its own window."}, status_code=403)
        result = await call_next(request)
        result.headers["Cache-Control"] = "no-store"
        result.headers["Referrer-Policy"] = "no-referrer"
        result.headers["X-Frame-Options"] = "DENY"
        return result

    @app.exception_handler(ValueError)
    async def refuse(request, exc):
        return JSONResponse({"detail": str(exc)}, status_code=409 if isinstance(exc, Stale) else 400)

    @app.get("/")
    def home():
        return RedirectResponse("/review")

    @app.get("/review")
    def index():
        return FileResponse(dist / "index.html")

    @app.get("/api/peer")
    def info():
        return room.info()

    def check_body(body, *allowed):
        if not body.keys() <= set(allowed):
            raise HTTPException(400, "Unexpected request fields")

    if room.mode == "demo":
        @app.post("/api/peer/demo")
        def demo(body: dict):
            check_body(body, "role")
            return {"code": room.invite(body.get("role"))}

    @app.post("/api/peer/nonce")
    def nonce():
        token = secrets.token_hex(32)
        now = time.monotonic()
        with lock:
            for n in list(pending):
                if pending[n] <= now:
                    del pending[n]
            if len(pending) >= 256:
                raise HTTPException(429, "Try again in a minute.")
            pending[token] = now + 60
        return {"nonce": token}

    @app.post("/api/peer/read")
    def read(body: dict):
        check_body(body, "message", "signature", "nonce")
        token = body.get("nonce")
        with lock:
            if not isinstance(token, str) or pending.pop(token, 0) <= time.monotonic():
                raise HTTPException(400, "Expired read request. Try again.")
        return room.read(body.get("message"), body.get("signature"), token)

    @app.post("/api/peer/sign")
    def sign(body: dict):
        check_body(body, "message", "signature", "code")
        return room.append(body.get("message"), body.get("signature"), body.get("code"))

    return app
