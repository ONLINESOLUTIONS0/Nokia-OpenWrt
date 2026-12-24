# ABSNet Firmware for Nokia G-2425G-A (absnet-v2026.12.57)

Custom **ABSNet**-branded OpenWrt (`Linux 6.18.71`, based on upstream DTTOS `v2026.12.57`).

### Included in this Release
- **Full-colour ABSNet branding:** light & dark mode wordmarks, header badge, `favicon.svg`, `favicon.ico`, and ABSNet navy login accents.
- **Locked `ABSNet-` Wi-Fi SSID prefix:** customers can edit only the name after `ABSNet-` (1–25 bytes after the prefix, max 32 bytes total); first-boot default is `ABSNet-<last4MAC>`.
- **Standard router WAN modes:** **PPPoE**, **Dynamic / IPoE (DHCP)**, **Static IP**, and **Bridge Mode** (`br-wan` L2 bridge with GPON/OMCI kept active).
- **TR-069 (CWMP) defaults:** `https://acs.absnet.in:7547`, `provision` mode (blocks firmware overwrites over slot B), `preconfig '0'`, `auto_provision '0'`, `verify_tls '1'`. Credentials are left blank—set them per router under **Settings › Management › TR-069**.
- **Default hostname:** `ABSNet-G2425G`.
- **Update safety:** upstream auto-updates disabled (`enabled '0'`, `auto_install '0'`) so routers never overwrite ABSNet branding.
