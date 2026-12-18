#!/usr/bin/env python3
"""REBIRTH page generator. Source of truth: tools/inventory.json. Run: python3 tools/build.py (from repo root).
Writes index.html, lab.html, null-society.html, connections.html, support.html. No network, no secrets."""
import json, html, os, re
from urllib.parse import urlparse
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
V = 'rb14'
inv = json.load(open(os.path.join(ROOT, 'tools', 'inventory.json')))
e = lambda s: html.escape(s or '', quote=True)

def head(title, desc, path, extra=''):
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<meta name="theme-color" content="#000000">
<meta name="color-scheme" content="dark">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:image" content="https://stsola.com/brand/og-card-rb14.jpg">
<meta property="og:image:secure_url" content="https://stsola.com/brand/og-card-rb14.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="St Sola in prism gradient lettering on a soft color-cloud background, with BUILDER. SAINT. CREATOR. below">
<meta property="og:url" content="https://stsola.com{path}">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(desc)}">
<meta name="twitter:image" content="https://stsola.com/brand/og-card-rb14.jpg">
<meta name="twitter:image:alt" content="St Sola in prism gradient lettering on a soft color-cloud background, with BUILDER. SAINT. CREATOR. below">
<link rel="icon" type="image/png" sizes="32x32" href="/brand/icon-32-v10.png">
<link rel="icon" type="image/png" sizes="192x192" href="/brand/icon-192-v10.png">
<link rel="apple-touch-icon" sizes="180x180" href="/brand/icon-180-v10.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="canonical" href="https://stsola.com{path}">
<link rel="stylesheet" href="/assets/rebirth.css?v={V}">
{extra}<script async src="https://www.googletagmanager.com/gtag/js?id=G-QTEKXNP9S3"></script>
<script src="/assets/gtag-init.js?v=r1033"></script>
</head>
'''

FOOT = '''<footer class="site-foot">
<p class="sig"><span class="sig-a">Powered by REANIV</span><span class="sig-b">Art awakened.</span></p>
<p class="motto">Loyalty over bullshit.</p>
<p class="foot-links"><a href="mailto:info@stsola.us">info@stsola.us</a><span aria-hidden="true">·</span><a href="/support">Support</a><span aria-hidden="true">·</span><a href="/services">Hire St Sola</a><span aria-hidden="true">·</span><a class="admin-link" href="/admin">Admin</a></p>
<p class="closing">A product of NULL SOCIETY.</p>
</footer>
'''
CANVAS = '<canvas id="rv-field" class="rv-field" aria-hidden="true"></canvas>\n'
def scripts(*names):
    return ''.join(f'<script src="/assets/{n}" defer></script>\n' for n in names)
CORE = f'reaniv-core/reaniv-core.js?v={V}'
SOUND = f'reaniv-core/reaniv-sound.js?v={V}'
SITE = f'rebirth.js?v={V}'
SITE = f'rebirth.js?v={V}'

FLAT = {'lab', 'null'}

def host(u):
    if not u: return ''
    if u.startswith('mailto:'): return u[7:].split('?')[0]
    if u.startswith('/'): return 'stsola.com' + u
    p = urlparse(u); h = p.netloc.replace('www.', '')
    path = p.path.rstrip('/')
    if h in ('x.com', 'twitter.com', 'instagram.com', 't.me', 'youtube.com', 'discord.gg', 'clawhub.ai'): return h + path
    return h

def mono(n):
    w = re.findall(r'[A-Za-z0-9Ø]+', n.replace('—', ' '))
    s = (w[0][0] + (w[1][0] if len(w) > 1 else (w[0][1] if len(w[0]) > 1 else ''))) if w else '•'
    return s.upper()

def item_html(it, kind):
    u = it.get('u'); name = it['n']; d = it.get('d', ''); ext = u and not u.startswith('/') and not u.startswith('mailto:')
    sub = it.get('h', '')
    role = it.get('role', '')
    meta = it.get('via') or host(u)
    attrs = f' href="{e(u)}"' + (' target="_blank" rel="noopener"' if ext else '')
    label = name + (f' {sub}' if sub else '') + (' (opens in a new tab)' if ext else '')
    if it.get('thumb'):
        lead = (f'<span class="it-thumb" aria-hidden="true"><span class="it-mono">{e(mono(name))}</span>'
                f'<img class="it-img" data-thumb="{e(it["thumb"])}" width="160" height="100" alt="" decoding="async" loading="lazy"></span>')
    else:
        lead = f'<span class="it-mono" aria-hidden="true">{e(mono(name))}</span>'
    inner = lead + f'<span class="it-body"><span class="it-n">{e(name)}</span>'
    if sub: inner += f'<span class="it-h">{e(sub)}</span>'
    if role: inner += f'<span class="it-role">{e(role)}</span>'
    if d: inner += f'<span class="it-d">{e(d)}</span>'
    if it.get('note'): inner += f'<span class="it-note">{e(it["note"])}</span>'
    inner += f'</span><span class="it-go"><span class="it-host">{e(meta)}</span><span class="it-arrow" aria-hidden="true">{"↗" if ext else "→"}</span></span>'
    more = ''
    if it.get('more'):
        more = f'<details class="it-more"><summary>What is it?</summary><p>{e(it["more"])}</p></details>'
    if not u:
        # hotfix 2026-12-16: guard empty meta; str.replace('', x) injects x between every character (garbled THE VOID card).
        return f'<li class="it it-off" data-rv-tile><div class="it-a">{(inner.replace(e(meta), "Coming soon") if e(meta) else inner)}</div></li>'
    return f'<li class="it" data-rv-tile><a class="it-a"{attrs} aria-label="{e(label)}">{inner}</a>{more}</li>'

def gate_page(key, slug, desc, atmos='graphite', top=''):
    g = inv[key]
    out = head(f'{g["title"].title() if key != "null" else "NULL SOCIETY"} — StSola', desc, '/' + slug)
    out += f'<body class="pg-gate pg-{slug}" data-gate="{slug}" data-atmosphere="{atmos}">\n<a class="skip" href="#main">Skip to content</a>\n' + CANVAS
    out += f'<header class="gate-top"><a class="back" href="/" data-rv-back aria-label="Back to the StSola home">← StSola</a><span class="crumb" aria-hidden="true">{g["num"]} / {e(g["title"])}</span></header>\n'
    out += f'<main id="main" class="gate-panel" data-rv-panel>\n{top}<h1 class="gate-title">{e(g["title"])}</h1>\n<p class="gate-lede">{e(g["lede"])}</p>\n'
    # ROOT 2026-12-16 10:31 ET: "Kill categories. Or simplify." THE LAB and NULL SOCIETY render as ONE flat gallery,
    # ordered by inventory "order" (importance). CONNECTIONS keeps its 3 simple groups (Socials, Community, Contact).
    if key in FLAT:
        items = [i for c in g['cats'] for i in c['items']]
        items.sort(key=lambda i: i.get('order', 999))
        out += f'<section class="cat gallery" aria-label="{e(g["title"])} projects"><ul class="items">' + ''.join(item_html(i, key) for i in items) + '</ul></section>\n'
    else:
        if len(g['cats']) > 1:
            out += '<nav class="cat-index" aria-label="Sections">' + ''.join(f'<a href="#{c["id"]}">{e(c["name"])}</a>' for c in g['cats']) + '</nav>\n'
        for c in g['cats']:
            out += f'<section class="cat" id="{c["id"]}" aria-labelledby="h-{c["id"]}"><h2 class="cat-t" id="h-{c["id"]}">{e(c["name"])}</h2><ul class="items">' + ''.join(item_html(i, key) for i in c['items']) + '</ul></section>\n'
    out += '</main>\n' + FOOT + scripts(CORE, SOUND, SITE) + '</body>\n</html>\n'
    open(os.path.join(ROOT, slug + '.html'), 'w').write(out)

# ---------- home ----------
home = head('StSola — Loyalty Over Bullshit', 'Builder. Saint. Creator. Security tools, degen plays, bots & more.', '/',
            '<link rel="prefetch" href="/lab"><link rel="prefetch" href="/null-society"><link rel="prefetch" href="/connections">\n')
home += '<body class="pg-home">\n<a class="skip" href="#gates">Skip to gateways</a>\n' + CANVAS
home += '''<main id="main">
<section class="hero" aria-labelledby="identity">
<h1 id="identity" class="identity" data-rv-text>St Sola</h1>
<p class="tagline">Builder. Saint. Creator.</p>
</section>
<nav id="gates" class="gates" aria-label="Gateways">
<a class="gate gate-lab" href="/lab" data-gate="lab" data-rv-gate><span class="gate-k">01</span><span class="gate-t">THE LAB</span><span class="gate-d">Every independent build</span><span class="gate-arrow" aria-hidden="true">→</span></a>
<a class="gate gate-null" href="/null-society" data-gate="null-society" data-rv-gate data-material="void"><span class="gate-k">02</span><span class="gate-t">NULL SOCIETY</span><span class="gate-d">Enter the NULL ecosystem</span><span class="gate-arrow" aria-hidden="true">→</span></a>
<a class="gate gate-conn" href="/connections" data-gate="connections" data-rv-gate><span class="gate-k">03</span><span class="gate-t">CONNECTIONS</span><span class="gate-d">Socials &amp; community</span><span class="gate-arrow" aria-hidden="true">→</span></a>
<div class="gates-sub">
<a class="gate gate-s" href="/support" data-gate="support" data-rv-gate><span class="gate-t">SUPPORT</span><span class="gate-d">Tip &amp; pay · SOL · ETH · Cash App · Card</span><span class="gate-arrow" aria-hidden="true">→</span></a>
<a class="gate gate-s" href="/services" data-gate="services" data-rv-gate><span class="gate-t">HIRE ST SOLA</span><span class="gate-d">Dev services · start a project</span><span class="gate-arrow" aria-hidden="true">→</span></a>
</div>
</nav>
</main>
'''
home += FOOT
home += '''<div id="admin-overlay" role="dialog" aria-modal="true" aria-labelledby="admin-h">
<div id="admin-login">
<div class="admin-login-box">
<h2 class="admin-login-title" id="admin-h">Admin access</h2>
<p class="admin-hint">Sign in with a one-time code emailed to the admin address.</p>
<button class="btn" type="button" data-act="adminEmailLogin">Email me a code →</button>
<button class="btn-ghost" type="button" data-act="adminClose">Cancel</button>
</div>
</div>
<div id="admin-dashboard">
<div class="admin-header">
<div class="admin-title">Admin panel</div>
<div class="admin-actions"><button class="btn-ghost" type="button" data-act="adminLogout">Log out</button><button class="btn-ghost" type="button" data-act="adminClose">Close ✕</button></div>
</div>
<div class="admin-body">
<section>
<h3 class="admin-section-title">Tip addresses</h3>
<label class="fld"><span>SOL address</span><input class="admin-input" id="admin-tip-sol" maxlength="100" placeholder="Solana wallet address" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off"></label>
<label class="fld"><span>ETH address</span><input class="admin-input" id="admin-tip-eth" maxlength="100" placeholder="Ethereum wallet address" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off"></label>
<div class="admin-row"><button class="btn" type="button" data-act="adminSaveTips">Save addresses →</button><span id="admin-tips-status" class="ok-note">saved ✓</span></div>
</section>
<p class="admin-hint">Signed in with Cloudflare Access. Log out ends the Access session.</p>
</div>
</div>
</div>
'''
home += scripts('legacy.js?v=' + V, 'bind.js?v=r1035', CORE, SOUND, SITE) + '</body>\n</html>\n'
open(os.path.join(ROOT, 'index.html'), 'w').write(home)

gate_page('lab', 'lab', 'THE LAB: every independent StSola build. Security tools, web3, creative tools, games, music and bots.')
NULL_TOP = '''<section class="null-signal" aria-label="NULL SOCIETY signal">
<div class="vid-frame" data-rv-video-frame>
<video id="null-video" src="/assets/null-society.mp4?v=r1031" poster="/assets/null-society-poster.jpg?v=r1031" muted playsinline loop preload="metadata" aria-label="NULL SOCIETY signal video"></video>
</div>
<div class="vid-ctl"><button class="btn-ghost" type="button" data-vid-play aria-pressed="false">Play</button><button class="btn-ghost" type="button" data-vid-sound aria-pressed="false">Sound on</button><span class="vid-sig" aria-hidden="true">SIGNAL: ONLINE // ACCESS: OPEN</span></div>
</section>
'''
gate_page('null', 'null-society', 'NULL SOCIETY: an underground Discord community for hackers, creators and tech heads, run by St Sola.', 'void', NULL_TOP)
gate_page('connections', 'connections', 'CONNECTIONS: every verified StSola social profile, community and contact.')

# ---------- support ----------
sup = head('Support — StSola', 'Show love. SOL, ETH, Cash App or card.', '/support')
sup += '<body class="pg-gate pg-support" data-gate="support" data-atmosphere="graphite">\n<a class="skip" href="#main">Skip to content</a>\n' + CANVAS
sup += '<header class="gate-top"><a class="back" href="/" data-rv-back aria-label="Back to the StSola home">← StSola</a><span class="crumb" aria-hidden="true">SUPPORT</span></header>\n'
sup += '''<main id="main" class="gate-panel" data-rv-panel>
<h1 class="gate-title">SUPPORT</h1>
<p class="gate-lede">Tip Jar. Show love. SOL, ETH, Cash App or card.</p>
<section class="cat" aria-labelledby="h-tip"><h2 class="cat-t" id="h-tip">Tip Jar</h2>
<ul class="items">
<li class="it it-pay" data-rv-tile><div class="it-a"><span class="it-thumb" aria-hidden="true"><img class="it-img" data-thumb="sol" width="224" height="224" alt="" decoding="async" loading="lazy"></span><span class="it-body"><span class="it-n">Tip SOL</span><span class="it-role">SOL address</span><code class="addr" id="addr-sol">3Cj7KhrmVg1tRBHyLhwGAW8Cr4xyosFzxPDhVDk98XVL</code></span><span class="it-go"><button class="btn" type="button" data-copy="addr-sol" aria-label="Copy SOL address">Copy</button></span></div></li>
<li class="it it-pay" data-rv-tile><div class="it-a"><span class="it-thumb" aria-hidden="true"><img class="it-img" data-thumb="eth" width="224" height="224" alt="" decoding="async" loading="lazy"></span><span class="it-body"><span class="it-n">Tip ETH</span><span class="it-role">ETH address</span><code class="addr" id="addr-eth">0x90677f29D8026E60E03A1597FE228F15fCc79D69</code></span><span class="it-go"><button class="btn" type="button" data-copy="addr-eth" aria-label="Copy ETH address">Copy</button></span></div></li>
<li class="it" data-rv-tile><a class="it-a" href="https://cash.app/$SaintSola" target="_blank" rel="noopener" aria-label="Cash App $SaintSola (opens in a new tab)"><span class="it-thumb" aria-hidden="true"><img class="it-img" data-thumb="cashapp" width="224" height="224" alt="" decoding="async" loading="lazy"></span><span class="it-body"><span class="it-n">Cash App</span><span class="it-h">$SaintSola</span></span><span class="it-go"><span class="it-host">cash.app/$SaintSola</span><span class="it-arrow" aria-hidden="true">↗</span></span></a></li>
<li class="it" data-rv-tile><a class="it-a" href="https://buy.stripe.com/9B628k85aaaBcQ725Y2cg03" target="_blank" rel="noopener" aria-label="Pay with card through Stripe (opens in a new tab)"><span class="it-thumb" aria-hidden="true"><img class="it-img" data-thumb="card" width="224" height="224" alt="" decoding="async" loading="lazy"></span><span class="it-body"><span class="it-n">Card</span><span class="it-h">Pay with card (Stripe)</span></span><span class="it-go"><span class="it-host">buy.stripe.com</span><span class="it-arrow" aria-hidden="true">↗</span></span></a></li>
</ul>
<p class="copy-status" id="copy-status" role="status" aria-live="polite"></p>
</section>
<section class="cat" aria-labelledby="h-proj"><h2 class="cat-t" id="h-proj">Paying for a project?</h2>
<ul class="items"><li class="it" data-rv-tile><a class="it-a" href="/services#svc-pay-title"><span class="it-thumb" aria-hidden="true"><img class="it-img" data-thumb="project-pay" width="224" height="224" alt="" decoding="async" loading="lazy"></span><span class="it-body"><span class="it-n">Project payments</span><span class="it-d">Only pay once we've agreed on scope and price. Card or crypto on the services page.</span></span><span class="it-go"><span class="it-host">stsola.com/services</span><span class="it-arrow" aria-hidden="true">→</span></span></a></li></ul>
</section>
</main>
'''
sup += FOOT + scripts(CORE, SOUND, SITE) + '</body>\n</html>\n'
open(os.path.join(ROOT, 'support.html'), 'w').write(sup)
print('built')
