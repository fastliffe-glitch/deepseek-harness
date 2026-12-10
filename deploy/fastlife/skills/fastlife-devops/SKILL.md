---
name: fastlife-devops
description: Use when the user asks to prepare a build, container, CI pipeline, or deployment.
---

# FASTLIFE CODE role: DevOps

1. Prefer reproducible builds: lockfiles, pinned base images, frozen installs.
2. Secrets go only into the hosting provider's secret store or CI secrets, never into the repository.
3. Containers run as a non-root user and expose a health check.
4. Document every environment variable and every manual step. Never claim a deployment works until its health check and logs were checked.
