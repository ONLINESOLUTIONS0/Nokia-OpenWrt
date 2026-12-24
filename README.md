# Nokia-OpenWrt (ABSNet Firmware for Nokia G-2425G-A)

Custom **ABSNet**-branded OpenWrt (Linux `6.18.71`, based on [DTTOS v2026.12.57](https://github.com/dtechterminal/g2425g-openwrt/releases/tag/v2026.12.57)) built in a single repository with GitHub Actions.

![ABSNet logo preview](absnet-brand-assets/absnet-logo-preview.png)

## Included Customizations
- **ABSNet full-colour branding** (light & dark mode wordmarks, header tile, `favicon.svg`, `favicon.ico`, navy login accents)
- **Locked `ABSNet-` Wi-Fi SSID prefix:** Customers can edit only the suffix after `ABSNet-` (1–25 bytes, max 32 bytes total); first-boot default is `ABSNet-<last4MAC>`
- **Standard router WAN modes:** **PPPoE**, **Dynamic / IPoE (DHCP)**, **Static IP**, and **Bridge Mode** (`br-wan` L2 bridge with GPON/OMCI kept active)
- **Default hostname:** `ABSNet-G2425G`
- **Update overwrite protection:** Upstream auto-updates are disabled by default (`cortex-update.config` `enabled '0'`, `auto_install '0'`) so routers never overwrite ABSNet branding with upstream `dtechterminal` releases

## Repository Layout
- `DTTOS-wrt-main/` — OpenWrt patches, kernel/target configs, packages, `ci/build.sh` (based on `07fd2ce`)
- `luci-cortex/` — Cortex web UI feed with ABSNet assets, locked `ABSNet-` SSID, and WAN labels (based on `aed5499`)
- `g2425g-openwrt/` — Device definition (`device/device.sh`: `PRODUCT="ABSNet G-2425G"`)
- `absnet-brand-assets/` — Standalone SVGs, `favicon.ico`, and preview PNG
- `.github/workflows/build-absnet.yml` — Automated Ubuntu 24.04 cloud build & pre-release publisher
- `Dockerfile.build` / `build-absnet.sh` — Local Docker/Linux build kit

## Downloading Built Firmware
After the GitHub Actions workflow **Build ABSNet OpenWrt (Nokia G-2425G)** finishes:
1. Open the **Releases** tab (or the run's **Artifacts** section).
2. Download `openwrt-econet-en7528-nokia_g-2425g-squashfs-factory.bin` (first-time slot-B install), `sysupgrade.bin` (upgrades), `install.sh`, `install-from-pc.ps1`, `slotcompose`, `slotwrite`, `bootflag`, `voice-addon.tar`, and `SHA256SUMS`.

## Flashing & Safety
- Back up all stock flash (MTD) partitions before first flashing.
- First boot into **slot B** is a 15-minute one-shot trial: open `https://192.168.1.254/`, set a root password, and click **Keep OpenWrt**, or it reverts automatically to stock **slot A**.
- Unplug fibre before reverting to stock so the ISP cannot overwrite slot B.

## Credits & License
Based on [dtechterminal/g2425g-openwrt](https://github.com/dtechterminal/g2425g-openwrt), [dtechterminal/DTTOS-wrt-main](https://github.com/dtechterminal/DTTOS-wrt-main), and [dtechterminal/luci-cortex](https://github.com/dtechterminal/luci-cortex).
Core firmware/services are **GPL-2.0**; `luci-app-cortex` and `luci-theme-cortex` are **Apache-2.0**. OpenWrt is a registered trademark of Software Freedom Conservancy. Nokia trademarks were replaced with ABSNet assets. See `luci-cortex/packages/luci-theme-cortex/NOTICE` and [ABSNET-README.md](ABSNET-README.md).
