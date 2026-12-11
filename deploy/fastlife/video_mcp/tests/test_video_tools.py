import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import video_tools


class VideoToolsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.graph = {
            "1": {
                "class_type": "TextEncode",
                "inputs": {
                    "text": "old prompt",
                    "negative": "old negative",
                    "seed": 1,
                    "width": 512,
                    "height": 512,
                    "frames": 24,
                    "fps": 24,
                    "prefix": "old",
                    "image": "old.png",
                    "audio": "old.wav",
                    "speech": "old text",
                },
            }
        }
        workflow_dir = self.root / "video-workflows"
        workflow_dir.mkdir()
        (workflow_dir / "ltx-api.json").write_text(json.dumps(self.graph), encoding="utf-8")
        mappings = {
            field: {"id": "1", "input": input_name}
            for field, input_name in {
                "prompt": "text",
                "negative_prompt": "negative",
                "seed": "seed",
                "width": "width",
                "height": "height",
                "frames": "frames",
                "fps": "fps",
                "filename_prefix": "prefix",
                "source_image": "image",
                "source_audio": "audio",
                "speech_text": "speech",
            }.items()
        }
        (workflow_dir / "manifest.json").write_text(
            json.dumps({"ltx_draft": {"workflow_file": "video-workflows/ltx-api.json", "nodes": mappings}}),
            encoding="utf-8",
        )
        self.workspace_patch = patch.object(video_tools, "WORKSPACE", self.root)
        self.workspace_patch.start()
        self.env_patch = patch.dict(
            os.environ,
            {
                "ARTEX_VIDEO_WORKFLOWS": "video-workflows/manifest.json",
                "ARTEX_VIDEO_SERIES_DIR": "video-series",
            },
            clear=False,
        )
        self.env_patch.start()

    def tearDown(self):
        self.env_patch.stop()
        self.workspace_patch.stop()
        self.temp.cleanup()

    def test_build_graph_maps_prompt_style_duration_and_output_name(self):
        graph = video_tools._build_graph(
            "ltx_draft", "A sunrise over the ocean", 8, 1280, 720, 24, 42,
            "animation", "series/test/01",
        )
        inputs = graph["1"]["inputs"]
        self.assertEqual(inputs["text"], "animation style. A sunrise over the ocean")
        self.assertEqual(inputs["frames"], 192)
        self.assertEqual(inputs["seed"], 42)
        self.assertEqual(inputs["prefix"], "series/test/01")
        self.assertEqual(self.graph["1"]["inputs"]["text"], "old prompt")

    def test_build_graph_rejects_prompt_and_resolution_errors(self):
        with self.assertRaises(ValueError):
            video_tools._build_graph("ltx_draft", " ", 5, 1280, 720, 24, None, "photorealistic", "x")
        with self.assertRaises(ValueError):
            video_tools._build_graph("ltx_draft", "prompt", 5, 1279, 720, 24, None, "photorealistic", "x")

    def test_worker_requires_token_and_https_for_remote_hosts(self):
        with patch.dict(os.environ, {"ARTEX_VIDEO_WORKER_URL": "https://gpu.example"}, clear=False):
            os.environ.pop("ARTEX_VIDEO_WORKER_TOKEN", None)
            with self.assertRaises(RuntimeError):
                video_tools._worker_config()
        with patch.dict(
            os.environ,
            {
                "ARTEX_VIDEO_WORKER_URL": "http://gpu.example",
                "ARTEX_VIDEO_WORKER_TOKEN": "x" * 32,
            },
            clear=False,
        ):
            with self.assertRaises(ValueError):
                video_tools._worker_config()

    def test_submit_sends_mapped_graph_to_authenticated_worker(self):
        response = Mock(ok=True, is_redirect=False, status_code=200)
        response.json.return_value = {"prompt_id": "11111111-1111-4111-8111-111111111111"}
        env = {
            "ARTEX_VIDEO_WORKER_URL": "https://gpu.example",
            "ARTEX_VIDEO_WORKER_TOKEN": "s" * 40,
        }
        with patch.dict(os.environ, env, clear=False), patch.object(
            video_tools.requests, "request", return_value=response
        ) as request:
            result = video_tools._submit(
                "ltx_draft", "A quiet mountain lake", duration_seconds=4, width=1280,
                height=720, fps=24, seed=7, style="photorealistic",
                filename_prefix="opencode/test",
            )
        self.assertEqual(result["status"], "queued")
        self.assertEqual(result["prompt_id"], "11111111-1111-4111-8111-111111111111")
        call = request.call_args.kwargs
        self.assertEqual(call["headers"]["Authorization"], f"Bearer {'s' * 40}")
        self.assertFalse(call["allow_redirects"])
        self.assertEqual(call["json"]["prompt"]["1"]["inputs"]["frames"], 96)

    def test_submit_requires_media_inputs_before_uploading(self):
        manifest_path = self.root / "video-workflows/manifest.json"
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["ltx_draft"]["required_inputs"] = ["source_image"]
        manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
        with patch.object(video_tools, "_upload_media") as upload:
            with self.assertRaisesRegex(ValueError, "requires inputs: source_image"):
                video_tools._submit(
                    "ltx_draft", "prompt", duration_seconds=5, width=1280, height=720,
                    fps=24, seed=None, style="photorealistic", filename_prefix="test",
                )
        upload.assert_not_called()

    def test_avatar_speak_requires_exactly_one_speech_input(self):
        with self.assertRaisesRegex(ValueError, "exactly one"):
            video_tools.video_avatar_speak("portrait.png")
        with patch.object(
            video_tools,
            "_submit",
            return_value={"prompt_id": "11111111-1111-4111-8111-111111111111", "status": "queued"},
        ) as submit:
            result = json.loads(video_tools.video_avatar_speak("portrait.png", speech_text="Hello"))
        self.assertEqual(result["status"], "queued")
        self.assertEqual(submit.call_args.kwargs["speech_text"], "Hello")
        self.assertEqual(submit.call_args.kwargs["source_image_path"], "portrait.png")

    def test_workflow_catalog_names_all_six_requested_projects(self):
        example = Path(__file__).resolve().parents[1] / "video-workflows.example.json"
        manifest = json.loads(example.read_text(encoding="utf-8"))
        components = {entry["component"] for entry in manifest.values()}
        self.assertTrue(any("LTX" in name for name in components))
        self.assertIn("FastVideo", components)
        self.assertIn("Wan2.2", components)
        self.assertIn("Wan2.2 S2V", components)
        self.assertIn("MuseTalk", components)
        self.assertIn("ai-avatar-system", components)
        self.assertIn("DiffSynth-Studio", components)

    def test_workflow_catalog_reports_missing_model_graphs_as_not_ready(self):
        profiles = json.loads(video_tools.video_workflows_list())
        self.assertEqual(len(profiles), 1)
        self.assertTrue(profiles[0]["workflow_file_present"])
        manifest_path = self.root / "video-workflows/manifest.json"
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["ltx_draft"]["workflow_file"] = "video-workflows/not-exported.json"
        manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
        profiles = json.loads(video_tools.video_workflows_list())
        self.assertFalse(profiles[0]["workflow_file_present"])

    def test_media_upload_rejects_paths_outside_workspace_and_unknown_extensions(self):
        with self.assertRaises(ValueError):
            video_tools._upload_media("../outside.png", "image")
        invalid = self.root / "workspace.exe"
        invalid.write_bytes(b"test")
        with self.assertRaisesRegex(ValueError, "Unsupported image"):
            video_tools._upload_media("workspace.exe", "image")

    def test_series_records_partial_failure_without_losing_queued_episodes(self):
        with patch.object(
            video_tools,
            "_submit",
            side_effect=[
                {"prompt_id": "11111111-1111-4111-8111-111111111111", "workflow": "ltx_draft", "status": "queued"},
                RuntimeError("worker unavailable"),
            ],
        ):
            with self.assertRaisesRegex(RuntimeError, "Series .* is partial with 1 queued episode"):
                video_tools.video_create_series("Pilot", ["Scene one", "Scene two"])
        manifests = list((self.root / "video-series").glob("*.json"))
        self.assertEqual(len(manifests), 1)
        saved = json.loads(manifests[0].read_text(encoding="utf-8"))
        self.assertEqual(saved["status"], "partial")
        self.assertEqual(saved["queued_count"], 1)


if __name__ == "__main__":
    unittest.main()
