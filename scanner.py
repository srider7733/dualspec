#!/usr/bin/env python3
"""
DualSpec v0.1 CLI Scanner (Zero External Dependencies)
Scores any live URL or local directory on the 0-100 DualSpec Readiness Score,
and generates:
  - Terminal summary
  - JSON report (report.json)
  - Markdown outreach audit (audit.md)
  - Starter llms.txt & spec.json
  - Embeddable SVG badge (dualspec-badge.svg)

Usage:
  python scanner.py https://example.com --out ./out/example
  python scanner.py --local . --out ./out/self
"""

from __future__ import annotations

import argparse
import html.parser
import json
import os
import re
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


USER_AGENT = "DualSpec-Scanner/0.1 (+https://github.com/srider7733/dualspec)"
TIMEOUT = 10


class PageInspector(html.parser.HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.in_title = False
        self.in_h1 = False
        self.in_jsonld = False
        self.in_script = False
        self.in_style = False
        self.title_parts: list[str] = []
        self.h1_parts: list[str] = []
        self.text_parts: list[str] = []
        self.jsonld_blocks: list[str] = []
        self.meta_description = ""
        self.has_og = False
        self.has_canonical = False
        self.has_lang = False
        self.heading_count = 0
        self.list_count = 0
        self.button_or_cta = 0
        self.interactive_signals = 0
        self.links: list[str] = []
        self.h1_count = 0
        self.has_nav_or_main = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr = {k.lower(): (v or "") for k, v in attrs}
        t = tag.lower()
        if t == "html" and attr.get("lang"):
            self.has_lang = True
        elif t == "title":
            self.in_title = True
        elif t == "h1":
            self.in_h1 = True
            self.h1_count += 1
            self.heading_count += 1
        elif t in ("h2", "h3", "h4"):
            self.heading_count += 1
        elif t in ("ul", "ol", "table"):
            self.list_count += 1
        elif t in ("main", "article", "section"):
            self.has_nav_or_main = True
        elif t == "meta":
            name = attr.get("name", "").lower()
            prop = attr.get("property", "").lower()
            if name == "description" and attr.get("content", "").strip():
                self.meta_description = attr["content"].strip()
            if prop.startswith("og:") or name.startswith("twitter:"):
                self.has_og = True
        elif t == "link":
            if "canonical" in attr.get("rel", "").lower():
                self.has_canonical = True
        elif t == "a":
            href = attr.get("href", "").strip()
            if href:
                self.links.append(href)
            cls = attr.get("class", "").lower()
            if "btn" in cls or "cta" in cls:
                self.button_or_cta += 1
        elif t in ("button", "input", "select", "details", "dialog"):
            self.interactive_signals += 1
            if t == "button":
                self.button_or_cta += 1
        elif t == "script":
            self.in_script = True
            if attr.get("type", "").lower() == "application/ld+json":
                self.in_jsonld = True
            if not attr.get("src"):
                self.interactive_signals += 1
        elif t == "style":
            self.in_style = True

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "title":
            self.in_title = False
        elif t == "h1":
            self.in_h1 = False
        elif t == "script":
            self.in_script = False
            self.in_jsonld = False
        elif t == "style":
            self.in_style = False

    def handle_data(self, data: str) -> None:
        if self.in_jsonld:
            self.jsonld_blocks.append(data)
            return
        if self.in_script or self.in_style:
            return
        clean = " ".join(data.split())
        if not clean:
            return
        if self.in_title:
            self.title_parts.append(clean)
        if self.in_h1:
            self.h1_parts.append(clean)
        self.text_parts.append(clean)

    @property
    def title(self) -> str:
        return " ".join(self.title_parts).strip()

    @property
    def h1(self) -> str:
        return " ".join(self.h1_parts).strip()

    @property
    def body_text(self) -> str:
        return " ".join(self.text_parts)


def fetch_url(url: str) -> tuple[int, dict[str, str], str]:
    ctx = ssl.create_default_context()
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT, context=ctx) as resp:
            status = getattr(resp, "status", 200)
            headers = {k.lower(): v for k, v in resp.headers.items()}
            raw = resp.read(500_000)
            text = raw.decode("utf-8", errors="replace")
            return status, headers, text
    except urllib.error.HTTPError as e:
        headers = {k.lower(): v for k, v in e.headers.items()} if e.headers else {}
        body = ""
        try:
            body = e.read(50_000).decode("utf-8", errors="replace")
        except Exception:
            pass
        return e.code, headers, body
    except Exception:
        return 0, {}, ""


def fetch_local(root: Path, rel_path: str) -> tuple[int, dict[str, str], str]:
    target = root / rel_path.lstrip("/")
    if rel_path in ("/", ""):
        target = root / "index.html"
    if not target.exists() or not target.is_file():
        return 404, {}, ""
    try:
        return 200, {"content-type": "text/plain"}, target.read_text(encoding="utf-8", errors="replace")
    except Exception:
        return 0, {}, ""


def grade_for(score: int) -> tuple[str, str]:
    if score >= 90:
        return "S", "DualSpec Native"
    if score >= 80:
        return "A", "Agent-Ready"
    if score >= 65:
        return "B", "Mostly Ready"
    if score >= 50:
        return "C", "Partial — Easy Wins Missing"
    if score >= 30:
        return "D", "Weak Agent Visibility"
    return "F", "Invisible to Agents"


def badge_color(score: int) -> str:
    if score >= 90:
        return "#10b981"
    if score >= 80:
        return "#22c55e"
    if score >= 65:
        return "#3b82f6"
    if score >= 50:
        return "#f59e0b"
    if score >= 30:
        return "#f97316"
    return "#ef4444"


def render_svg_badge(score: int, grade: str, label: str = "DualSpec") -> str:
    value_text = f"{score}/100 ({grade})"
    left_w = max(72, len(label) * 7 + 20)
    right_w = max(92, len(value_text) * 7 + 20)
    total_w = left_w + right_w
    color = badge_color(score)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{total_w}" height="24" role="img" aria-label="{label}: {value_text}">
  <linearGradient id="ds" x2="0" y2="100%">
    <stop offset="0" stop-color="#fff" stop-opacity=".12"/>
    <stop offset="1" stop-opacity=".12"/>
  </linearGradient>
  <clipPath id="r">
    <rect width="{total_w}" height="24" rx="5" fill="#fff"/>
  </clipPath>
  <g clip-path="url(#r)">
    <rect width="{left_w}" height="24" fill="#111827"/>
    <rect x="{left_w}" width="{right_w}" height="24" fill="{color}"/>
    <rect width="{total_w}" height="24" fill="url(#ds)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11" font-weight="700">
    <text x="{left_w / 2:.1f}" y="16">{label}</text>
    <text x="{left_w + right_w / 2:.1f}" y="16">{value_text}</text>
  </g>
</svg>
"""


def looks_like_json(text: str) -> bool:
    try:
        data = json.loads(text)
        return isinstance(data, (dict, list))
    except Exception:
        return False


def is_real_text(status: int, text: str) -> bool:
    if status != 200:
        return False
    stripped = text.strip()
    if len(stripped) < 20:
        return False
    # Guard against SPA HTML fallback masquerading as llms.txt / robots.txt
    if stripped.lower().startswith(("<!doctype html", "<html")):
        return False
    return True


def run_audit(target: str, is_local: bool) -> dict[str, Any]:
    if is_local:
        root = Path(target).resolve()
        base_url = f"local://{root.name}"
        is_https = True  # local self-check assumes HTTPS in production
        fetcher = lambda path: fetch_local(root, path)
        home_status, home_headers, home_html = fetcher("/")
    else:
        parsed = urllib.parse.urlparse(target if "://" in target else f"https://{target}")
        base_url = f"{parsed.scheme}://{parsed.netloc}"
        is_https = parsed.scheme.lower() == "https"
        fetcher = lambda path: fetch_url(urllib.parse.urljoin(base_url, path))
        home_status, home_headers, home_html = fetch_url(target if "://" in target else base_url)

    inspector = PageInspector()
    if home_html:
        try:
            inspector.feed(home_html)
        except Exception:
            pass

    body_lower = inspector.body_text.lower()
    all_links_lower = " ".join(inspector.links).lower()

    llms_s, _, llms_t = fetcher("/llms.txt")
    llms_full_s, _, llms_full_t = fetcher("/llms-full.txt")
    spec_md_s, _, spec_md_t = fetcher("/SPEC.md")
    if not is_real_text(spec_md_s, spec_md_t):
        spec_md_s, _, spec_md_t = fetcher("/spec.md")
    robots_s, _, robots_t = fetcher("/robots.txt")
    sitemap_s, _, sitemap_t = fetcher("/sitemap.xml")
    spec_json_s, _, spec_json_t = fetcher("/spec.json")
    agent_json_s, _, agent_json_t = fetcher("/.well-known/agent.json")
    ai_plugin_s, _, ai_plugin_t = fetcher("/.well-known/ai-plugin.json")
    openapi_s, _, openapi_t = fetcher("/openapi.json")
    x402_s, x402_h, x402_t = fetcher("/.well-known/x402")

    combined_manifest_text = "\n".join([llms_t, spec_json_t, agent_json_t, spec_md_t, home_html]).lower()

    checks: list[dict[str, Any]] = []

    def add(pillar: str, name: str, passed: bool, pts: int, max_pts: int, note: str, fix: str = "") -> None:
        checks.append({
            "pillar": pillar,
            "name": name,
            "passed": passed,
            "points": pts if passed else 0,
            "max_points": max_pts,
            "note": note,
            "fix": fix,
        })

    # Pillar 1: Discovery (20 pts)
    has_llms = is_real_text(llms_s, llms_t)
    add(
        "discovery",
        "llms.txt index",
        has_llms,
        8,
        8,
        f"Found ({len(llms_t)} chars)" if has_llms else "Missing or returns HTML fallback",
        "Add a concise Markdown /llms.txt summarizing product, docs, pricing, and key URLs.",
    )
    has_full_or_spec = is_real_text(llms_full_s, llms_full_t) or is_real_text(spec_md_s, spec_md_t)
    add(
        "discovery",
        "llms-full.txt or SPEC.md",
        has_full_or_spec,
        4,
        4,
        "Canonical Markdown spec/full index found" if has_full_or_spec else "No /llms-full.txt or /SPEC.md found",
        "Publish /SPEC.md or /llms-full.txt so AI agents can ingest your full context in one request.",
    )
    robots_ok = is_real_text(robots_s, robots_t) and not bool(
        re.search(r"user-agent:\s*\*[\s\S]{0,60}disallow:\s*/\s*$", robots_t.lower(), re.MULTILINE)
    )
    add(
        "discovery",
        "robots.txt crawlable",
        robots_ok,
        4,
        4,
        "Reachable and not blocking root" if robots_ok else "Missing or blocking root crawl",
        "Add /robots.txt allowing documentation and agent manifest paths.",
    )
    sitemap_ok = sitemap_s == 200 and ("<urlset" in sitemap_t.lower() or "<sitemapindex" in sitemap_t.lower())
    add(
        "discovery",
        "sitemap.xml present",
        sitemap_ok,
        4,
        4,
        "Valid XML sitemap found" if sitemap_ok else "No /sitemap.xml detected",
        "Publish /sitemap.xml listing core public pages and docs.",
    )

    # Pillar 2: Structure (25 pts)
    spec_json_obj: dict[str, Any] = {}
    spec_json_ok = spec_json_s == 200 and looks_like_json(spec_json_t)
    if spec_json_ok:
        try:
            loaded = json.loads(spec_json_t)
            if isinstance(loaded, dict):
                spec_json_obj = loaded
        except Exception:
            pass
    core_fields_ok = spec_json_ok and bool(spec_json_obj.get("name")) and bool(
        spec_json_obj.get("tagline") or spec_json_obj.get("description")
    )
    add(
        "structure",
        "Valid /spec.json manifest",
        core_fields_ok,
        10,
        10,
        "Valid DualSpec JSON with core fields" if core_fields_ok else "Missing or incomplete /spec.json",
        "Serve /spec.json following DualSpec v0.1 schema (name, tagline, endpoints, trust, commerce).",
    )
    agent_card_ok = (agent_json_s == 200 and looks_like_json(agent_json_t)) or (
        ai_plugin_s == 200 and looks_like_json(ai_plugin_t)
    )
    add(
        "structure",
        "Agent card (/.well-known/agent.json)",
        agent_card_ok,
        7,
        7,
        "Machine-readable agent card found" if agent_card_ok else "No /.well-known/agent.json or ai-plugin.json",
        "Add /.well-known/agent.json listing capabilities, endpoints, and supported payment rails.",
    )
    schema_ok = (openapi_s == 200 and looks_like_json(openapi_t)) or len(inspector.jsonld_blocks) > 0
    add(
        "structure",
        "OpenAPI or JSON-LD schema",
        schema_ok,
        4,
        4,
        "Structured API/JSON-LD metadata detected" if schema_ok else "No /openapi.json or JSON-LD detected",
        "Add JSON-LD schema in <head> or publish /openapi.json if exposing HTTP endpoints.",
    )
    semantic_ok = bool(inspector.title) and bool(inspector.meta_description) and inspector.h1_count == 1 and inspector.has_lang
    add(
        "structure",
        "Clean semantic HTML",
        semantic_ok,
        4,
        4,
        "Title, description, lang, and single H1 present" if semantic_ok else "Missing title, meta description, lang, or single H1",
        "Ensure <html lang='en'>, descriptive <title>, <meta name='description'>, and exactly one <h1>.",
    )

    # Pillar 3: Trust & Proof (20 pts)
    add(
        "trust",
        "HTTPS transport",
        is_https,
        5,
        5,
        "Using HTTPS (production assumed in local mode)" if is_https else "Not using HTTPS",
        "Serve site and all manifests over HTTPS.",
    )
    add(
        "trust",
        "Canonical / OpenGraph meta",
        inspector.has_canonical or inspector.has_og,
        4,
        4,
        "Canonical or OpenGraph/Twitter tags present" if (inspector.has_canonical or inspector.has_og) else "Missing canonical & OG metadata",
        "Add rel='canonical' and og:title / og:description metadata.",
    )
    has_proof_links = any(
        k in all_links_lower or k in combined_manifest_text
        for k in ("github.com", "gitlab.com", "license", "mit", "cc0", "audit", "benchmark", "docs", "spec.md")
    )
    add(
        "trust",
        "Source, docs, or proof links",
        has_proof_links,
        4,
        4,
        "Verifiable repo/docs/license/proof signals found" if has_proof_links else "No obvious repo, license, or proof links found",
        "Link public repo, live examples, reproducible benchmarks, or license directly from page and spec.json.",
    )
    has_contact = any(
        k in all_links_lower or k in combined_manifest_text
        for k in ("mailto:", "contact", "x.com/", "twitter.com/", "t.me/", "discord", "telegram")
    )
    add(
        "trust",
        "Ownership & contact signals",
        has_contact,
        4,
        4,
        "Clear contact / social channel found" if has_contact else "No obvious contact or ownership channel found",
        "Expose clear contact info (email, X, Telegram, or GitHub) in footer and spec.json.",
    )
    has_onchain_id = any(
        k in combined_manifest_text for k in ("erc-8004", "erc8004", "did:", "ens ", ".eth", "registry", "on-chain")
    )
    add(
        "trust",
        "Verifiable / on-chain identity hint",
        has_onchain_id,
        3,
        3,
        "On-chain/ERC-8004/DID identity reference found" if has_onchain_id else "No ERC-8004/DID/ENS identity hint found",
        "Declare an ENS, DID, or ERC-8004 registry pointer when ready for agent-to-agent trust.",
    )

    # Pillar 4: Agent Commerce (15 pts)
    has_pricing = any(
        k in combined_manifest_text for k in ("pricing", "price", "free", "open-source", "open source", "usdc", "$", "plan", "tier")
    )
    add(
        "commerce",
        "Explicit pricing or free model",
        has_pricing,
        5,
        5,
        "Pricing or free/open model clearly stated" if has_pricing else "No pricing or free/open model detected",
        "State explicitly whether your product is free, open-source, subscription, or fixed-price.",
    )
    x402_header = (
        home_status == 402
        or x402_s in (200, 402)
        or "x402" in combined_manifest_text
        or "x-payment" in " ".join(home_headers.keys())
        or "x-payment" in " ".join(x402_h.keys())
        or ("usdc" in combined_manifest_text and any(n in combined_manifest_text for n in ("base", "arbitrum", "optimism", "ethereum")))
    )
    add(
        "commerce",
        "Payment rail / x402 declaration",
        x402_header,
        6,
        6,
        "Machine-readable payment rail (x402/USDC/L2) referenced" if x402_header else "No x402 or L2 USDC payment details found",
        "Add commerce.currency, networks (e.g. base), and x402 status in /spec.json or expose HTTP 402 headers.",
    )
    has_turnaround = any(
        k in combined_manifest_text for k in ("turnaround", "hours", "sla", "rate limit", "rate-limit", "latency", "24h", "48h", "72h", "instant")
    )
    add(
        "commerce",
        "Turnaround / SLA / limit clarity",
        has_turnaround,
        4,
        4,
        "Delivery speed, SLA, or usage terms mentioned" if has_turnaround else "No SLA, rate limit, or turnaround timing stated",
        "State expected response time, delivery window, or API rate limits clearly.",
    )

    # Pillar 5: Human Clarity (20 pts)
    prop_ok = len(inspector.title) >= 6 and (len(inspector.h1) >= 4 or len(inspector.meta_description) >= 25)
    add(
        "clarity",
        "Clear <30s value proposition",
        prop_ok,
        6,
        6,
        "Title + hero/meta clearly present" if prop_ok else "Weak or missing hero/title/meta value proposition",
        "Lead with one crisp sentence: who it is for, what problem it solves, and the immediate outcome.",
    )
    interactive_ok = inspector.interactive_signals >= 2
    add(
        "clarity",
        "Interactive Living Spec cues",
        interactive_ok,
        6,
        6,
        f"Detected {inspector.interactive_signals} interactive element(s)/script(s)" if interactive_ok else "Static page with minimal interactive cues",
        "Add a live simulator, Human/Agent view toggle, interactive checklist, or try-it preview.",
    )
    scannable_ok = inspector.heading_count >= 3 and (inspector.list_count >= 1 or inspector.has_nav_or_main)
    add(
        "clarity",
        "Scannable structure",
        scannable_ok,
        4,
        4,
        f"{inspector.heading_count} headings, {inspector.list_count} lists/tables" if scannable_ok else "Dense or unstructured markup",
        "Break content into clear sections with headings, bullets, and comparison tables.",
    )
    cta_ok = inspector.button_or_cta >= 1 or any(
        k in body_lower for k in ("get started", "try", "audit", "launch", "deploy", "contact", "book", "start")
    )
    add(
        "clarity",
        "Clear primary action (CTA)",
        cta_ok,
        4,
        4,
        "Primary call-to-action present" if cta_ok else "No obvious CTA detected",
        "Add one clear action button/link (e.g. Run Free Check, Get Audit, Try Demo).",
    )

    total_score = sum(c["points"] for c in checks)
    grade, status_label = grade_for(total_score)

    pillar_totals: dict[str, dict[str, int]] = {}
    for c in checks:
        p = c["pillar"]
        if p not in pillar_totals:
            pillar_totals[p] = {"score": 0, "max": 0}
        pillar_totals[p]["score"] += c["points"]
        pillar_totals[p]["max"] += c["max_points"]

    project_name = spec_json_obj.get("name") or inspector.title.split("|")[0].split("—")[0].strip() or base_url
    tagline = spec_json_obj.get("tagline") or inspector.meta_description or inspector.h1 or "Add a one-sentence value proposition."

    return {
        "dualspec": "0.1.0",
        "scanned_at": datetime.now(timezone.utc).isoformat(),
        "target": target,
        "base_url": base_url,
        "http_status": home_status,
        "project_name": project_name,
        "tagline": tagline,
        "score": total_score,
        "grade": grade,
        "status": status_label,
        "pillars": pillar_totals,
        "checks": checks,
        "top_fixes": [c for c in checks if not c["passed"]][:5],
    }


def build_markdown_audit(report: dict[str, Any]) -> str:
    lines = [
        f"# DualSpec Readiness Audit — {report['project_name']}",
        "",
        f"- **URL:** {report['base_url']}",
        f"- **DualSpec Score:** **{report['score']}/100 ({report['grade']} — {report['status']})**",
        f"- **Scanned:** {report['scanned_at']}",
        f"- **Standard:** DualSpec v{report['dualspec']}",
        "",
        "## Pillar Breakdown",
        "",
        "| Pillar | Score | Max |",
        "| :--- | :---: | :---: |",
    ]
    for p, vals in report["pillars"].items():
        lines.append(f"| {p.title()} | {vals['score']} | {vals['max']} |")

    lines.extend(["", "## Top Quick Wins", ""])
    if not report["top_fixes"]:
        lines.append("All checked DualSpec v0.1 signals passed!")
    else:
        for i, fix in enumerate(report["top_fixes"], 1):
            lines.append(f"{i}. **{fix['name']}** (`+{fix['max_points']} pts`) — {fix['fix']}")

    lines.extend([
        "",
        "## Full Checklist",
        "",
        "| Status | Pillar | Check | Points | Detail |",
        "| :---: | :--- | :--- | :---: | :--- |",
    ])
    for c in report["checks"]:
        mark = "PASS" if c["passed"] else "MISS"
        lines.append(f"| {mark} | {c['pillar'].title()} | {c['name']} | {c['points']}/{c['max_points']} | {c['note']} |")

    lines.extend([
        "",
        "---",
        "*Generated with DualSpec v0.1 (`scanner.py`). Replace static docs with one Living Spec + Agent Manifest.*",
    ])
    return "\n".join(lines) + "\n"


def build_starter_llms_txt(report: dict[str, Any]) -> str:
    return f"""# {report['project_name']}

> {report['tagline']}

## Core Links

- [Home]({report['base_url']}/): Primary human-readable page / Living Spec.
- [Machine Spec]({report['base_url']}/spec.json): Structured DualSpec v0.1 manifest.
- [Agent Card]({report['base_url']}/.well-known/agent.json): Capabilities and payment metadata.

## Agent Notes

- Verify pricing, endpoints, and trust links directly in `/spec.json`.
- Audit status: Starter file generated via DualSpec v0.1 scanner (current score: {report['score']}/100).
"""


def build_starter_spec_json(report: dict[str, Any]) -> dict[str, Any]:
    return {
        "dualspec": "0.1.0",
        "name": report["project_name"],
        "tagline": report["tagline"],
        "url": report["base_url"],
        "category": "web3 | ai-agent | saas",
        "human_view": f"{report['base_url']}/",
        "agent_index": f"{report['base_url']}/llms.txt",
        "endpoints": {
            "docs": f"{report['base_url']}/docs",
            "api": None,
            "openapi": None,
            "mcp": None,
        },
        "trust": {
            "source_repo": None,
            "license": None,
            "contact": None,
            "erc8004_registry": None,
        },
        "commerce": {
            "model": "TODO: free | freemium | fixed | pay-per-call",
            "currency": "USDC",
            "networks": ["base"],
            "x402_enabled": False,
            "pricing_summary": "TODO: add concise pricing or open-source statement.",
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="DualSpec v0.1 Readiness Scanner")
    parser.add_argument("url", nargs="?", help="Target URL (e.g. https://example.com)")
    parser.add_argument("--local", help="Scan a local project folder instead of fetching over HTTP")
    parser.add_argument("--out", help="Output directory for report.json, audit.md, badge, and starter manifests")
    args = parser.parse_args()

    if not args.url and not args.local:
        parser.error("Provide either a URL or --local <path>.")

    target = args.local if args.local else args.url
    report = run_audit(target, is_local=bool(args.local))

    print(f"\nDualSpec v{report['dualspec']} Audit — {report['project_name']}")
    print(f"Target : {report['base_url']}")
    print(f"Score  : {report['score']}/100  [{report['grade']}]  {report['status']}")
    print("-" * 56)
    for p, vals in report["pillars"].items():
        bar_len = 14
        filled = round((vals["score"] / vals["max"]) * bar_len) if vals["max"] else 0
        bar = "#" * filled + "-" * (bar_len - filled)
        print(f"  {p.title():12s} [{bar}] {vals['score']:2d}/{vals['max']:2d}")
    print("-" * 56)
    if report["top_fixes"]:
        print("Top quick wins:")
        for fix in report["top_fixes"]:
            print(f"  - {fix['name']} (+{fix['max_points']} pts): {fix['fix']}")
    else:
        print("All checked DualSpec v0.1 signals passed!")

    if args.out:
        out_dir = Path(args.out)
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        (out_dir / "audit.md").write_text(build_markdown_audit(report), encoding="utf-8")
        (out_dir / "llms.txt").write_text(build_starter_llms_txt(report), encoding="utf-8")
        (out_dir / "spec.json").write_text(json.dumps(build_starter_spec_json(report), indent=2), encoding="utf-8")
        (out_dir / "dualspec-badge.svg").write_text(
            render_svg_badge(report["score"], report["grade"]), encoding="utf-8"
        )
        print(f"\nSaved artifacts to: {out_dir.resolve()}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
