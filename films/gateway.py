"""Starts mm-gateway with the providers the environment sets up, plus the cast of voices in voices.json.

Runs inside the mm-gateway image: named voices need a configuration file, and the environment alone cannot give them.
"""
import json
import os

import yaml
from mm_gateway.config import Settings

voices = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "voices.json"), encoding="utf-8"))
backends, catalog = [], {}
for b in Settings.from_env().backends:
    extra = dict(b.extra)
    print("provider:", b.name, b.type, extra.get("audio_model") or extra.get("image_model") or extra.get("music_model") or "", flush=True)
    # The names in voices.json are MiniMax's own voices.
    if b.type == "minimax":
        extra["voice_presets"] = voices
    # A reseller's name for Seedream 5.0 pro: the same model, at the list price of up to 1.5K, so that the budget holds.
    if b.type == "volcengine" and extra.get("image_model") == "doubao-seedream-5.0-pro":
        catalog[extra["image_model"]] = {"modality": "image", "same_as": "doubao-seedream-5-0-pro-260628", "price": {"per_image_tiers": [{"max_pixels": 2601123, "per_image": 0.045}, {"max_pixels": 4624220, "per_image": 0.09}], "per_input_image": 0.003}}
    backends.append({"name": b.name, "type": b.type, "api_key": b.api_key, "base_url": b.base_url, "tags": b.tags, "extra": extra, "credentials": b.credentials, "models": b.models})
with os.fdopen(os.open("/tmp/mm-gateway.yaml", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
    yaml.safe_dump({"backends": backends, "catalog": {"models": catalog}, "keys": [{"id": "film", "key": os.environ["GATEWAY_API_KEY"]}]}, f)
os.environ["MM_GATEWAY_CONFIG"] = "/tmp/mm-gateway.yaml"
os.execvp("mm-gateway", ["mm-gateway"])
