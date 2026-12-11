from __future__ import annotations

import copy
import json
import mimetypes
import os
import re
import uuid
from pathlib import Path
from urllib.parse import urlparse

import requests

WORKSPACE = Path(os.getenv("ARTEX_WORKSPACE", "/workspace")).resolve()
MAX_PROMPT_LENGTH = 5000
MAX_EPISODES = 20
MAX_DURATION_SECONDS = 120
MAX_WORKFLOW_SIZE = 5 * 1024 * 1024
MAX_SERIES_FILE_SIZE = 5 * 1024 * 1024
MAX_MEDIA_SIZE = 25 * 1024 * 1024

VIDEO_COMPONENTS = [
    {
        "name": "LTX-Video / LTX-2",
        "role": "fast draft and text/image-to-video workflows",
        "url": "https://github.com/Lightricks/LTX-Video",
    },
    {
        "name": "FastVideo",
        "role": "optimized inference for supported diffusion video models",
        "url": "https://github.com/hao-ai-lab/FastVideo",
    },
    {
        "name": "Wan2.2",
        "role": "higher-quality video and speech-to-video workflows",
        "url": "https://github.com/Wan-Video/Wan2.2",
    },
    {
        "name": "MuseTalk",
        "role": "optional portrait lip-sync post-processing",
        "url": "https://github.com/TMElyralab/MuseTalk",
    },
    {
        "name": "ai-avatar-system",
        "role": "reference for chaining speech, language, and avatar workflows",
        "url": "https://github.com/PunithVT/ai-avatar-system",
    },
    {
        "name": "DiffSynth-Studio",
        "role": "optional model, LoRA, and style fine-tuning workflows",
        "url": "https://github.com/modelscope/DiffSynth-Studio",
    },
]

_FIELDS = {
    "prompt",
    "negative_prompt",
    "seed",
    "width",
    "height",
    "frames",
    "fps",
    "filename_prefix",
    "speech_text",
    "source_image",
    "source_audio",
}
_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
_AUDIO_EXTENSIONS = {".wav", ".mp3", ".flac", ".m4a", ".ogg"}


def _worker_config() -> tuple[str, dict[str, str]]:
    raw_url = os.getenv("ARTEX_VIDEO_WORKER_URL", "").strip()
    token = os.getenv("ARTEX_VIDEO_WORKER_TOKEN", "")
    if not raw_url:
        raise RuntimeError("Video worker is not configured. Set ARTeX_VIDEO_WORKER_URL and ARTeX_VIDEO_WORKER_TOKEN.")
    if len(token) < 32:
        raise RuntimeError("ARTEX_VIDEO_WORKER_TOKEN must be at least 32 characters.")
    parsed = urlparse(raw_url)
    if (
        parsed.scheme not in {"http", "https"}
        or not parsed.hostname
        or parsed.username
        or parsed.password
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError("ARTEX_VIDEO_WORKER_URL must be an HTTP(S) base URL without credentials, query, or fragment.")
    if parsed.scheme != "https" and parsed.hostname not in {"localhost", "127.0.0.1", "::1"}:
        raise ValueError("A remote video worker must use HTTPS.")
    base_url = raw_url.rstrip("/")
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    return base_url, headers


def _request(method: str, path: str, *, payload: dict | None = None) -> dict:
    base_url, headers = _worker_config()
    try:
        response = requests.request(
            method,
            f"{base_url}{path}",
            headers=headers,
            json=payload,
            timeout=(5, 15),
            allow_redirects=False,
        )
    except requests.RequestException as exc:
        raise RuntimeError(f"Video worker request failed: {exc}") from exc
    if response.is_redirect:
        raise RuntimeError("Video worker redirected the request; redirects are not followed.")
    try:
        body = response.json()
    except ValueError as exc:
        raise RuntimeError(f"Video worker returned non-JSON data (HTTP {response.status_code}).") from exc
    if not isinstance(body, dict):
        raise RuntimeError("Video worker returned an unexpected response shape.")
    if not response.ok:
        detail = body.get("error") or body.get("message") or body.get("detail") or "request rejected"
        raise RuntimeError(f"Video worker returned HTTP {response.status_code}: {str(detail)[:500]}")
    return body


def _workflow_manifest() -> dict:
    raw_path = os.getenv("ARTEX_VIDEO_WORKFLOWS", "video-workflows/manifest.json")
    manifest_path = (WORKSPACE / raw_path).resolve()
    if manifest_path != WORKSPACE and WORKSPACE not in manifest_path.parents:
        raise ValueError("Video workflow manifest must be inside the ARTeX workspace.")
    if not manifest_path.is_file():
        raise RuntimeError(
            f"Video workflow manifest not found at {manifest_path}. "
            "Create it from security-tools-mcp/video-workflows.example.json."
        )
    if manifest_path.stat().st_size > MAX_WORKFLOW_SIZE:
        raise ValueError("Video workflow manifest exceeds the 5 MiB limit.")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Could not read the video workflow manifest: {exc}") from exc
    if not isinstance(manifest, dict) or not manifest:
        raise ValueError("Video workflow manifest must be a non-empty JSON object.")
    return manifest


def _workflow_for(name: str) -> tuple[dict, dict]:
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", name):
        raise ValueError("Workflow name may contain only letters, numbers, underscores, and hyphens.")
    entry = _workflow_manifest().get(name)
    if not isinstance(entry, dict):
        raise ValueError(f"Unknown video workflow '{name}'.")
    relative_path = entry.get("workflow_file")
    if not isinstance(relative_path, str) or not relative_path:
        raise ValueError(f"Workflow '{name}' is missing workflow_file.")
    workflow_path = (WORKSPACE / relative_path).resolve()
    if WORKSPACE not in workflow_path.parents or not workflow_path.is_file():
        raise ValueError(f"Workflow '{name}' must reference an existing file inside the ARTeX workspace.")
    if workflow_path.stat().st_size > MAX_WORKFLOW_SIZE:
        raise ValueError(f"Workflow '{name}' exceeds the 5 MiB limit.")
    try:
        graph = json.loads(workflow_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Could not read workflow '{name}': {exc}") from exc
    mappings = entry.get("nodes", {})
    if not isinstance(graph, dict) or not graph or not isinstance(mappings, dict):
        raise ValueError(f"Workflow '{name}' must contain an API-format graph and node mappings.")
    if set(mappings) - _FIELDS:
        raise ValueError(f"Workflow '{name}' has unsupported mapped fields.")
    required_inputs = entry.get("required_inputs", [])
    any_of_inputs = entry.get("any_of_inputs", [])
    if not isinstance(required_inputs, list) or any(item not in _FIELDS for item in required_inputs):
        raise ValueError(f"Workflow '{name}' has invalid required_inputs.")
    if not isinstance(any_of_inputs, list) or any(
        not isinstance(group, list) or not group or any(item not in _FIELDS for item in group)
        for group in any_of_inputs
    ):
        raise ValueError(f"Workflow '{name}' has invalid any_of_inputs.")
    if not set(required_inputs).issubset(mappings) or any(
        not set(group).issubset(mappings) for group in any_of_inputs
    ):
        raise ValueError(f"Workflow '{name}' input requirements must reference mapped node inputs.")
    for field, mapping in mappings.items():
        if not isinstance(mapping, dict) or not isinstance(mapping.get("id"), str) or not isinstance(mapping.get("input"), str):
            raise ValueError(f"Workflow '{name}' has an invalid mapping for '{field}'.")
        node = graph.get(mapping["id"])
        if not isinstance(node, dict) or not isinstance(node.get("inputs"), dict) or mapping["input"] not in node["inputs"]:
            raise ValueError(f"Workflow '{name}' maps '{field}' to a missing node input.")
    if "prompt" not in mappings and not {"source_image", "source_audio"}.issubset(mappings):
        raise ValueError(f"Workflow '{name}' must map a prompt or both source_image and source_audio.")
    return graph, entry


def video_workflows_list() -> str:
    """List configured profiles for LTX, FastVideo, Wan2.2, MuseTalk, avatar, and DiffSynth workflows."""
    manifest = _workflow_manifest()
    profiles = []
    for name, entry in sorted(manifest.items()):
        if not isinstance(entry, dict):
            raise ValueError(f"Workflow '{name}' must be an object.")
        nodes = entry.get("nodes", {})
        if not isinstance(nodes, dict):
            raise ValueError(f"Workflow '{name}' has invalid node mappings.")
        relative_path = entry.get("workflow_file")
        workflow_ready = False
        if isinstance(relative_path, str) and relative_path:
            workflow_path = (WORKSPACE / relative_path).resolve()
            workflow_ready = WORKSPACE in workflow_path.parents and workflow_path.is_file()
        profiles.append({
            "name": name,
            "component": entry.get("component", "custom ComfyUI workflow"),
            "description": entry.get("description", ""),
            "configured_inputs": sorted(nodes),
            "required_inputs": entry.get("required_inputs", []),
            "any_of_inputs": entry.get("any_of_inputs", []),
            "workflow_file": relative_path,
            "workflow_file_present": workflow_ready,
        })
    return json.dumps(profiles, ensure_ascii=False)


def _bounded_int(name: str, value: int, minimum: int, maximum: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not minimum <= value <= maximum:
        raise ValueError(f"{name} must be an integer from {minimum} to {maximum}.")
    return value


def _upload_media(path: str, media_type: str) -> str:
    if not isinstance(path, str) or not path.strip():
        raise ValueError(f"{media_type} path must be a non-empty workspace-relative path.")
    unresolved_path = WORKSPACE / path
    if unresolved_path.is_symlink():
        raise ValueError(f"{media_type} file must not be a symbolic link.")
    file_path = unresolved_path.resolve()
    if WORKSPACE not in file_path.parents or not file_path.is_file():
        raise ValueError(f"{media_type} file must exist inside the ARTeX workspace.")
    if file_path.is_symlink():
        raise ValueError(f"{media_type} file must not be a symbolic link.")
    extension = file_path.suffix.lower()
    allowed_extensions = _IMAGE_EXTENSIONS if media_type == "image" else _AUDIO_EXTENSIONS
    if extension not in allowed_extensions:
        raise ValueError(f"Unsupported {media_type} file extension '{extension}'.")
    size = file_path.stat().st_size
    if size == 0 or size > MAX_MEDIA_SIZE:
        raise ValueError(f"{media_type} file must be between 1 byte and {MAX_MEDIA_SIZE // (1024 * 1024)} MiB.")
    base_url, headers = _worker_config()
    endpoint = "/upload/image" if media_type == "image" else "/upload/audio"
    content_type = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
    try:
        with file_path.open("rb") as media_file:
            response = requests.post(
                f"{base_url}{endpoint}",
                headers=headers,
                files={media_type: (file_path.name, media_file, content_type)},
                data={"overwrite": "true"},
                timeout=(5, 60),
                allow_redirects=False,
            )
    except requests.RequestException as exc:
        raise RuntimeError(f"Video worker {media_type} upload failed: {exc}") from exc
    if response.is_redirect:
        raise RuntimeError("Video worker redirected the upload; redirects are not followed.")
    try:
        body = response.json()
    except ValueError as exc:
        raise RuntimeError(f"Video worker returned non-JSON upload data (HTTP {response.status_code}).") from exc
    if not isinstance(body, dict):
        raise RuntimeError("Video worker returned an unexpected upload response.")
    if not response.ok:
        detail = body.get("error") or body.get("message") or body.get("detail") or "upload rejected"
        raise RuntimeError(f"Video worker rejected the {media_type} upload (HTTP {response.status_code}): {str(detail)[:500]}")
    uploaded_name = body.get("name")
    subfolder = body.get("subfolder", "")
    if (
        not isinstance(uploaded_name, str)
        or not uploaded_name
        or Path(uploaded_name).name != uploaded_name
        or not isinstance(subfolder, str)
        or Path(subfolder).is_absolute()
        or ".." in Path(subfolder).parts
    ):
        raise RuntimeError("Video worker returned an invalid uploaded-media reference.")
    return f"{subfolder}/{uploaded_name}" if subfolder else uploaded_name


def _build_graph(
    workflow_name: str,
    prompt: str,
    duration_seconds: int,
    width: int,
    height: int,
    fps: int,
    seed: int | None,
    style: str,
    filename_prefix: str,
    speech_text: str | None = None,
    source_image: str | None = None,
    source_audio: str | None = None,
) -> dict:
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > MAX_PROMPT_LENGTH:
        raise ValueError(f"Prompt must contain 1 to {MAX_PROMPT_LENGTH} characters.")
    if style not in {"photorealistic", "animation", "cinematic"}:
        raise ValueError("Style must be photorealistic, animation, or cinematic.")
    duration_seconds = _bounded_int("duration_seconds", duration_seconds, 1, MAX_DURATION_SECONDS)
    width = _bounded_int("width", width, 256, 2048)
    height = _bounded_int("height", height, 256, 2048)
    fps = _bounded_int("fps", fps, 1, 60)
    if width % 8 or height % 8:
        raise ValueError("width and height must be multiples of 8.")
    if seed is not None:
        seed = _bounded_int("seed", seed, 0, 9_007_199_254_740_991)
    if not isinstance(filename_prefix, str) or not re.fullmatch(r"[a-zA-Z0-9_./-]{1,120}", filename_prefix):
        raise ValueError("filename_prefix may contain only letters, numbers, underscores, dots, slashes, and hyphens.")
    if ".." in Path(filename_prefix).parts:
        raise ValueError("filename_prefix cannot contain parent-directory segments.")
    if speech_text is not None and (
        not isinstance(speech_text, str) or not speech_text.strip() or len(speech_text) > MAX_PROMPT_LENGTH
    ):
        raise ValueError(f"speech_text must contain 1 to {MAX_PROMPT_LENGTH} characters.")

    graph, entry = _workflow_for(workflow_name)
    graph = copy.deepcopy(graph)
    full_prompt = f"{style.replace('_', ' ')} style. {prompt.strip()}"
    values = {
        "prompt": full_prompt,
        "negative_prompt": "",
        "seed": seed,
        "width": width,
        "height": height,
        "frames": duration_seconds * fps,
        "fps": fps,
        "filename_prefix": filename_prefix,
        "speech_text": speech_text,
        "source_image": source_image,
        "source_audio": source_audio,
    }
    if source_image and "source_image" not in entry["nodes"]:
        raise ValueError(f"Workflow '{workflow_name}' does not accept a source image.")
    if source_audio and "source_audio" not in entry["nodes"]:
        raise ValueError(f"Workflow '{workflow_name}' does not accept source audio.")
    if speech_text and "speech_text" not in entry["nodes"]:
        raise ValueError(f"Workflow '{workflow_name}' does not accept speech text.")
    provided_inputs = {
        key for key, value in {
            "speech_text": speech_text,
            "source_image": source_image,
            "source_audio": source_audio,
        }.items() if value
    }
    missing = set(entry.get("required_inputs", [])) - provided_inputs
    if missing:
        raise ValueError(f"Workflow '{workflow_name}' requires inputs: {', '.join(sorted(missing))}.")
    for alternatives in entry.get("any_of_inputs", []):
        if not provided_inputs.intersection(alternatives):
            raise ValueError(
                f"Workflow '{workflow_name}' requires at least one of: {', '.join(alternatives)}."
            )
    for field, mapping in entry["nodes"].items():
        value = values[field]
        if value is not None:
            graph[mapping["id"]]["inputs"][mapping["input"]] = value
    return graph


def _submit(
    workflow: str,
    prompt: str,
    *,
    duration_seconds: int,
    width: int,
    height: int,
    fps: int,
    seed: int | None,
    style: str,
    filename_prefix: str,
    speech_text: str | None = None,
    source_image_path: str | None = None,
    source_audio_path: str | None = None,
) -> dict:
    _graph, entry = _workflow_for(workflow)
    if source_image_path and "source_image" not in entry["nodes"]:
        raise ValueError(f"Workflow '{workflow}' does not accept a source image.")
    if source_audio_path and "source_audio" not in entry["nodes"]:
        raise ValueError(f"Workflow '{workflow}' does not accept source audio.")
    if speech_text and "speech_text" not in entry["nodes"]:
        raise ValueError(f"Workflow '{workflow}' does not accept speech text.")
    provided_inputs = {
        key for key, value in {
            "speech_text": speech_text,
            "source_image": source_image_path,
            "source_audio": source_audio_path,
        }.items() if value
    }
    missing = set(entry.get("required_inputs", [])) - provided_inputs
    if missing:
        raise ValueError(f"Workflow '{workflow}' requires inputs: {', '.join(sorted(missing))}.")
    for alternatives in entry.get("any_of_inputs", []):
        if not provided_inputs.intersection(alternatives):
            raise ValueError(
                f"Workflow '{workflow}' requires at least one of: {', '.join(alternatives)}."
            )
    source_image = _upload_media(source_image_path, "image") if source_image_path else None
    source_audio = _upload_media(source_audio_path, "audio") if source_audio_path else None
    graph = _build_graph(
        workflow, prompt, duration_seconds, width, height, fps, seed, style, filename_prefix,
        speech_text=speech_text, source_image=source_image, source_audio=source_audio,
    )
    response = _request("POST", "/prompt", payload={"prompt": graph, "client_id": str(uuid.uuid4())})
    prompt_id = response.get("prompt_id")
    if not isinstance(prompt_id, str) or not prompt_id:
        raise RuntimeError("Video worker accepted the request without returning a prompt_id.")
    return {"prompt_id": prompt_id, "workflow": workflow, "status": "queued"}


def video_worker_status() -> str:
    """Check the configured ComfyUI worker's reachability, GPU information, and queue depth."""
    status = _request("GET", "/system_stats")
    queue = _request("GET", "/queue")
    devices = status.get("devices", [])
    safe_devices = [
        {
            key: device.get(key)
            for key in ("name", "type", "vram_total", "vram_free")
            if key in device
        }
        for device in devices
        if isinstance(device, dict)
    ]
    return json.dumps({
        "worker": "reachable",
        "devices": safe_devices,
        "queue_running": len(queue.get("queue_running", [])),
        "queue_pending": len(queue.get("queue_pending", [])),
        "workflow_profiles": json.loads(video_workflows_list()),
        "components": VIDEO_COMPONENTS,
        "note": "Upstream sources are references; inference is available only for models installed in configured workflows.",
    }, ensure_ascii=False)


def video_generate(
    prompt: str,
    workflow: str = "ltx_draft",
    duration_seconds: int = 5,
    width: int = 1280,
    height: int = 720,
    fps: int = 24,
    seed: int | None = None,
    style: str = "photorealistic",
    source_image_path: str | None = None,
    source_audio_path: str | None = None,
) -> str:
    """Queue a prompt-driven video job; optional image/audio inputs are uploaded from the workspace."""
    job = _submit(
        workflow, prompt, duration_seconds=duration_seconds, width=width, height=height,
        fps=fps, seed=seed, style=style, filename_prefix=f"opencode/{uuid.uuid4().hex}",
        source_image_path=source_image_path, source_audio_path=source_audio_path,
    )
    return json.dumps(job, ensure_ascii=False)


def video_avatar_speak(
    image_path: str,
    speech_text: str | None = None,
    audio_path: str | None = None,
    workflow: str = "avatar_speak",
    duration_seconds: int = 10,
    width: int = 832,
    height: int = 480,
    fps: int = 24,
    seed: int | None = None,
) -> str:
    """Queue an avatar video from a workspace portrait and either speech text or a prerecorded audio file."""
    if bool(speech_text) == bool(audio_path):
        raise ValueError("Provide exactly one of speech_text or audio_path.")
    job = _submit(
        workflow,
        speech_text or "Animate the supplied portrait to match the provided speech audio.",
        duration_seconds=duration_seconds,
        width=width,
        height=height,
        fps=fps,
        seed=seed,
        style="photorealistic",
        filename_prefix=f"avatars/{uuid.uuid4().hex}",
        speech_text=speech_text,
        source_image_path=image_path,
        source_audio_path=audio_path,
    )
    return json.dumps(job, ensure_ascii=False)


def video_job_status(prompt_id: str) -> str:
    """Get the queue or completion status for a ComfyUI prompt_id."""
    if not isinstance(prompt_id, str) or not re.fullmatch(r"[a-fA-F0-9-]{16,64}", prompt_id):
        raise ValueError("prompt_id must be a ComfyUI-generated identifier.")
    history = _request("GET", f"/history/{prompt_id}")
    record = history.get(prompt_id)
    if isinstance(record, dict):
        outputs = record.get("outputs", {})
        files = []
        if isinstance(outputs, dict):
            for node_output in outputs.values():
                if not isinstance(node_output, dict):
                    continue
                for key in ("videos", "gifs", "images"):
                    items = node_output.get(key, [])
                    if isinstance(items, list):
                        files.extend(
                            {name: item.get(name) for name in ("filename", "subfolder", "type") if name in item}
                            for item in items if isinstance(item, dict)
                        )
        return json.dumps({"prompt_id": prompt_id, "status": "completed", "files": files}, ensure_ascii=False)
    queue = _request("GET", "/queue")
    for key, state in (("queue_running", "running"), ("queue_pending", "queued")):
        for item in queue.get(key, []):
            if isinstance(item, list) and len(item) > 1 and item[1] == prompt_id:
                return json.dumps({"prompt_id": prompt_id, "status": state}, ensure_ascii=False)
    return json.dumps({"prompt_id": prompt_id, "status": "not_found"}, ensure_ascii=False)


def _series_directory() -> Path:
    raw_dir = os.getenv("ARTEX_VIDEO_SERIES_DIR", "video-series")
    directory = (WORKSPACE / raw_dir).resolve()
    if directory != WORKSPACE and WORKSPACE not in directory.parents:
        raise ValueError("Video series directory must be inside the ARTeX workspace.")
    return directory


def video_create_series(
    title: str,
    episodes: list[str],
    workflow: str = "ltx_draft",
    duration_seconds: int = 5,
    width: int = 1280,
    height: int = 720,
    fps: int = 24,
    seed: int | None = None,
    style: str = "photorealistic",
) -> str:
    """Queue up to 20 prompt-defined episodes as a series and save its job manifest."""
    if not isinstance(title, str) or not title.strip() or len(title) > 160:
        raise ValueError("Series title must contain 1 to 160 characters.")
    if not isinstance(episodes, list) or not 1 <= len(episodes) <= MAX_EPISODES:
        raise ValueError(f"episodes must contain 1 to {MAX_EPISODES} scene prompts.")
    series_id = str(uuid.uuid4())
    prefix = re.sub(r"[^a-zA-Z0-9_-]+", "-", title.strip()).strip("-_")[:48] or "series"
    jobs = []
    failure = None
    for index, prompt in enumerate(episodes, start=1):
        try:
            job = _submit(
                workflow, prompt, duration_seconds=duration_seconds, width=width,
                height=height, fps=fps, seed=seed, style=style,
                filename_prefix=f"series/{prefix}/{index:02d}",
            )
            jobs.append({"episode": index, **job})
        except (RuntimeError, ValueError) as exc:
            failure = f"Episode {index} was not queued: {exc}"
            break
    result = {
        "series_id": series_id,
        "title": title.strip(),
        "status": "queued" if not failure else ("partial" if jobs else "failed"),
        "episode_count": len(episodes),
        "queued_count": len(jobs),
        "jobs": jobs,
        "error": failure,
    }
    directory = _series_directory()
    directory.mkdir(parents=True, exist_ok=True)
    manifest_path = directory / f"{series_id}.json"
    serialized = json.dumps(result, ensure_ascii=False, indent=2)
    if len(serialized.encode("utf-8")) > MAX_SERIES_FILE_SIZE:
        raise ValueError("Series manifest exceeds the 5 MiB limit.")
    temporary_path = directory / f".{series_id}.tmp"
    temporary_path.write_text(serialized, encoding="utf-8")
    os.replace(temporary_path, manifest_path)
    if failure:
        raise RuntimeError(f"{failure} Series {series_id} is {result['status']} with {len(jobs)} queued episode(s).")
    return json.dumps(result, ensure_ascii=False)


def video_series_list() -> str:
    """List saved series manifests from the OpenCode workspace."""
    directory = _series_directory()
    if not directory.exists():
        return "[]"
    if not directory.is_dir():
        raise RuntimeError("Video series path exists but is not a directory.")
    manifests = []
    for path in sorted(directory.glob("*.json")):
        if path.is_symlink():
            raise RuntimeError(f"Series manifest {path.name} must not be a symbolic link.")
        if path.stat().st_size > MAX_SERIES_FILE_SIZE:
            raise RuntimeError(f"Series manifest {path.name} exceeds the 5 MiB limit.")
        try:
            item = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise RuntimeError(f"Could not read series manifest {path.name}: {exc}") from exc
        manifests.append({
            key: item.get(key)
            for key in ("series_id", "title", "status", "episode_count", "queued_count", "error")
        })
    return json.dumps(manifests, ensure_ascii=False)
