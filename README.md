# DualSpec v0.1

> **One Source. Human-Alive. Agent-Native.**  
> An open standard (MIT / CC0), deterministic **0–100 Agent-Readiness Score**, zero-dependency Python CLI scanner, and **Interactive Living Spec** format for AI-agent, Web3, and SaaS websites.

- **Live Site:** [https://srider7733.github.io/dualspec/](https://srider7733.github.io/dualspec/)
- **Live x402 v2 Pay-Per-Scan API ($0.05 USDC on Base):** `https://dualspec-x402.dualspec-api.workers.dev/api/scan?url=https://example.com` ([demo](https://dualspec-x402.dualspec-api.workers.dev/api/demo) · [catalog](https://dualspec-x402.dualspec-api.workers.dev/.well-known/x402))
- **Open Specification:** [`SPEC.md`](./SPEC.md)
- **Live Public Benchmark (13 AI/x402/MCP sites):** [`benchmarks/README.md`](./benchmarks/README.md) · [`benchmarks/v0.1-dec2026.json`](./benchmarks/v0.1-dec2026.json)
- **Machine Manifests (dogfooded):** [`llms.txt`](./llms.txt) · [`spec.json`](./spec.json) · [`.well-known/agent.json`](./.well-known/agent.json)

---

## Quickstart (Zero External Dependencies)

Requires Python 3.9+ (stdlib only):

```bash
# Score any live URL and export report.json, audit.md, llms.txt, spec.json & SVG badge
python scanner.py https://example.com --out ./audit-output

# Self-check a local static site folder
python scanner.py --local . --out ./audit-self
```

---

## Why DualSpec?

Traditional sites and 20-page PDF whitepapers frustrate humans and force AI agents to scrape messy DOMs. DualSpec pairs **two synchronized faces** from one source of truth:

1. **Human Face (Living Spec):** Interactive single-page explainer understandable in under 30 seconds.
2. **Agent Face (Manifests):** Predictable `/llms.txt`, `/spec.json`, `/.well-known/agent.json`, plus clear **x402 / USDC** payment and **ERC-8004** identity metadata.

---

## December 2026 Benchmark Snapshot

**#1 `agent402.tools` — 90/100 (S-tier)** · #2 tie `mcp.so` & `x402-list.com` — **83/100 (A)** · full 13-site table in [`benchmarks/README.md`](./benchmarks/README.md).

---

## Services (Optional — Standard & Scanner Are Free Forever)

- **Quick Fix — $49 USDC (Base):** Full audit + drop-in `llms.txt` & `spec.json` + embeddable SVG badge (24h).
- **Living Spec Launch — $149 USDC (Base):** Interactive 1-page Living Spec site with Human/Agent toggle + x402/ERC-8004 readiness blueprint (48h).
- **Custom DualSpec Sprint — $299 USDC (Base):** Full Living Spec + OpenAPI/MCP/agent.json + starter x402 config (72h).

Contact: [@Ca_Sp_Er_](https://x.com/Ca_Sp_Er_) · License: [MIT](./LICENSE)
