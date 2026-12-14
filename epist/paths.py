"""Where the pipeline's directories are, when the environment does not say.

The repos sit side by side under one root (memory/, workbench/, workspaces/,
platform/), so defaults follow this checkout instead of naming a home path.
EPIST_WORKSPACES, EPIST_MEMORY_PATH and EPIST_STATUS_DIR still override.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORKSPACES = ROOT / "workspaces"
MEMORY = ROOT / "memory"
STATUS = ROOT / "platform" / "status"
WORKSPACES_BACKUP = ROOT / "workspaces-backup"
