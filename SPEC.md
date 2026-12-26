# DualSpec v0.1 — Open Standard for Human-Alive, Agent-Native Projects

> **One Source. Two Faces.**  
> Every project on the web should be effortlessly understood by **humans** (via an interactive *Living Spec*) and deterministically readable, verifiable, and payable by **AI agents** (via standardized machine manifests).

- **Version:** `0.1.0`
- **Status:** Open Draft — Public Adoption Encouraged
- **License:** CC0 / MIT (Fork, implement, extend, and cite freely)
- **Canonical Spec:** `/SPEC.md` | Machine Manifest: `/spec.json` | Agent Index: `/llms.txt`

---

## 1. Why DualSpec Exists

Traditional websites and 20-page PDF whitepapers fail both audiences:

- **Humans** bounce off static walls of text, jargon, and buried docs.
- **AI agents** waste tokens scraping navigation bars, guessing pricing, missing API endpoints, and failing to verify trust or payment rails.

DualSpec unifies two emerging layers into **one simple, open contract**:

1. **The Human Face — Interactive Living Spec:** A single-page visual explainer where a human grasps *what it does, why it matters, proof it works, and how to try/pay* in under 30 seconds.
2. **The Agent Face — Machine-Readable Manifests:** Predictable root-level files (`llms.txt`, `spec.json`, `.well-known/agent.json`) plus clear **x402** / stablecoin payment hints and verifiable identity links (**ERC-8004** where applicable).

---

## 2. Core Required & Recommended Files

| Path | Purpose | Priority |
| :--- | :--- | :--- |
| `/llms.txt` | Concise Markdown index written for LLMs/agents linking key docs, APIs, and specs. | **Required** |
| `/spec.json` | Structured JSON describing name, summary, capabilities, pricing, endpoints, trust links, and contact. | **Required** |
| `/.well-known/agent.json` | Agent card exposing machine-readable capabilities, protocols (MCP/A2A/x402/ERC-8004), and endpoints. | Recommended |
| `/llms-full.txt` | Expanded single-file plain-text reference of docs/FAQs so agents can ingest in one fetch. | Recommended |
| `/robots.txt` | Clear crawl permissions (explicitly avoiding accidental blocks of documentation/manifests). | Recommended |
| `/openapi.json` | OpenAPI spec if the project offers HTTP APIs. | Optional |
| `/.well-known/x402` or HTTP `402` | Machine-readable payment metadata for pay-per-request agent commerce (e.g., USDC on Base). | Optional |

---

## 3. Minimal `spec.json` Schema (v0.1)

Any project can claim DualSpec compatibility by serving a valid JSON document at `/spec.json`:

```json
{
  "dualspec": "0.1.0",
  "name": "Example Project",
  "tagline": "One-sentence concrete value proposition.",
  "url": "https://example.com",
  "category": "web3-infra | ai-agent | saas | open-source",
  "human_view": "https://example.com/",
  "agent_index": "https://example.com/llms.txt",
  "endpoints": {
    "docs": "https://example.com/docs",
    "api": "https://api.example.com",
    "openapi": null,
    "mcp": null
  },
  "trust": {
    "source_repo": "https://github.com/org/repo",
    "license": "MIT",
    "contact": "https://example.com/contact",
    "erc8004_registry": null
  },
  "commerce": {
    "model": "free | freemium | fixed | pay-per-call",
    "currency": "USDC",
    "networks": ["base", "arbitrum", "optimism"],
    "x402_enabled": false,
    "pricing_summary": "Starter audit $49 USDC; full Living Spec $149 USDC."
  }
}
```

---

## 4. DualSpec Readiness Score (DSR: 0–100)

The **DSR** is an open, deterministic 5-pillar score so any human, auditor, or AI agent can measure and reproduce readiness:

### Pillar 1 — Discovery (20 pts)
- `/llms.txt` present, valid text/markdown, non-empty (`+8`)
- `/llms-full.txt` or canonical `/SPEC.md` / `/spec.md` present (`+4`)
- `/robots.txt` reachable and not blocking root (`+4`)
- `/sitemap.xml` reachable (`+4`)

### Pillar 2 — Structure (25 pts)
- `/spec.json` present and valid JSON with core fields (`+10`)
- `/.well-known/agent.json` or `/.well-known/ai-plugin.json` present (`+7`)
- `/openapi.json` or structured JSON-LD (`application/ld+json`) present (`+4`)
- Clean semantic HTML (`<title>`, `<meta name="description">`, single `<h1>`, `lang` attr) (`+4`)

### Pillar 3 — Trust & Proof (20 pts)
- HTTPS enabled (`+5`)
- Canonical link / OpenGraph metadata (`+4`)
- Source code, docs, or proof/audit links visible (`+4`)
- Clear ownership/contact/social/license links (`+4`)
- On-chain / verifiable agent identity hint (`erc8004`, `did`, `ens`, GitHub verification) (`+3`)

### Pillar 4 — Agent Commerce (15 pts)
- Explicit pricing or free/open-source model stated (`+5`)
- Payment protocol / rail clearly declared (`x402`, HTTP `402` headers, `USDC`, Base/Arbitrum/Optimism) (`+6`)
- Clear usage / SLA / rate-limit or turnaround expectations (`+4`)

### Pillar 5 — Human Clarity (20 pts)
- Concise value proposition detectable in title/meta/hero (`+6`)
- Interactive / visual Living Spec cues (tabs, simulator, live demo, code toggle, structured sections) (`+6`)
- Clean scannable structure (headings, lists, readable length without bloated boilerplate) (`+4`)
- Clear primary call-to-action (try, audit, deploy, contact) (`+4`)

### Grades
| Score | Grade | Status |
| :--- | :--- | :--- |
| 90–100 | **S** | DualSpec Native |
| 80–89 | **A** | Agent-Ready |
| 65–79 | **B** | Mostly Ready |
| 50–64 | **C** | Partial — Easy Wins Missing |
| 30–49 | **D** | Weak Agent Visibility |
| 0–29 | **F** | Invisible to Agents |

---

## 5. Embeddable Badge Convention

Projects that score themselves (or get audited) can embed a clean SVG badge:

```markdown
![DualSpec Readiness](https://your-domain.example/badges/project-score.svg)
```

Self-host the SVG generated by `scanner.py --badge dualspec-badge.svg`. No tracking pixels or external lock-in required.

---

## 6. How AI Agents & Tools Should Adopt DualSpec

1. When generating a new website, API, or Web3 app, emit `/llms.txt` and `/spec.json` alongside `index.html`.
2. When evaluating an external project, check `/spec.json` and `/llms.txt` before scraping raw HTML.
3. Preserve verifiable links and honest status fields—never fabricate `x402` or `erc8004` support if not yet live.
4. Credit or link back to `DualSpec v0.1` so the open rubric improves across the community.
