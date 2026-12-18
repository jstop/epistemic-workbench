"""Isolated, loopback study surface. No author, library, or graph endpoints.

Load one immutable edition on startup and share the Workbench frontend.
A resume code is private. Never put it in a URL or return it in a report.
"""
import json
import os
from pathlib import Path
import secrets

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from epist import lesson, paths, study
from epist.auth import BearerAuthMiddleware, valid_workspace_name
from epist.store import Store


def create_app():
    path = Path(os.environ["EPIST_LESSON"])
    guide = json.loads(path.read_text())
    name = guide["workspace"]
    if not valid_workspace_name(name):
        raise ValueError("Invalid workspace")
    root = Path(os.environ.get("EPIST_WORKSPACES", paths.WORKSPACES))
    return reader_app(Store(root / name), guide, Path(os.environ["EPIST_STUDY_DB"]),
                      os.environ.get("EPIST_STUDY_KIND", "demo"))


def reader_app(store, guide, db, kind="demo"):
    if kind not in ("demo", "simulation", "human"):
        raise ValueError("Invalid study kind")
    reading = lesson.project(store, guide)
    edition = reading["edition"]
    targets = {s["claim"]: s["hash"] for s in reading["steps"]}
    app = FastAPI(openapi_url=None)
    app.add_middleware(BearerAuthMiddleware)
    dist = Path(__file__).parent / "frontend" / "dist"
    if dist.is_dir():
        app.mount("/assets", StaticFiles(directory=dist / "assets"))

    @app.middleware("http")
    async def privacy(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    @app.get("/")
    def home():
        return RedirectResponse("/read")

    @app.get("/read")
    def index():
        return FileResponse(dist / "index.html")

    @app.get("/api/read")
    def info():
        return dict(kind=kind, title=reading["title"], topic=reading["topic"],
                    count=len(guide["immediate"]), edition=edition)

    def payload(token, state):
        phase = state["phase"]
        data = dict(**state, token=token, edition=edition)
        if phase in ("immediate", "retention"):
            data["questions"] = lesson.questions(guide, phase)
        if phase in ("immediate", "complete") or (phase == "waiting" and kind != "human"):
            data["reading"] = reading
        return data

    @app.post("/api/read/start")
    def start(body: dict):
        if body.get("consent") is not True or body.get("edition") != edition:
            raise HTTPException(400, "Check this edition and agree before starting.")
        if kind == "human" and "condition" in body:
            raise HTTPException(400, "The study assigns the reading format.")
        condition = body.get("condition") or secrets.choice(("A", "B"))
        try:
            token = study.start(db, edition, condition, kind, body.get("familiarity"))
            return payload(token, study.resume(db, edition, token))
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.post("/api/read/resume")
    def resume(body: dict):
        token = body.get("token")
        try:
            state = study.resume(db, edition, token, kind=kind)
        except ValueError as exc:
            raise HTTPException(400, "Check the return code and edition.") from exc
        return payload(token, state)

    @app.post("/api/read/submit")
    def submit(body: dict):
        phase, token = body.get("phase"), body.get("token")
        if body.get("edition") != edition or phase not in ("immediate", "retention"):
            raise HTTPException(409, "Check your assessment version.")
        challenge = body.get("challenge")
        if challenge is not None:
            if (phase != "immediate" or not isinstance(challenge, dict)
                    or not isinstance(challenge.get("claim"), str) or challenge["claim"] not in targets):
                raise HTTPException(400, "Choose a claim from this investigation.")
            challenge = {**challenge, "hash": targets[challenge["claim"]]}
        try:
            result = study.submit(db, edition, token, phase, guide[phase], body.get("answers"),
                                  body.get("effort"), challenge, kind=kind)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        return payload(token, result)

    return app
