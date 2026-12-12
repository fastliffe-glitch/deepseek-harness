#!/usr/bin/env python3
"""Offline MCP stdio smoke tests for the optional FASTLIFE integrations."""
from __future__ import annotations

import asyncio
import os
import sys
import tempfile
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def inspect_server(name: str, command: str, args: list[str], env: dict[str, str]) -> None:
    params = StdioServerParameters(
        command=command,
        args=args,
        env={**os.environ, **env},
    )
    async with stdio_client(params, errlog=sys.stderr) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await asyncio.wait_for(session.initialize(), timeout=60)
            result = await asyncio.wait_for(session.list_tools(), timeout=30)
            names = [tool.name for tool in result.tools]
            if not names:
                raise RuntimeError(f"{name}: MCP handshake succeeded but no tools were listed")
            print(f"PASS: {name} MCP stdio initialized; tools={len(names)}; first={names[0]}")


async def main() -> None:
    with tempfile.TemporaryDirectory(prefix="fastlife-mcp-") as workspace:
        await inspect_server(
            "Token Savior",
            "/opt/fastlife-token-savior/.venv/bin/token-savior",
            [],
            {
                "WORKSPACE_ROOTS": workspace,
                "TOKEN_SAVIOR_PROFILE": "optimized",
            },
        )
        await inspect_server(
            "n8n-MCP documentation mode",
            "/usr/local/bin/n8n-mcp",
            [],
            {
                "MCP_MODE": "stdio",
                "LOG_LEVEL": "error",
                "DISABLE_CONSOLE_OUTPUT": "true",
            },
        )


if __name__ == "__main__":
    asyncio.run(main())
