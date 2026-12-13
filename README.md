# OpenRouter Portal

A router-hosted LuCI dashboard for the GL-MT6000. Experimental build, December 12, 2026. No package has been installed. The incomplete Mac experiment in work/mac-prototype is reference material only. Do not deploy it.

## What the live portal already does

The stock GL.iNet 4.8.1 Clients page shows speed, traffic, reserved IP and blocking controls. The Internet page shows individual connections. Multi-WAN tracks reachability using ping and has failover selected. The configured priority is Ethernet 1, Ethernet 2, repeater, tethering, then cellular. The first three reported online. Priority and reachability alone do not establish which path carried a specific connection.

System Overview reports ARMv8, OpenWrt 21.02-SNAPSHOT, roughly 1 GB of RAM and 6.41 GB of available storage. Advanced Settings confirms LuCI is installed. This review covered stock screens and read-only API responses, not every LuCI extension.

## Highest-value additions

1. Combine available links, configured priority, observed active route and a timeline of outages and recoveries. Show unknown when the current route cannot be verified. Distinguish a failed reachability check from an actual switch.
2. Make devices searchable by name, IP and MAC. Of 61 online entries, 10 showed Unknown. Add owner, room and favorites. The router classified all 61 as LAN, which cannot identify a downstream access point or prove a wired endpoint.
3. Correlate top talkers with per-link latency, loss and queue statistics. Verify the installed SQM configuration before displaying limits. Never present a configured limit as measured throughput.

## Hosting plan

Orbit is packaged as a LuCI application alongside the stock panel. Serve bundled assets from the router, reuse authenticated LuCI sessions and grant only narrow read permissions. Avoid a second login service, stored router passwords, cloud dependencies and a continuously running Mac. Keep a bounded in-memory history, label gaps after reboot and avoid frequent flash writes.

Before installation verify LuCI package compatibility, access to client counters and active routing state, LAN-only exposure and an uninstall path. Check memory and CPU overhead under load. Leave router changes in the vendor UI initially. Installation and persistence through upgrades remain untested.

## Mesh management — first release requirement

The GL.iNet Clients screen on December 12 showed three online deco-BE11000 entries, three deco-X60 entries and one Eero Home entry. Names are discovery hints. Confirm each system and main node with its controller before drawing links. Keep separate mesh networks separate. Verify AP or router mode, firmware, and whether the Flint can reach the management interface.

| Task | Portal behavior | Evidence required |
| --- | --- | --- |
| Organize nodes | Assign room, friendly name and expected network. Store portal labels separately from device settings. | Stable device identity and user confirmation |
| Find a client | Search once across router and mesh. Show serving node, radio band and last association when available. | Timestamped controller association, never inferred from LAN classification |
| Diagnose coverage | Show wired or wireless backhaul, parent, signal when available and clients affected by node loss. Compare node events with WAN changes. | Controller topology and fresh status. Distinguish expired access from an offline node. |
| Manage a node | Offer rename and single-node reboot where verified. Show affected clients, confirm the exact node and verify recovery. Never substitute a network-wide reboot. | Authenticated vendor support for the particular model, mode and firmware |
| Manage clients | Show available priority, roaming and access controls by provider. Identify where the policy applies. | Confirm supported operations and read back changes. Route unsupported actions to the vendor UI. |

Run integration code on the Flint. Keep the portal usable without cloud access. Use separate vendor authorization, never reuse the router password. If access expires, mark data stale and disable direct changes. Vendor handoffs must be labeled, and do not count as implemented native controls.

First integration test: compare one known client and its serving node against the Deco app, then verify that loss of controller access leaves router monitoring usable. Verify eero ownership and role separately. The Deco owner UI was checked manually. Native controller integration and writes remain untested.

References: [TP-Link Deco web controls](https://community.tp-link.com/en/home/kb/detail/412520), [Deco app controls](https://www.tp-link.com/us/support/faq/1593/), [eero health checks](https://support.eero.com/hc/en-us/articles/218036883-What-is-the-network-health-check-feature).

## Interactive preview

Open `preview/index.html` directly for the dashboard. It runs offline with synthetic measurements and the same UI as the LuCI package. Choose a Deco, open its clients, then choose Manage to try speed limits or pause and resume internet access. Simulated changes persist across tabs until reload. Room labels are stored in this browser.

Open `preview/lab.html` for the separate incident replay and path tracing experiments. The following examples use that lab.

- [NetAlertX network tree](https://docs.netalertx.com/NETWORK_TREE/) inspired the highlighted parent path. Try Devices → Phone 5-2. Live mode must distinguish a configured parent from a measured route.
- [Uptime Kuma heartbeat bar](https://github.com/louislam/uptime-kuma/blob/master/src/components/HeartbeatBar.vue) inspired the one-minute status blocks. In Activity, compare the two sample incidents. Future collectors must represent missing checks separately from failure.
- [OpenWISP monitoring](https://openwisp.io/docs/dev/monitoring/user/intro.html) inspired correlated client, link and signal views. Try a mesh node → View connected clients. Real client associations require mesh controller data.

These projects informed the interaction design. None needs to run on the router.

## OpenWrt panel and experimental LuCI package

Run `python3 luci/build.py` followed by `node tests/check.mjs` from the repository root. Run `python3 -m unittest discover -s tests` for the collector and policy tests. The builder generates both previews and `work/luci-app-orbit_0.6.0-1_all.ipk`. The standalone preview uses examples. The package contains the Orbit status panel, menu, read ACL, authenticated control endpoint and optional Python services. It includes failover simulation and excludes demo data, the incident lab and private inventory. No credentials are needed to build it.

The target is LuCI on OpenWrt 21.02 with luci-base, rpcd-mod-luci and a modern browser. Status → Orbit polls system, netifd, device counters, IPv4 leases and optional SQM configuration every five seconds while open. History stays in browser memory for up to 61 samples per interface. Counter resets, missing data and long gaps are shown as gaps. The calculator makes no changes. Tools opens existing LuCI pages, which may require additional privileges. No SSH service, cloud account or background monitor is added.

Device installation remains unverified on GL.iNet firmware. Check installed dependencies, package policy and menu compatibility before deployment. The package has no post-install hooks. LuCI menu caches and rpcd ACLs may need a reload before the entry appears. Removing luci-app-orbit removes its six packaged files. Do not force dependencies or replace vendor firmware.

Source references for the 21.02 branch
- [LuCI network API](https://github.com/openwrt/luci/blob/openwrt-21.02/modules/luci-base/htdocs/luci-static/resources/network.js)
- [Status menu](https://github.com/openwrt/luci/blob/openwrt-21.02/modules/luci-mod-status/root/usr/share/luci/menu.d/luci-mod-status.json) and [DHCP lease handling](https://github.com/openwrt/luci/blob/openwrt-21.02/modules/luci-mod-status/htdocs/luci-static/resources/view/status/include/40_dhcp.js)
- [SQM settings and units](https://github.com/openwrt/luci/blob/openwrt-21.02/applications/luci-app-sqm/htdocs/luci-static/resources/view/network/sqm.js)


## Version 0.2

Overview shows per-interface RX/TX rates and records up to 30 observed link transitions in the current browser session. Open an interface to inspect its IP configuration and recent throughput. Rates are derived from byte deltas and elapsed time. No external pings or cloud calls run. Gaps in polling can hide changes. GL.iNet interface names are used for the friendly labels.

Mesh groups DHCP hostnames beginning with Deco or eero. Select a candidate and save a room label in browser storage. Labels use MAC addresses where available. Clearing a label removes the saved entry. This does not rename a node on the controller. No topology, association or reachability claims are derived from leases.

The six read operations were exercised against the Flint 2 through its authenticated LuCI endpoint. The firmware returned an empty SQM list during validation. Package tests exercise the view adapter with mocked calls. Package installation, real browser polling on the router and controller writes have not been tested.

## Devices · 0.3

Open Devices from the network map. Choose a node, search the inventory or sort by traffic. Download and upload are the Deco controller's reported KB/s, not radio negotiation rates. The collector matches online clients by MAC against each node's online list. A device seen at multiple nodes or none gets no assignment. Offline devices have no current rate or room. Requests are sequential, so a roaming client can move during a sweep. The timestamp refers to the aggregate sample. Results older than three minutes show as last known.

The additional read permission covers only /tmp/orbit-clients.json. Without a collector, the installed panel falls back to DHCP names and addresses. The root-only temporary JSON contains private device data. No names, passwords or private captures belong in Git.

The optional collector requires Python 3.11+ with [tplink-deco-api 1.2.2](https://github.com/roquerodrigo/tplink-deco-api) and cryptography. Check availability on your firmware first. The IPK includes the Python source but does not install dependencies or start services. Supply a verified PEM certificate for the main Deco. The script requests its owner password interactively. Run it on the router using the following command, substituting the controller's verified LAN address and certificate path.

```
python3 /usr/share/orbit/deco.py MAIN_DECO_IP --certificate /path/to/verified-deco.pem --repeat
```

Each successful sweep atomically replaces the snapshot. The collector waits 60 seconds before starting another. Stop with Ctrl+C. Remove the snapshot separately when decommissioning. The collector and pinned certificate path have not been tested on the Flint itself. Local tests use python3 -m unittest discover -s tests and node tests/check.mjs after building.


## Devices · 0.4 · Optional per-client controls

Choose Manage on a device. Pick a download / upload preset in Mbps or enter custom rates. Orbit converts Mbps to the GL.iNet panel's KB/s with a factor of 125. Blank means unlimited for one direction. Clear limits removes the whole cap. Pause adds only that MAC to the existing GL.iNet blocklist. To resume, find the same device under All devices, open Manage and choose Resume internet. Pausing may leave Wi-Fi associated. If the device disappears, use GL.iNet Clients → Access Control → Blocklist. Rules belong to the router and can outlast the Orbit process. A changed private MAC can produce a new identity.

The standalone HTML simulates all actions in memory. The LuCI build requires a root session, a CSRF-checked POST and a separately started local control service. Without the service all writes are unavailable. No settings are changed by installation. The service uses the GL.iNet 4.8.1 local JSON-RPC interface on loopback, a root-only Unix socket, Python 3 and passlib. Confirm compatibility and trusted local administration access before running `python3 /usr/share/orbit/controls.py` in an interactive router terminal. Enter the Flint password only at the prompt. No password is stored. Restart on session expiry. Stop with Ctrl+C. Do not expose administration ports to the internet.

Only restrictions on a different online client with a matching IP, unique MAC and identifiable admin peer are supported. Recognized mesh hostnames are excluded from new restrictions. Device names are not authoritative, so check the MAC and IP at confirmation. The service does not change network acceleration, global access mode or any other device. Policy readback confirms configuration, not measured performance. This version supports blocklist mode and checks acceleration before setting caps. It does not schedule pauses or enforce client-count quotas.

Validation used real read-only GL.iNet data and simulated changes, including stale-state rejection and failed readback. Installation, loopback login, firmware writes and enforcement remain unverified. See [GL.iNet client controls](https://docs.gl-inet.com/router/en/4/interface_guide/clients/) and [network acceleration limitations](https://docs.gl-inet.com/router/en/4/interface_guide/network_acceleration/).


## Dashboard · 0.6

Network map, Devices and Traffic open directly from the primary navigation. Router groups Overview, Inventory, Leases, SQM, Health and Tools. At phone widths the device table becomes a list of cards.

The LuCI panel opens on Network map. The collector supplies logical Deco membership, node models and observed client associations. The map never infers the backhaul medium from the router's LAN classification. The load bars use the fraction of all online clients on a node, not CPU or bandwidth utilization. Missing associations remain unassigned.

Select a Deco or load bar and choose View clients to open its filtered device list. Local room labels are shared by the map and Devices search. Labels are keyed by the controller's node names and may need re-entry if a node is renamed on the controller. The separate DHCP inventory uses its own labels. Without a Deco feed, the map explains how to enable it. Interface traffic and simulation remain available.

Traffic charts use measured counter deltas. Hover, tap, or use the arrow keys to inspect the time relative to the newest sample. Failover simulation excludes selected links from the displayed priority order without writing configuration or altering traffic measurements. Its result is hypothetical. Reset restores the eligible links. No real failover is triggered.
