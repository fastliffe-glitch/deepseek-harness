# FASTLIFE Video MCP

This optional MCP server exposes ComfyUI-backed video tools to the DSH agent.
It is **disabled by default** unless both `ARTEX_VIDEO_WORKER_URL` and
`ARTEX_VIDEO_WORKER_TOKEN` are present in the hosting environment.

## Required worker

Provision and configure the GPU worker separately. It must provide an
authenticated ComfyUI-compatible API over HTTPS, including:

- `/system_stats` and `/queue` for readiness checks;
- `/prompt` and `/history/{prompt_id}` for generation and status;
- `/upload/image` and `/upload/audio` for avatar inputs.

The app does not install GPU models, weights or custom nodes. Do not expose an
unauthenticated ComfyUI endpoint. The token must be at least 32 characters.

## Configure

Add these as secret environment variables in the hosting provider:

- `ARTEX_VIDEO_WORKER_URL`: HTTPS base URL for the authenticated worker.
- `ARTEX_VIDEO_WORKER_TOKEN`: random bearer token, 32+ characters.

When both are present, the DSH Web profile registers the `fastlife-video` MCP
server. If either is absent, the server remains disabled and consumes no
long-running Python worker process.

On first startup, FASTLIFE seeds
`/data/workspaces/video-workflows/manifest.json` from
`video-workflows.example.json`. The example contains **placeholder node IDs**.
Export API-format workflows from the GPU worker, place them in the matching
workspace paths, and replace every `REPLACE_WITH_...` mapping with the actual
ComfyUI node ID and input name. The agent reports missing graphs instead of
pretending a profile is ready.

## Tools

- `video_worker_status`
- `video_workflows_list`
- `video_generate`
- `video_avatar_speak`
- `video_job_status`
- `video_create_series`
- `video_series_list`

Avatar text-to-speech is not synthesized by this server. The selected ComfyUI
workflow must contain and configure its own TTS model. MuseTalk requires a
portrait and audio. Wan2.2 S2V requires a portrait plus speech text or audio.

The tools submit jobs and return worker job IDs/status. They do not provide a
separate full-screen video editor/gallery yet, automatically stitch series
episodes, or guarantee character continuity. A real completed worker job and
retrievable output are required before claiming that generation works.

## Tests

Run `python -m unittest discover -s deploy/fastlife/video_mcp/tests -v`.
Tests use a temporary workspace and mocked worker calls; they do not need a GPU
or send network requests.
