# DualSpec v0.1 Public Benchmark — December 2026

Reproducible, deterministic **0–100 Agent-Readiness** measurements taken directly with [`scanner.py`](../scanner.py) against live HTTP 200 websites on **December 23, 2026**.

> **Note:** Two additional directories (`mcpmarket.com`, `cursor.directory`) returned HTTP 429 rate-limit checkpoints and are excluded rather than assigned misleading scores.

## Results (13 Live Sites)

| Rank | Site | Score | Grade | Discovery (20) | Structure (25) | Trust (20) | Commerce (15) | Clarity (20) | Missing Signals |
| :-: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| 1 | [agent402.tools](https://agent402.tools) | **90** | **S** | 20 | 15 | 20 | 15 | 20 | `/spec.json` |
| 2 | [mcp.so](https://mcp.so) | **83** | **A** | 20 | 8 | 20 | 15 | 20 | `/spec.json`, `/.well-known/agent.json` |
| 2 | [x402-list.com](https://x402-list.com) | **83** | **A** | 20 | 8 | 20 | 15 | 20 | `/spec.json`, `/.well-known/agent.json` |
| 4 | [kiosqai.com](https://kiosqai.com) | **79** | B | 16 | 8 | 20 | 15 | 20 | `/SPEC.md` or `llms-full.txt`, `/spec.json`, `/.well-known/agent.json` |
| 4 | [x402tools.com](https://x402tools.com) | **79** | B | 16 | 8 | 20 | 15 | 20 | `/SPEC.md` or `llms-full.txt`, `/spec.json`, `/.well-known/agent.json` |
| 6 | [glama.ai](https://glama.ai) | **73** | B | 16 | 8 | 20 | 9 | 20 | `/SPEC.md`, `/spec.json`, `agent.json`, payment rail |
| 7 | [x402.new](https://x402.new) | **72** | B | 16 | 8 | 17 | 11 | 20 | `/SPEC.md`, `/spec.json`, `agent.json`, identity hint, SLA |
| 8 | [8004build.com](https://8004build.com) | **71** | B | 8 | 8 | 20 | 15 | 20 | `/llms.txt`, `/SPEC.md`, `/spec.json`, `agent.json` |
| 8 | [8004scan.io](https://8004scan.io) | **71** | B | 8 | 8 | 20 | 15 | 20 | `/llms.txt`, `/SPEC.md`, `/spec.json`, `agent.json` |
| 10 | [pulsemcp.com](https://pulsemcp.com) | **69** | B | 16 | 4 | 20 | 9 | 20 | `/SPEC.md`, `/spec.json`, `agent.json`, schema, payment rail |
| 11 | [aifimap.com](https://aifimap.com) | **65** | B | 8 | 8 | 20 | 9 | 20 | `/llms.txt`, `/SPEC.md`, `/spec.json`, `agent.json`, payment rail |
| 12 | [smithery.ai](https://smithery.ai) | **53** | C | 8 | 4 | 16 | 9 | 16 | 8 missing signals |
| 13 | [8004agents.ai](https://8004agents.ai) | **43** | D | 4 | 4 | 12 | 11 | 12 | 11 missing signals |

Raw structured JSON: [`v0.1-dec2026.json`](./v0.1-dec2026.json)

## Key Finding

**13 out of 13** live AI-agent, x402, and MCP sites lack a minimal `/spec.json` manifest, and **12 out of 13** lack `/.well-known/agent.json` (only `agent402.tools` exposed it, earning #1 at **90/100 S-tier**).

## Re-run or Dispute a Score

```bash
python scanner.py https://your-site.com --out ./audit-output
```

If any measurement is outdated after an update to your site, open an issue or re-run the scanner and PR the updated record.
