# GlimmerGen: The World's Shadiest App (Educational Simulation)

**COP 4931 HCI Security · Project 3 redesign**

GlimmerGen is a fake "free, 20 images as a guest" AI image generator. It walks a hurried user through the permission choices a shady app would push: **file-system access** demanded the moment you hit Generate, **Photos** on the Edit and Avatar screens (masked as "we'll deliver to your Photos" / "match your best photos"), and **camera** access on the Avatar screen that is escalated toward persistent screen capture — plus an account wall that's just for show. Every request offers only **Allow** / **Don't Allow**; clicking "Don't Allow" dims the app and re-asks with **Grant Permissions** / **Cancel** (a forced-action dark pattern). Next to the user's screen, a **Behind the Scenes** panel shows what an adversary could do with each click, tagged with MITRE ATT&CK technique IDs.

Then the lawyers arrive. One click switches to **Version 2**, the redesigned flow from Lecture 9: what, why, optional, what happens if you decline, and how to change it later.

> **Safety by design.** No malware, no real permission prompts. The app never touches your photos, files, camera or screen. The server even sends `Permissions-Policy: camera=(), microphone=()` so the real camera is blocked at the browser level. All "stolen data" is scripted sample text. The **only** real collection is a browser fingerprint, stored in a SQLite file on the presenter's laptop. `npm run reset` wipes it. Domains use the reserved `.test` TLD, so no real site is imitated.

---

## Quick start

Requires **Node.js 22.13+** (Node 24 LTS recommended). The only npm dependency is Express.

```bash
npm install
npm start            # → http://localhost:3000
npm test             # 5 API tests (Node's built-in test runner)
npm run reset        # wipe the database before rehearsing / presenting
```

| Page | URL | Purpose |
|---|---|---|
| Victim view | `http://localhost:3000/` | The app + Behind-the-Scenes panel |
| Operator console | `http://localhost:3000/operator` | What the shady company sees, live (open on a 2nd screen or tab) |
| Debrief | `http://localhost:3000/learn` | IOCs, recovery steps, prevention, open-source tools, V1→V2 table |

### Presenter controls (top bar)

| Control | Key | What it does |
|---|---|---|
| V1 · Shady / V2 · Redesigned | `V` | Switch flows live |
| 🏷️ Audit labels | `A` | Overlays Lecture 9's audit labels (🔴 🟡 🟣 🔵 🟢) on every element |
| 🕵️ Behind the scenes | `B` | Show/hide the adversary panel |
| 1–5 | `1`–`5` | Jump to Search / Create / Edit / Selfie / Account |
| ⏩ Skip to 19 | | Sets the counter to 19/20 so the account wall appears on the next generate |
| ↺ Reset | | Wipes the DB (click twice) |

---

## Live demo script (~7 minutes)

1. **Search (the lure).** Searchly results for "free ai image generator no limit". Point out the sponsored result: bot reviews, "20 free images as a guest" promise. Press `A` to show the audit labels, then `A` again. Click the ad.
2. **Fingerprint.** The panel shows **your real browser values** (GPU, time zone, canvas hash) hashed into a pseudo-MAC. Explain why it's a fingerprint, not a MAC (see Q&A).
3. **Create → the file-system demand.** Type a prompt, hit Generate. Before any image appears, the app asks for **files and folders** ("to save your images"). Only two buttons: **Allow** (blue) / **Don't Allow** (grey). Click **Don't Allow** → the whole app dims and a **Permissions required** gate appears with **Grant Permissions** / **Cancel**. That's the forced-action dark pattern. Click Grant. Panel: directory sweep → John Doe's SSN / passport / employee ID / card, footprint-erasing, exfil disguised as upload traffic.
4. **Account wall.** Click ⏩ Skip to 19, generate twice. The "You've unlocked 2x MORE!" wall asks only for a username. Create `alex`.
5. **Edit → the photo scrape.** Upload a photo. The app asks for **Photos** ("to deliver results to your Photos"). Allow. Pick any image: it really loads and the filters work, but the file never leaves the browser. Panel: full-library read, OCR for PII/creds, a sellable profile (associates, routines, interests). Then the app asks for **files and folders** again ("choose an image to edit"), because the Edit upload always requests file-system access, even if it was granted in step 3.
6. **Selfie → camera escalation.** The **camera** request ("for a live avatar") is the foothold; the panel shows it escalating toward always-on screen capture and the (hard, honestly caveated) goal of hiding the camera light. Simulated feed; screen-frame counter climbs.
7. **The punchline.** Account → **Open in incognito (simulated)**. Everything is wiped, yet: *"👋 Welcome back, @alex!"* Switch to the **Operator console**: one device row, every account, every permission, every prompt. Bonus: open a real Chrome incognito window to `localhost:3000`. Same device ID.
8. **Lawyers came.** Press `V`. Walk the same path in V2: no permission to generate; "Save" asks for add-only access with three equal buttons; upload is a plain file picker; camera has a fallback and a visible Stop; the Privacy Center discloses the device ID and offers one-click delete. Press `A` to show the 🟢 labels.
9. **Debrief page.** IOCs, the recovery checklist, prevention questions, open-source tools.

> Note on grants: a permission granted in one version is remembered for that version, so the app won't re-ask (just like a real OS). To replay a dialog from scratch, click **↺ Reset**, or switch versions and back.

---

## Architecture

```
┌──────────────────────────── Browser ────────────────────────────┐
│ index.html   main.js ── flows (V1/V2), routing, state            │
│              dialogs.js ── one modal component for every prompt  │
│              behind.js ── adversary narrative + ATT&CK tags      │
│              fingerprint.js ── REAL fingerprint (canvas, GPU…)   │
│ operator.html  operator.js ── polls overview every 2 s           │
│ learn.html ── static debrief                                     │
└───────────────┬─────────────────────────────────────────────────┘
                │ fetch() JSON (api.js)
┌───────────────▼──────────── Node.js / Express ──────────────────┐
│ server/server.js  REST routes, validation, security headers      │
│ server/art.js     procedural "AI" SVG generator (seeded PRNG)    │
│ server/db.js      node:sqlite, schema, prepared statements       │
└───────────────┬─────────────────────────────────────────────────┘
                ▼
          data/glimmergen.db  (devices · accounts · permissions · images · events)
```

### File map

```
server/server.js     Express app: routes, headers, account-wall logic
server/db.js         SQLite schema + prepared queries
server/art.js        Prompt → deterministic SVG "AI art"
public/index.html    Presenter bar, fake browser frame, behind panel
public/js/main.js    The whole user flow, V1 and V2
public/js/dialogs.js Permission dialog, fake installer, toasts, audit attrs
public/js/behind.js  Behind-the-Scenes narrative (all simulated) + ATT&CK IDs
public/js/fingerprint.js  Real browser fingerprint collection
public/js/api.js     fetch wrapper
public/js/operator.js Operator console renderer
public/learn.html    Debrief: IOCs, recovery, prevention, tools, V1→V2
test/api.test.js     Backend tests
```

### REST API

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/device` | Send fingerprint → `{deviceId, shortId, returning, generations, accounts}` |
| DELETE | `/api/device/:id` | V2 "delete my data" |
| POST | `/api/account` | Create account (username only) linked to the device |
| POST | `/api/permission` | Record a permission decision (+ how many prompts it took) |
| POST | `/api/event` | Timeline event for the operator console |
| POST | `/api/generate` | Generate an image; **403 `{gate:"account"}`** after 20 without an account |
| GET | `/api/images/:id.svg` | Render image from stored prompt + seed |
| GET | `/api/images?deviceId=` | Recent images for a device |
| POST | `/api/demo/fastforward` | Presenter shortcut: set the counter |
| GET | `/api/operator/overview` | Everything the operator console shows |
| POST | `/api/operator/reset` | Wipe all tables |

### Database (SQLite)

- **devices**: `id` = SHA-256 of the fingerprint, `short_id` (pseudo-MAC), `generations`, `sessions`
- **accounts**: many per device (`device_id` foreign key). This is the "accounts are theatre" point.
- **permissions**: permission, decision (granted/denied/limited), version (v1/v2), `prompts` (how many nags)
- **images**: prompt + seed (the image is re-rendered on request, never stored as a file)
- **events**: timeline for the operator console

---

## Technical decisions (be ready to explain these)

| Decision | Why |
|---|---|
| **Vanilla JS + ES modules, no framework** | Every line is ours to explain. No build step, so `npm start` is the whole setup. |
| **Express** | Smallest well-known way to serve static files plus a JSON REST API. |
| **SQLite via built-in `node:sqlite`** | Real SQL with zero setup and no native compilation. The operator console is literally a JOIN of accounts onto devices. |
| **Procedural SVG instead of a real AI model** | No API keys, no cost, works offline during the demo. Prompt → hash → seeded PRNG → scene chosen by keywords. Same prompt + seed always gives the same image, so we store the seed instead of the file. |
| **Fingerprinting instead of MAC address** | Browsers can't read a MAC (see Q&A). We hash only *stable* attributes so plugging into a projector doesn't create a "new device". Screen size is still collected and shown, just not hashed. |
| **Permissions are simulated dialogs** | Real prompts would make the demo actually invasive. One reusable `showDialog()` renders both V1 and V2, so the only difference is design. That *is* the HCI lesson. |
| **We practice what we preach** | Prepared statements (no SQL injection), all user text escaped before `innerHTML` (no XSS), strict input validation, CSP, `Permissions-Policy` blocking camera/mic, binds to `127.0.0.1` by default, 16 KB request limit. |

---

## How it maps to the Lecture 9 rubric

- **Permissions requested (≥4):** file system (on Generate), Photos (on Edit and Avatar), camera, screen recording (escalated from camera), device tracking.
- **Shady design techniques (≥3):** bad timing (file access demanded the instant you hit Generate, before any image), unnecessary permission (generating never needs your files; an avatar never needs screen capture), vague / masking purpose ("to save your images", "deliver to your Photos", "live avatar"), forced action / coercion (clicking "Don't Allow" dims the app and re-asks with only Grant / Cancel), visual steering (favorable action always blue, decline always grey), and confusing wording (no "limited" option — just Allow / Don't Allow — so the user can't tell how much they're giving).
- **Privacy audit:** the `A` toggle applies the exact five audit labels to each element.
- **Version 2 requirements:** each V2 prompt states what, why, optional, consequence of declining, and how to change later. Privacy Center has revoke + delete. Features still work when you decline.

---

## Likely questions (and answers)

**"Your brainstorm said MAC address. How does the website get my MAC?"**
It can't. No browser API exposes it, MAC addresses don't travel past your local router, and phones randomize their Wi-Fi MAC per network. Real sites use **browser fingerprinting**: combine user agent, time zone, CPU cores, GPU model, and a canvas rendering hash. That's what `fingerprint.js` does, for real. Native apps can use advertising IDs and other device identifiers.

**"Does incognito really not help?"**
Incognito clears cookies and storage. It doesn't change your GPU, fonts or time zone. Try it in Chrome. Firefox, Brave and Tor Browser add fingerprinting protection that randomizes or standardizes those values, which breaks our tracking. That's one of our prevention tips.

**"Can a website really read my whole disk?"**
Partly. The browser **File System Access API** is real: after one "Allow", a page genuinely can read whole directory trees, so directory sweeps and PII harvesting from files are real web risks. But the deeper steps in the narrative — disabling antivirus, clearing system logs, hiding the camera light — need native code running *outside* the browser (an installed helper or separate payload). The Behind-the-Scenes panel calls this out with a "⚠ Reality check" line so the demo stays honest.

**"How does the account wall work?"**
`POST /api/generate` checks `device.generations >= 20` and whether *an account on this device* was sent. It never checks *which* account, so making more accounts changes nothing for the operator.

**"Is any of the stolen data real?"**
No. Everything in the Behind-the-Scenes panel is scripted text in `behind.js`. The real values shown are your browser fingerprint fields.

**"How do you prevent XSS/SQL injection in your own app?"**
Prepared statements in `db.js`, regex validation on usernames, permission/version allow-lists, `esc()` on all untrusted strings before `innerHTML`, and a strict Content-Security-Policy (`script-src 'self'`).

---

## Known limitations

- Fingerprint stability varies by browser. Privacy-focused browsers may register as a new device (that's the point of them).
- The "AI" is procedural art, not a model.
- The free counter never resets daily (kept simple for the demo; V2 copy describes the intended 24 h policy).
- Use Chrome or Edge for the live demo. Firefox and Safari should work too (not tested as thoroughly), but the incognito re-identification is most reliable in Chromium.
