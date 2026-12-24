# ABSNet Firmware — Nokia G-2425G-A (Custom OpenWrt / DTTOS)

Workspace: `E:\absnet-openwrt`  
Upstream base: `v2026.12.57` (`DTTOS-wrt-main@07fd2ce`, `luci-cortex@aed5499`, Linux `6.18.71`)  
Branch across all three repos: `absnet`

---

## What Was Customized

### 1. ABSNet Branding (`luci-cortex/packages/luci-theme-cortex/`)
- **Logos & Favicon:** Replaced Nokia trademarks with crisp, self-contained vector **ABSNet** assets (navy `#042C66`, vibrant orange `#FF6200`, blue swoosh `#0B6EF6`, Wi-Fi arcs above `Net`):
  - `brand-logo.svg` (light mode, full colour, 2.8 KB)
  - `brand-logo-dark.svg` (dark mode, full colour, 2.8 KB)
  - `logo.svg` (32×32 rounded navy `A` + orange orbit tile/glyph, 746 B)
  - `favicon.svg` (800 B) and multi-size `favicon.ico` (16/32/48 px, 7.2 KB)
- **Header & Login Templates (`header.ut`, `sysauth.ut`):** Render the shipped ABSNet wordmark as full-colour `<img>` (light/dark swap) instead of a monochrome CSS mask. Custom logo uploads under **Settings › System › Appearance** still override cleanly.
- **Theme CSS (`cascade.css`, `login.css`):** Updated `.u-brand` tile, focus rings, sign-in button, and wordmark sizing to match ABSNet navy/orange branding.
- **Attribution (`NOTICE`):** Updated to reflect Nokia trademark replacement with ABSNet assets while preserving OpenWrt logo credit, Google Sans OFL, Lucide ISC, GPL-2.0, and Apache-2.0 notices.
- **Ready-to-upload copy:** Also saved in `E:\absnet-openwrt\absnet-brand-assets\` so you can upload `brand-logo.svg` immediately on an already-installed router via **Settings › System › Appearance** without waiting for a rebuild.

### 2. WAN Connection Labels & Standard Router Features (`luci-cortex/packages/luci-app-cortex/`)
All standard router WAN modes are supported and clearly labeled:
- **PPPoE** (VLAN tagging, RFC 4638 1500 MTU / 1508 frames, service name, AC, LCP tuning, multi-session)
- **Dynamic / IPoE (DHCP)** (renamed from `DHCP` / `Automatic (DHCP)` in `set.js` and `setup.js`, including VLAN tagging, DHCP Option 60/61/hostname, and IPv6/DHCPv6 companion)
- **Static IP** (IPv4/IPv6 static addressing, extra IPs, DNS, MTU)
- **Bridge Mode** (Settings › Internet › **Bridge Mode**, joining `pon0` / `pon0.<vid>` to a LAN port as `br-wan` while keeping GPON registration/OMCI and optional VoIP)

### 3. Default Identity & Update Safety
- **`DTTOS-wrt-main/configs/files/etc/uci-defaults/99-g2425g-slotb-test`:** Default hostname set to **`ABSNet-G2425G`**, banner updated to **`ABSNet Firmware (G-2425G slot B, stock stays in slot A as the fallback)`**, and default Wi-Fi SSIDs initialized to **`ABSNet-<last4MAC>`** (fallback `ABSNet-WiFi`).
- **Locked `ABSNet-` Wi-Fi SSID prefix (`set.js`, `setup.js`, `set/wifi.js`, `cascade.css`):** Both the Setup Wizard and **Settings › WiFi** render `ABSNet-` as a permanent read-only prefix badge before the customer's editable Wi-Fi name (1–25 bytes after `ABSNet-`, max 32 bytes total) and enforce `ABSNet-` on every save.
- **`luci-cortex/packages/luci-app-cortex/root/etc/uci-defaults/82_luci-cortex-setup`:** Treats `ABSNet-G2425G` as a fresh default hostname so new routers still launch the setup wizard on first boot.
- **`luci-cortex/packages/cortex-update/files/cortex-update.config`:** **`option enabled '0'`** and `option auto_install '0'` by default so customer routers **never** auto-update from upstream `dtechterminal/g2425g-openwrt` and overwrite ABSNet branding.
- **`g2425g-openwrt/device/device.sh`:** `PRODUCT="ABSNet G-2425G"`.

---

## How to Build the Firmware Images

### Option A — Local Build with Docker Desktop (Recommended on this PC)
1. Start **Docker Desktop** (Linux containers mode) and wait until it is running.
2. First commit your local changes on the `absnet` branch in each repo (needed so `build-absnet.sh` can pin `luci-cortex` by commit):
   ```powershell
   git -C E:\absnet-openwrt\luci-cortex add -A
   git -C E:\absnet-openwrt\luci-cortex commit -m "ABSNet branding, WAN labels, and update safeguard"
   git -C E:\absnet-openwrt\DTTOS-wrt-main add -A
   git -C E:\absnet-openwrt\DTTOS-wrt-main commit -m "ABSNet default hostname and banner"
   git -C E:\absnet-openwrt\g2425g-openwrt add -A
   git -C E:\absnet-openwrt\g2425g-openwrt commit -m "ABSNet product name"
   ```
3. Build the Ubuntu 24.04 toolchain image once (~2 min):
   ```powershell
   docker build -t absnet-openwrt-builder -f E:\absnet-openwrt\Dockerfile.build E:\absnet-openwrt
   ```
4. Compile the firmware (uses a Docker named volume for fast Linux filesystem I/O; first build takes ~45–90 min and uses ~35 GB):
   ```powershell
   docker volume create absnet-openwrt-build
   docker run --rm -it `
     -v E:\absnet-openwrt:/work `
     -v absnet-openwrt-build:/build `
     absnet-openwrt-builder bash /work/build-absnet.sh
   ```
5. Output images land in **`E:\absnet-openwrt\dist\`**:
   - `openwrt-econet-en7528-nokia_g-2425g-squashfs-factory.bin` (first-time slot-B install)
   - `openwrt-econet-en7528-nokia_g-2425g-squashfs-sysupgrade.bin` (updating existing OpenWrt/ABSNet boxes)
   - `install.sh`, `install-from-pc.ps1`, `slotcompose`, `slotwrite`, `bootflag`, `voice-addon.tar`, `SHA256SUMS`

### Option B — Own GitHub Repos + GitHub Actions (Best for Fleet Releases)
1. Push your `absnet` branches to your own GitHub org/repos (e.g., `absnet/g2425g-openwrt`, `absnet/DTTOS-wrt-main`, `absnet/luci-cortex`).
2. Update `DTTOS-wrt-main/configs/feeds.conf` to point `cortex` at your `luci-cortex` fork and commit.
3. Generate your own Ed25519 + ML-DSA-65 release keys (replace `packages/cortex-update/files/keys/*.pem`), set `option repo 'absnet/g2425g-openwrt'` (and `REPO` in `update.uc` / `ci/build.sh`), and re-enable `option enabled '1'` in `cortex-update.config`.

---

## Flashing & Safety Reminders
- **Back up all stock MTD partitions** from every router before first flashing (they hold serials and Wi-Fi/optics calibration data).
- **Slot-B trial safety:** First boot is a 15-minute one-shot trial. Open `https://192.168.1.254/`, set a root password, and click **Keep OpenWrt** — otherwise it falls back to stock slot A.
- **Unplug fibre before reverting to stock** so the ISP cannot push stock firmware over slot B.
- **Licensing:** Core firmware/services are GPL-2.0; `luci-app-cortex` and `luci-theme-cortex` are Apache-2.0. Keep copyright/license notices and provide corresponding source code when distributing firmware binaries.
