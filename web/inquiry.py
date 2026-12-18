"""Private case routes, mounted only by the local demo reader."""
from hashlib import sha256
import hmac
import json
import secrets
import threading

from fastapi import HTTPException, Request
from fastapi.responses import FileResponse

from epist import inquiry_search
from epist.peer_log import Stale


def attach(app, dist, case):
    # Bind the URL, title and search provenance to the returned suggestion.
    # Nothing from a search enters the log until the reader chooses a source.
    key = secrets.token_bytes(32)
    searching = threading.Lock()

    def receipt(source):
        return hmac.new(key, json.dumps(source, sort_keys=True).encode(), sha256).hexdigest()

    def require_local(request):
        if (request.headers.get("origin") != f"{request.url.scheme}://{request.url.netloc}"
                or request.headers.get("content-type", "").split(";")[0].strip() != "application/json"):
            raise HTTPException(403, "Open the investigation in this window to make changes.")

    @app.get("/inquiry")
    def page():
        return FileResponse(dist / "index.html")

    @app.get("/api/inquiry")
    def snapshot():
        try:
            return dict(case.snapshot(), aiEnabled=inquiry_search.enabled())
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc

    @app.post("/api/inquiry/search")
    def search(request: Request, body: dict):
        require_local(request)
        if set(body) != {"query", "confirm"} or body["confirm"] is not True:
            raise HTTPException(400, "Confirm the public query first.")
        if not inquiry_search.enabled():
            raise HTTPException(503, "AI web search is unavailable on this reader.")
        if not searching.acquire(blocking=False):
            raise HTTPException(429, "A search is already running. Try again shortly.")
        try:
            result = inquiry_search.search(body["query"])
            meta = {k: result[k] for k in ("query", "model", "at")}
            suggestions = []
            for item in result["sources"]:
                source = dict(item, ai=meta)
                suggestions.append(dict(source, receipt=receipt(source)))
            return dict(result, sources=suggestions)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        finally:
            searching.release()

    @app.post("/api/inquiry/events")
    def append(request: Request, body: dict):
        require_local(request)
        if "ai" in body or "receipt" in body:
            proof = body.pop("receipt", None)
            source = {k: body.get(k) for k in ("title", "url", "ai")}
            if (body.get("kind") != "note" or not isinstance(proof, str) or not proof.isascii()
                    or not hmac.compare_digest(proof, receipt(source))):
                raise HTTPException(400, "Search reference changed or expired. Search again or cite manually.")
        try:
            return dict(case.append(body), aiEnabled=inquiry_search.enabled())
        except ValueError as exc:
            raise HTTPException(409 if isinstance(exc, Stale) else 400, str(exc)) from exc
