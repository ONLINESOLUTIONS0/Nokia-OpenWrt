# ABSNet Firmware for Nokia G-2425G-A (absnet-v2026.12.58)

Custom **ABSNet OS** firmware for the Nokia G-2425G-A (`Linux 6.18.71`), built independently from `ONLINESOLUTIONS0/Nokia-OpenWrt`.

### What's New
- **Independent ABSNet updates:** `cortex-update` is locked exclusively to `ONLINESOLUTIONS0/Nokia-OpenWrt` (`enabled '1'`, `auto_install '0'`), supports `absnet-v*` and `v*` tags, migrates legacy upstream repo settings on upgrade, and removes upstream `dtechterminal` signing keys.
- **Clean ABSNet login & UI branding:** removed `openwrt-logo.svg` and remaining visible upstream labels from the login page and firmware UI; login footer shows `ABSNet OS`.
- **Reliable slot-B boot health check:** `g2425g-bootcount` now verifies `uhttpd` and `br-lan` IPv4 (and only checks `dropbear` when SSH is enabled), preventing unintended fallback to stock Nokia when SSH is disabled by default.
- **Security hardening:** SSH (`dropbear`) disabled by default in release builds, build-time `ABSNET_ROOT_PW_HASH` injection supported via GitHub Secrets, and WAN HTTPS rule checks in `remote_web_blocked`.
- **Customer portal & Root Simple/Advanced UI:** restricted `admin`/`admin` customer portal, Simple/Advanced mode split for `root`, Tier 1 CPE essentials (Wi-Fi QR, DHCP reservations, device rename, IST/NTP, Firewall/DMZ, backup/restore/reset, auto-reboot), multi-service PON WAN, and `google.com` default diagnostics targets.
- **Built-in Tailscale:** trimmed multi-call Tailscale package (`CONFIG_PACKAGE_tailscale=y`) and Root Console Tailscale tab.
- **Locked `ABSNet-` Wi-Fi SSID prefix & TR-069 defaults:** `https://acs.absnet.in:7547`, `provision` mode (protects slot B), default hostname `ABSNet-G2425G`.
