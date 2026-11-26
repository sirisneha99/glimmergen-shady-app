# Deck content: Project #3, The World's Shadiest App

Paste into your 12-slide template, slide by slide. Speaker notes are what to *say*; don't read the slide text aloud.

**Demo tip:** each pathway slide pairs with a live step in the app. Run `npm start`, then show the slide, switch to `localhost:3000`, and do that step. Slide images are in `attack-chain-*.png`, or open `localhost:3000/chains`.

---

### 1. Title
**Project #3: The World's Shadiest App**
How design choices influence what users agree to and what they share.
*Notes:* GlimmerGen is a fake "free AI image generator." It is a simulation: nothing real is accessed.

### 2. Agenda
Overview · Demo · Attack chain · IOCs and containment · Mitigation and prevention · Technical discussion · Q&A

### 3. Overview (replace the "Malware Threats" placeholder)
- **Premise:** a "free, no sign-up" AI image app that turns permission prompts into data collection.
- **Three pathways:** Image Generation, Image Editing, Avatar Generation.
- **Design tricks used:** bad timing, unnecessary permissions, masked purpose, forced action (decline dims the app and re-asks), only Allow / Don't Allow.
- **Tracking without login:** a browser fingerprint identifies the device, so new accounts and incognito change nothing.
- *Notes:* tie to Lecture 8: "If a user clicks Allow, did they give meaningful consent?"

### 4. Demo
Live walk-through, about 6 minutes:
1. Search result (the lure) → click it
2. Type a prompt → file access request → Don't Allow → forced re-ask → Allow
3. Edit Images → Photos request
4. Generate Avatars → camera request
5. Account → incognito → "Welcome back"
6. Operator console: what the company sees
7. Press `V`: Version 2, the redesign
Keyboard: `V` version · `A` audit labels · `B` behind-the-scenes panel

### 5. Attack chain: Image Generation
Use `attack-chain-1_image_generation.png`.
Lure → Hook → **File/folder ask on Generate** → Exposure → Impact.
*Notes:* generating an image needs no file access. The ask comes the moment the user is most eager.

> **Real-world anchor (use on slide 6 or 7):** SparkCat, found by Kaspersky in 2025. AI chat apps WeTink and AnyGPT and the food-delivery app ComeCome asked for photo-gallery access (often tied to a support chat). After the user allowed it, OCR scanned photos for crypto wallet recovery phrases and sent matches to the attackers. Same ask as our Photos prompt.

### 6. Attack chain: Image Editing
Use `attack-chain-2_image_editing.png`.
Lure → Hook → **Photos ask ("deliver to your Photos")** → **Files ask ("choose an image")** → Impact: profile built and sold.
*Notes:* the stated reason (delivering one result) does not need whole-library access. That mismatch is the tell.

### 7. Attack chain: Avatar Generation
Use `attack-chain-3_avatar_generation.png`.
Lure → Photos ask → **Camera ask** → Escalation → Impact.
*Notes:* be upfront that hiding the camera or recording indicators is hard on a modern OS and generally needs software installed outside the browser. This is the part a skeptical listener will probe.

### 8. IOCs and containment (replace "Firewall Protection")
**Spot it**
- Permission requested that the feature doesn't need, or at an odd moment
- App stays "broken" until you click Allow
- Upload spikes from a browser tab; unfamiliar app under Camera / Screen Recording / Full Disk Access
- "Welcome back" in a private window; ads that mirror your photos
- New sign-in alerts you didn't cause

**Contain it (in order)**
1. Disconnect from the network
2. Revoke the permissions; remove the site and unknown apps / startup items
3. Scan
4. From a clean device: change passwords, sign out of all sessions, enable MFA
5. Rotate API keys / secrets; freeze credit if ID or tax documents were exposed
6. Report: reportfraud.ftc.gov, identitytheft.gov, ic3.gov

### 9. Mitigation and prevention
**Five questions before tapping Allow:** Does this feature need this access? Why now? Is there a smaller option (selected photos, only this time)? Is the design pushing me? Is it asking me to install something?
**Habits:** password manager + MFA; standard (non-admin) account; monthly permission review; updates on.
**Open-source tools:** uBlock Origin / uBlock Origin Lite (ads and tracker blocking), Privacy Badger, Firefox / Brave / Tor Browser (fingerprinting protection), Bitwarden / KeePassXC, ClamAV, OverSight / LuLu / BlockBlock / KnockKnock (macOS), Portmaster / simplewall (Windows), OpenSnitch (Linux), TrackerControl / Exodus Privacy (Android), Pi-hole.

### 10. Technical discussions (replace placeholder)
- **Stack:** Node.js + Express REST API, SQLite database, vanilla JavaScript front end.
- **Fingerprint, not MAC:** browsers cannot read a MAC and phones randomize it. We hash browser attributes (GPU, time zone, canvas rendering) into a device ID.
- **Accounts are theatre:** many accounts point at one device row; the 20-image limit is per device.
- **Simulated on purpose:** permissions are mock dialogs; the camera is never opened; the server sends `Permissions-Policy: camera=()`.
- **Our own hygiene:** prepared SQL statements, input validation, escaped output, CSP.
- **V1 → V2 redesign** (Lecture 9): what / why / optional / what if I decline / how to change later. Equal-weight buttons, permissions asked in context, local file picker, one-click delete.

### 11. Q&A
Likely questions are in `README.md`.

### 12. References
- Kaspersky / Securelist, *SparkCat stealer in App Store and Google Play* (Feb 2025)
- Lecture 8 (Usable Privacy) and Lecture 9 (World's Shadiest App), COP 4931, Dr. Holloman
- FTC, *Bringing Dark Patterns to Light* (2022)
- Apple Human Interface Guidelines: Privacy; Apple Developer: Requesting access to protected resources
- MITRE ATT&CK: attack.mitre.org
- Objective-See tools: objective-see.org/tools.html
- EFF Cover Your Tracks: coveryourtracks.eff.org
- uBlock Origin Lite and the Manifest V3 change (Chrome Web Store removal of MV2 extensions, Aug 31, 2026)
