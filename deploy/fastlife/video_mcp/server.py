from __future__ import annotations

from mcp.server.fastmcp import FastMCP
from video_tools import (
    video_avatar_speak as _video_avatar_speak,
    video_create_series as _video_create_series,
    video_generate as _video_generate,
    video_job_status as _video_job_status,
    video_series_list as _video_series_list,
    video_worker_status as _video_worker_status,
    video_workflows_list as _video_workflows_list,
)

mcp = FastMCP("FASTLIFE Video Studio")


@mcp.tool()
def video_worker_status() -> str:
    """Check the authenticated ComfyUI worker, GPU information, queue depth and workflow readiness."""
    return _video_worker_status()


@mcp.tool()
def video_workflows_list() -> str:
    """List the configured LTX, FastVideo, Wan2.2, MuseTalk, avatar and DiffSynth workflow profiles."""
    return _video_workflows_list()


@mcp.tool()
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
    """Queue a prompt-driven video; optional image/audio inputs are workspace-relative paths."""
    return _video_generate(
        prompt, workflow, duration_seconds, width, height, fps, seed, style,
        source_image_path, source_audio_path,
    )


@mcp.tool()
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
    """Queue a talking-avatar clip from a workspace portrait and either text or prerecorded audio."""
    return _video_avatar_speak(
        image_path, speech_text, audio_path, workflow, duration_seconds,
        width, height, fps, seed,
    )


@mcp.tool()
def video_job_status(prompt_id: str) -> str:
    """Check whether a video job is queued, running, completed or missing on the GPU worker."""
    return _video_job_status(prompt_id)


@mcp.tool()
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
    """Queue up to 20 prompt-defined episodes as separate video jobs and save a series manifest."""
    return _video_create_series(
        title, episodes, workflow, duration_seconds, width, height, fps, seed, style
    )


@mcp.tool()
def video_series_list() -> str:
    """List saved video series manifests and their submission status."""
    return _video_series_list()


if __name__ == "__main__":
    mcp.run(transport="stdio")
