/**
 * DualSpec v0.1 — Live x402 v2 Pay-Per-Scan API (Cloudflare Worker)
 *
 * Paid endpoint: GET /api/scan?url=https://example.com
 * Price:         $0.05 USDC (50000 atomic units) on Base mainnet (eip155:8453)
 * Recipient:     0x29CCa301Bf25F8e7640c326dB34BB32B2Ad49c0c
 * Facilitator:   https://x402.org/facilitator (verify + settle)
 *
 * Free endpoints:
 *   GET /
 *   GET /health
 *   GET /.well-known/x402
 *   GET /.well-known/agent.json
 *   GET /api/badge?score=90&grade=S&label=DualSpec
 *   GET /api/demo
 */

const PAY_TO = "0x29CCa301Bf25F8e7640c326dB34BB32B2Ad49c0c";
const BASE_NETWORK = "eip155:8453";
const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const SCAN_PRICE_ATOMIC = "50000"; // $0.05 USDC (6 decimals)
const FACILITATOR_URL = "https://x402.org/facilitator";
const USER_AGENT = "DualSpec-x402-Scanner/0.1 (+https://github.com/srider7733/dualspec)";
const MAX_FETCH_BYTES = 250_000;
const FETCH_TIMEOUT_MS = 8_000;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, PAYMENT-SIGNATURE, X-PAYMENT",
  "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE",
};

function logEvent(event, data = {}) {
  console.log(JSON.stringify({ service: "dualspec-x402", event, ts: new Date().toISOString(), ...data }));
}

function b64EncodeJson(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function b64DecodeJson(str) {
  const binary = atob(str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function paymentRequirementFor(payTo) {
  return {
    scheme: "exact",
    network: BASE_NETWORK,
    amount: SCAN_PRICE_ATOMIC,
    asset: BASE_USDC,
    payTo,
    maxTimeoutSeconds: 60,
    extra: {
      name: "USD Coin",
      version: "2",
    },
  };
}

function buildPaymentRequiredResponse(resourceUrl, payTo) {
  const requirement = paymentRequirementFor(payTo);
  const payload = {
    x402Version: 2,
    error: "Payment required: $0.05 USDC on Base mainnet (eip155:8453).",
    resource: {
      url: resourceUrl,
      description: "DualSpec v0.1 Agent-Readiness Audit (0-100 score, full checklist, starter llms.txt & spec.json, SVG badge).",
      mimeType: "application/json",
    },
    accepts: [requirement],
  };
  return jsonResponse(payload, 402, {
    "PAYMENT-REQUIRED": b64EncodeJson(payload),
  });
}

function isSafePublicUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.includes("[") ||
    !host.includes(".")
  ) {
    return null;
  }
  return parsed;
}

async function readTextBounded(response, maxBytes = MAX_FETCH_BYTES) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        const remaining = maxBytes - total;
        if (remaining <= 0) break;
        const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
        chunks.push(slice);
        total += slice.byteLength;
        if (total >= maxBytes) break;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

async function fetchSafe(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "*/*",
      },
    });
    const headers = {};
    for (const [k, v] of resp.headers.entries()) headers[k.toLowerCase()] = v;
    const text = await readTextBounded(resp, MAX_FETCH_BYTES);
    return { status: resp.status, headers, text };
  } catch {
    return { status: 0, headers: {}, text: "" };
  } finally {
    clearTimeout(timer);
  }
}

function isRealText(res) {
  if (res.status !== 200) return false;
  const s = res.text.trim();
  if (s.length < 20) return false;
  const low = s.slice(0, 40).toLowerCase();
  if (low.startsWith("<!doctype html") || low.startsWith("<html")) return false;
  return true;
}

function looksLikeJsonObj(text) {
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function gradeFor(score) {
  if (score >= 90) return { grade: "S", status: "DualSpec Native", color: "#10b981" };
  if (score >= 80) return { grade: "A", status: "Agent-Ready", color: "#22c55e" };
  if (score >= 65) return { grade: "B", status: "Mostly Ready", color: "#3b82f6" };
  if (score >= 50) return { grade: "C", status: "Partial — Easy Wins Missing", color: "#f59e0b" };
  if (score >= 30) return { grade: "D", status: "Weak Agent Visibility", color: "#f97316" };
  return { grade: "F", status: "Invisible to Agents", color: "#ef4444" };
}

function escapeXml(str) {
  return String(str).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));
}

function renderSvgBadge(score, grade, label = "DualSpec") {
  const safeLabel = escapeXml(label.slice(0, 24));
  const value = `${score}/100 (${escapeXml(grade)})`;
  const { color } = gradeFor(score);
  const lw = Math.max(72, safeLabel.length * 7 + 20);
  const rw = Math.max(92, value.length * 7 + 20);
  const tw = lw + rw;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="24" role="img" aria-label="${safeLabel}: ${value}"><linearGradient id="ds" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-opacity=".12"/></linearGradient><clipPath id="r"><rect width="${tw}" height="24" rx="5" fill="#fff"/></clipPath><g clip-path="url(#r)"><rect width="${lw}" height="24" fill="#111827"/><rect x="${lw}" width="${rw}" height="24" fill="${color}"/><rect width="${tw}" height="24" fill="url(#ds)"/></g><g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11" font-weight="700"><text x="${lw / 2}" y="16">${safeLabel}</text><text x="${lw + rw / 2}" y="16">${value}</text></g></svg>`;
}

function stripTags(html) {
  return html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

async function runScan(targetUrl) {
  const parsed = isSafePublicUrl(targetUrl);
  if (!parsed) throw new Error("Invalid or disallowed URL. Provide a public http(s) URL.");
  const cleanPath = parsed.pathname.replace(/\/index\.html?$/i, "").replace(/\/+$/, "");
  const baseUrl = `${parsed.protocol}//${parsed.host}${cleanPath}`;
  const isHttps = parsed.protocol === "https:";

  const paths = [
    "/llms.txt",
    "/llms-full.txt",
    "/SPEC.md",
    "/spec.md",
    "/robots.txt",
    "/sitemap.xml",
    "/spec.json",
    "/.well-known/agent.json",
    "/.well-known/ai-plugin.json",
    "/openapi.json",
    "/.well-known/x402",
  ];

  const [home, ...rest] = await Promise.all([
    fetchSafe(parsed.toString()),
    ...paths.map((p) => fetchSafe(`${baseUrl}${p}`)),
  ]);

  const byPath = {};
  paths.forEach((p, i) => {
    byPath[p] = rest[i];
  });

  const html = home.text || "";
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";
  const metaDescMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
  const metaDesc = metaDescMatch ? metaDescMatch[1].trim() : "";
  const hasLang = /<html[^>]+lang=["'][^"']+["']/i.test(html);
  const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
  const hasOg = /property=["']og:|name=["']twitter:/i.test(html);
  const hasCanonical = /rel=["']canonical["']/i.test(html);
  const hasJsonLd = /type=["']application\/ld\+json["']/i.test(html);
  const headingCount = (html.match(/<h[1-4][\s>]/gi) || []).length;
  const listCount = (html.match(/<(ul|ol|table)[\s>]/gi) || []).length;
  const interactiveCount = (html.match(/<(button|input|select|details|dialog)[\s>]/gi) || []).length;
  const bodyLower = stripTags(html).toLowerCase();
  const combined = [
    byPath["/llms.txt"].text,
    byPath["/spec.json"].text,
    byPath["/.well-known/agent.json"].text,
    byPath["/SPEC.md"].text,
    byPath["/spec.md"].text,
    html,
  ].join("\n").toLowerCase();

  const checks = [];
  const add = (pillar, name, passed, pts, note, fix) => {
    checks.push({ pillar, name, passed, points: passed ? pts : 0, max_points: pts, note, fix });
  };

  // Pillar 1: Discovery (20)
  const llmsOk = isRealText(byPath["/llms.txt"]);
  add("discovery", "llms.txt index", llmsOk, 8, llmsOk ? `Found (${byPath["/llms.txt"].text.length} chars)` : "Missing or HTML fallback", "Publish a concise Markdown /llms.txt.");
  const fullOk = isRealText(byPath["/llms-full.txt"]) || isRealText(byPath["/SPEC.md"]) || isRealText(byPath["/spec.md"]);
  add("discovery", "llms-full.txt or SPEC.md", fullOk, 4, fullOk ? "Canonical spec or full index found" : "Not found", "Publish /SPEC.md or /llms-full.txt.");
  const robotsOk = isRealText(byPath["/robots.txt"]) && !/user-agent:\s*\*[\s\S]{0,60}disallow:\s*\/\s*$/im.test(byPath["/robots.txt"].text);
  add("discovery", "robots.txt crawlable", robotsOk, 4, robotsOk ? "Reachable and crawlable" : "Missing or blocking root", "Add /robots.txt allowing docs & manifests.");
  const sitemapOk = byPath["/sitemap.xml"].status === 200 && /<(urlset|sitemapindex)/i.test(byPath["/sitemap.xml"].text);
  add("discovery", "sitemap.xml present", sitemapOk, 4, sitemapOk ? "Valid XML sitemap found" : "Not detected", "Publish /sitemap.xml.");

  // Pillar 2: Structure (25)
  const specObj = byPath["/spec.json"].status === 200 ? looksLikeJsonObj(byPath["/spec.json"].text) : null;
  const specOk = Boolean(specObj && specObj.name && (specObj.tagline || specObj.description));
  add("structure", "Valid /spec.json manifest", specOk, 10, specOk ? "Valid DualSpec JSON" : "Missing or incomplete /spec.json", "Serve /spec.json following DualSpec v0.1 schema.");
  const agentCardOk = (byPath["/.well-known/agent.json"].status === 200 && Boolean(looksLikeJsonObj(byPath["/.well-known/agent.json"].text)))
    || (byPath["/.well-known/ai-plugin.json"].status === 200 && Boolean(looksLikeJsonObj(byPath["/.well-known/ai-plugin.json"].text)));
  add("structure", "Agent card (/.well-known/agent.json)", agentCardOk, 7, agentCardOk ? "Agent discovery card found" : "Missing", "Add /.well-known/agent.json.");
  const schemaOk = (byPath["/openapi.json"].status === 200 && Boolean(looksLikeJsonObj(byPath["/openapi.json"].text))) || hasJsonLd;
  add("structure", "OpenAPI or JSON-LD schema", schemaOk, 4, schemaOk ? "Structured schema detected" : "Not detected", "Add JSON-LD or /openapi.json.");
  const semanticOk = Boolean(title) && Boolean(metaDesc) && h1Count === 1 && hasLang;
  add("structure", "Clean semantic HTML", semanticOk, 4, semanticOk ? "Title, description, lang, single H1 present" : "Missing semantic tag(s)", "Ensure lang, title, meta description, and single H1.");

  // Pillar 3: Trust (20)
  add("trust", "HTTPS transport", isHttps, 5, isHttps ? "HTTPS active" : "Plain HTTP", "Serve over HTTPS.");
  add("trust", "Canonical / OpenGraph meta", hasCanonical || hasOg, 4, hasCanonical || hasOg ? "Meta present" : "Missing", "Add canonical and og:* tags.");
  const proofOk = /(github\.com|gitlab\.com|license|mit|cc0|audit|benchmark|docs|spec\.md)/.test(combined);
  add("trust", "Source, docs, or proof links", proofOk, 4, proofOk ? "Proof/docs links found" : "None detected", "Link repo, docs, license, or benchmarks.");
  const contactOk = /(mailto:|contact|x\.com\/|twitter\.com\/|t\.me\/|discord|telegram)/.test(combined);
  add("trust", "Ownership & contact signals", contactOk, 4, contactOk ? "Contact channel found" : "None detected", "Add contact/social link.");
  const idOk = /(erc-8004|erc8004|did:|\.eth|registry|on-chain)/.test(combined);
  add("trust", "Verifiable / on-chain identity hint", idOk, 3, idOk ? "Identity hint found" : "None detected", "Reference ENS, DID, or ERC-8004 when live.");

  // Pillar 4: Commerce (15)
  const priceOk = /(pricing|price|free|open-source|open source|usdc|\$|plan|tier)/.test(combined);
  add("commerce", "Explicit pricing or free model", priceOk, 5, priceOk ? "Model stated" : "Unclear", "State pricing or free/open model explicitly.");
  const x402Ok = home.status === 402
    || byPath["/.well-known/x402"].status === 200
    || byPath["/.well-known/x402"].status === 402
    || combined.includes("x402")
    || "x-payment" in home.headers
    || "payment-required" in home.headers
    || (combined.includes("usdc") && /(base|arbitrum|optimism|ethereum)/.test(combined));
  add("commerce", "Payment rail / x402 declaration", x402Ok, 6, x402Ok ? "x402 or L2 USDC rail detected" : "None detected", "Declare x402 or Base USDC details in /spec.json.");
  const slaOk = /(turnaround|hours|sla|rate limit|rate-limit|latency|24h|48h|72h|instant)/.test(combined);
  add("commerce", "Turnaround / SLA / limit clarity", slaOk, 4, slaOk ? "Terms stated" : "Not stated", "State SLA, delivery time, or rate limits.");

  // Pillar 5: Clarity (20)
  const propOk = title.length >= 6 && (h1Count >= 1 || metaDesc.length >= 25);
  add("clarity", "Clear <30s value proposition", propOk, 6, propOk ? "Value prop present" : "Weak", "Lead with one clear sentence.");
  const interOk = interactiveCount >= 2;
  add("clarity", "Interactive Living Spec cues", interOk, 6, interOk ? `${interactiveCount} interactive elements` : "Minimal interactivity", "Add a live demo, toggle, or simulator.");
  const scanOk = headingCount >= 3 && listCount >= 1;
  add("clarity", "Scannable structure", scanOk, 4, scanOk ? `${headingCount} headings, ${listCount} lists/tables` : "Dense markup", "Use clear headings, lists, and tables.");
  const ctaOk = /(get started|try|audit|launch|deploy|contact|book|start)/.test(bodyLower);
  add("clarity", "Clear primary action (CTA)", ctaOk, 4, ctaOk ? "CTA detected" : "Missing CTA", "Add one clear primary action button.");

  const score = checks.reduce((s, c) => s + c.points, 0);
  const { grade, status } = gradeFor(score);
  const pillars = {};
  for (const c of checks) {
    if (!pillars[c.pillar]) pillars[c.pillar] = { score: 0, max: 0 };
    pillars[c.pillar].score += c.points;
    pillars[c.pillar].max += c.max_points;
  }

  const projectName = (specObj && specObj.name) || (title ? title.split("|")[0].split("—")[0].trim() : baseUrl);
  const tagline = (specObj && specObj.tagline) || metaDesc || "Add a one-sentence value proposition.";

  return {
    dualspec: "0.1.0",
    scanned_at: new Date().toISOString(),
    base_url: baseUrl,
    http_status: home.status,
    project_name: projectName,
    tagline,
    score,
    grade,
    status,
    pillars,
    checks,
    top_fixes: checks.filter((c) => !c.passed).slice(0, 5),
    starter_llms_txt: `# ${projectName}\n\n> ${tagline}\n\n- [Home](${baseUrl}/)\n- [Spec](${baseUrl}/spec.json)\n- [Agent Card](${baseUrl}/.well-known/agent.json)\n`,
    starter_spec_json: {
      dualspec: "0.1.0",
      name: projectName,
      tagline,
      url: baseUrl,
      agent_index: `${baseUrl}/llms.txt`,
      commerce: { currency: "USDC", networks: ["base"], x402_enabled: false },
    },
    badge_svg: renderSvgBadge(score, grade),
  };
}

async function callFacilitator(endpoint, body, facilitatorUrl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const resp = await fetch(`${facilitatorUrl.replace(/\/$/, "")}/${endpoint}`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await readTextBounded(resp, 32_000);
    let data = {};
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
    return { ok: resp.ok, status: resp.status, data };
  } catch (err) {
    return { ok: false, status: 502, data: { error: String(err) } };
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== "GET") {
      return jsonResponse({ error: "Method not allowed. Use GET." }, 405);
    }

    const reqUrl = new URL(request.url);
    const payTo = env.PAY_TO || PAY_TO;
    const facilitatorUrl = env.FACILITATOR_URL || FACILITATOR_URL;

    if (reqUrl.pathname === "/health") {
      return jsonResponse({
        status: "ok",
        service: "dualspec-x402",
        x402Version: 2,
        network: BASE_NETWORK,
        price_usdc: "0.05",
      });
    }

    if (reqUrl.pathname === "/" || reqUrl.pathname === "/.well-known/x402") {
      return jsonResponse({
        name: "DualSpec v0.1 x402 API",
        tagline: "Pay-per-scan Agent-Readiness Auditor on Base mainnet (USDC via x402 v2).",
        x402Version: 2,
        network: BASE_NETWORK,
        asset: BASE_USDC,
        payTo,
        facilitator: facilitatorUrl,
        endpoints: {
          scan_paid: {
            method: "GET",
            path: "/api/scan?url=https://example.com",
            price_usdc: "0.05",
            amount_atomic: SCAN_PRICE_ATOMIC,
            description: "Live 0-100 DualSpec audit + starter llms.txt + spec.json + SVG badge.",
          },
          demo_free: { method: "GET", path: "/api/demo" },
          badge_free: { method: "GET", path: "/api/badge?score=90&grade=S&label=DualSpec" },
          health: { method: "GET", path: "/health" },
        },
        docs: "https://srider7733.github.io/dualspec/",
        github: "https://github.com/srider7733/dualspec",
        contact: "https://x.com/Ca_Sp_Er_",
      });
    }

    if (reqUrl.pathname === "/.well-known/agent.json") {
      return jsonResponse({
        name: "DualSpec x402 Scanner API",
        version: "0.1.0",
        url: reqUrl.origin,
        x402: true,
        payments: {
          protocol: "x402",
          x402Version: 2,
          network: BASE_NETWORK,
          asset: BASE_USDC,
          payTo,
          price_usdc: "0.05",
        },
        capabilities: {
          agent_readiness_audit: true,
          starter_manifests: true,
          svg_badge_generation: true,
        },
        endpoints: {
          scan: `${reqUrl.origin}/api/scan?url={target_url}`,
          demo: `${reqUrl.origin}/api/demo`,
          badge: `${reqUrl.origin}/api/badge?score={0-100}&grade={S-F}`,
        },
      });
    }

    if (reqUrl.pathname === "/api/badge") {
      const rawScore = Number.parseInt(reqUrl.searchParams.get("score") || "90", 10);
      const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, rawScore)) : 90;
      const grade = (reqUrl.searchParams.get("grade") || gradeFor(score).grade).slice(0, 2).toUpperCase();
      const label = (reqUrl.searchParams.get("label") || "DualSpec").slice(0, 24);
      return new Response(renderSvgBadge(score, grade, label), {
        status: 200,
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
          ...CORS_HEADERS,
        },
      });
    }

    if (reqUrl.pathname === "/api/demo") {
      try {
        const report = await runScan("https://srider7733.github.io/dualspec/");
        return jsonResponse({ demo: true, note: "Free self-scan sample. Use /api/scan?url=... ($0.05 USDC on Base via x402 v2) for any site.", report });
      } catch (err) {
        logEvent("demo_error", { error: String(err) });
        return jsonResponse({ error: "Demo scan failed", detail: String(err) }, 502);
      }
    }

    if (reqUrl.pathname === "/api/scan") {
      const target = reqUrl.searchParams.get("url");
      if (!target || !isSafePublicUrl(target)) {
        return jsonResponse(
          { error: "Missing or invalid ?url= parameter. Provide a public http(s) URL, e.g. /api/scan?url=https://example.com" },
          400
        );
      }

      const paymentHeader = request.headers.get("PAYMENT-SIGNATURE") || request.headers.get("X-PAYMENT");
      if (!paymentHeader) {
        logEvent("challenge_402", { target_host: new URL(target).host });
        return buildPaymentRequiredResponse(request.url, payTo);
      }

      let paymentPayload;
      try {
        paymentPayload = b64DecodeJson(paymentHeader);
      } catch {
        return jsonResponse({ error: "Invalid base64 JSON in PAYMENT-SIGNATURE header." }, 400);
      }

      const requirement = paymentRequirementFor(payTo);
      const facilitatorBody = {
        x402Version: paymentPayload.x402Version || 2,
        paymentPayload,
        paymentRequirements: requirement,
      };

      const verifyRes = await callFacilitator("verify", facilitatorBody, facilitatorUrl);
      if (!verifyRes.ok || !verifyRes.data?.isValid) {
        logEvent("verify_failed", { status: verifyRes.status, reason: verifyRes.data?.invalidReason || verifyRes.data?.error });
        const errPayload = {
          error: "Payment verification failed",
          invalidReason: verifyRes.data?.invalidReason || verifyRes.data?.error || "invalid_payment",
          accepts: [requirement],
        };
        return jsonResponse(errPayload, 402, {
          "PAYMENT-REQUIRED": b64EncodeJson({ x402Version: 2, accepts: [requirement] }),
        });
      }

      let report;
      try {
        report = await runScan(target);
      } catch (err) {
        logEvent("scan_error", { error: String(err) });
        return jsonResponse({ error: "Target scan failed before settlement; payment was not settled.", detail: String(err) }, 502);
      }

      const settleRes = await callFacilitator("settle", facilitatorBody, facilitatorUrl);
      const settlementHeader = b64EncodeJson(settleRes.data);
      if (!settleRes.ok || !settleRes.data?.success) {
        logEvent("settle_failed", { status: settleRes.status, data: settleRes.data });
        return jsonResponse(
          { error: "Payment settlement failed", detail: settleRes.data },
          402,
          { "PAYMENT-RESPONSE": settlementHeader }
        );
      }

      logEvent("scan_paid", {
        target_host: new URL(target).host,
        score: report.score,
        tx: settleRes.data?.transaction || null,
      });

      return jsonResponse(
        { paid: true, payment: settleRes.data, report },
        200,
        { "PAYMENT-RESPONSE": settlementHeader }
      );
    }

    return jsonResponse({ error: "Not found", endpoints: ["/", "/health", "/api/demo", "/api/badge", "/api/scan?url=...", "/.well-known/x402", "/.well-known/agent.json"] }, 404);
  },
};
