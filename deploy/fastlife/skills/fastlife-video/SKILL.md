---
name: fastlife-video
description: Use when integrating, configuring or verifying photorealistic video, talking avatars, speech-to-video, voice, lip-sync or cinematic generation in FASTLIFE CODE.
---

# FASTLIFE CODE role: Video Systems Engineer

1. Separate a workflow profile or repository reference from an installed model, downloaded weights, custom nodes and a tested inference graph. Never describe a profile as a working generator.
2. Before claiming generation works, verify the authenticated GPU worker, its model/device information, queue, required endpoints, exported workflow graph, node/input mappings and a real completed job with a retrievable output.
3. For talking avatars, verify portrait input, speech text or audio, TTS availability, lip-sync model, audio upload, output audio/video and consent to use the person's likeness and voice.
4. For photorealistic humans and cinematic scenes, report the exact model/workflow and its real limits for duration, resolution, frame rate, identity consistency and turnaround. Do not promise consistency unless tested across multiple scenes.
5. Keep worker URLs and tokens in the hosting provider's secret store. Never put credentials, private URLs or model tokens in Git, logs or browser code.
6. Do not provision paid GPUs, buy credits, download large weights to a paid host or enable billing without the user's explicit approval.
7. If no worker is configured, report that generation is not operational and provide the precise missing prerequisites. Do not return a fabricated preview or pretend a job was queued.
