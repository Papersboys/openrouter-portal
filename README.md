# Orbit

Orbit is a network dashboard for the GL.iNet Flint 2 (GL-MT6000) and TP-Link Deco mesh systems. Select a room to see which devices use its Deco, how much traffic they’re moving, and which internet links are up.

**Version 0.6 · Experimental.** The offline dashboard runs in a browser. The LuCI package targets OpenWrt 21.02 on GL.iNet firmware. Installation, live polling through the installed panel, and enforcement of device policies on the router remain unverified.

## Try it offline

Clone the repository and open [preview/index.html](preview/index.html) in a modern browser. The file includes all assets and sample data. You can use it without a router, credentials, or a build step.

```sh
git clone https://github.com/Papersboys/openrouter-portal.git
cd openrouter-portal
open preview/index.html  # macOS
```

1. On **Network map**, switch to **Client load**. Select **Office** and open its 12 clients.
2. In **Devices**, search for a name, room, IP address, or MAC address. Select **Moving data** and sort by **Download** to find busy clients.
3. Choose **Manage**, select **10 / 5**, then **Review limits → Simulate**. Try pausing and resuming internet access. Reload to clear simulated policies.
4. In **Traffic**, hover, tap, or use the arrow keys on a chart to inspect individual samples.
5. Return to **Network map → Simulate failover**. Fail Ethernet 1 and Ethernet 2 to see the Wi-Fi repeater take over. **Reset simulation** restores the sample links.

Use the pencil beside a room name to edit its label. Orbit saves labels in the current browser when local storage is available. The Deco controller keeps its original names.

[preview/lab.html](preview/lab.html) is a separate experiment for replaying sample incidents and tracing client paths.

## What the dashboard measures

| View | Data source | How to read it |
| --- | --- | --- |
| Network map | Optional Deco collector | Lines show logical membership. Physical backhaul and parent links are unverified. Client load is each node’s share of all online clients. |
| Devices | Deco snapshot or DHCP leases | Deco reports the serving node, connection band, and observed download and upload in KB/s. A dash means no reading. DHCP alone provides no proof of association or current speed. |
| Traffic | OpenWrt interface counters | Rates in Mbps come from byte deltas. Missing samples, long polling gaps, and counter resets leave gaps in the chart. |
| Router | LuCI system, network, lease, and optional SQM data | Review link changes, inventory, leases, queues, and system health. The SQM calculator only estimates settings. |

**Failover is always a simulation.** Orbit chooses the first available link in its display order, starting with `wan`, `secondwan`, `wwan`, and `tethering`. It does not change routes, probe internet reachability, or verify which uplink carried a connection.

## Build and test

Run these commands from the repository root with Python 3, a recent Node.js release, and `tar`. The build and tests use local fixtures and require no router credentials.

```sh
python3 luci/build.py
node tests/check.mjs
python3 -m unittest discover -s tests
```

The [builder](luci/build.py) regenerates both HTML previews and writes `work/luci-app-orbit_0.6.0-1_all.ipk`. Edit the sources in [luci/](luci/) and rebuild before committing changes to the previews.

The JavaScript checks cover package contents, permissions, mocked LuCI polling, counter handling, chart inspection, failover, and device dialogs. The Python tests cover Deco client matching and router policy handling with simulated responses.

## Run on the router

The package serves Orbit alongside the stock administration panel. The base dashboard uses an authenticated LuCI session. The two optional Python services run independently on the router.

```mermaid
flowchart LR
    UI[Orbit in the browser] -->|Authenticated requests| LuCI
    LuCI -->|Read status| OpenWrt
    Deco[Deco controller] -->|Client data| Collector[Optional collector]
    Collector --> Snapshot[Local JSON snapshot]
    LuCI -->|Read| Snapshot
    LuCI -->|Confirmed changes| Controls[Optional control service]
    Controls -->|Local RPC| Flint[GL.iNet client policies]
```

### 1. Install the LuCI panel

Check that the firmware supports local IPK installation, `luci-base`, and `rpcd-mod-luci`. Keep a working route back to the stock administration panel. Avoid forcing dependencies or exposing administration ports to the internet.

For a compatible test router, copy the built IPK to `/tmp` and run the following command in a router terminal.

```sh
opkg install /tmp/luci-app-orbit_0.6.0-1_all.ipk
```

Sign in to LuCI and open **Status → Orbit**. The panel polls every five seconds while open and keeps up to 61 samples per interface and 30 link transitions in browser memory. If the menu is missing, check LuCI menu registration and rpcd permissions.

Start with the base panel. It can show interface traffic and DHCP leases without either Python service. Installation does not start the services or install their Python dependencies.

### 2. Add Deco associations and client speeds

The [read-only collector](collector/deco.py) targets Python 3.11+, [tplink-deco-api 1.2.2](https://github.com/roquerodrigo/tplink-deco-api), and `cryptography`. Verify availability on the router. Substitute the main Deco’s private IPv4 address and a verified copy of its leaf certificate in PEM format.

```sh
python3 /usr/share/orbit/deco.py MAIN_DECO_IP --certificate /path/to/verified-deco.pem --repeat
```

Enter the Deco owner password at the prompt. Omit `--repeat` for a single capture. Each successful sweep replaces `/tmp/orbit-clients.json` atomically. Repeat mode waits 60 seconds between sweeps.

Compare a known device with the Deco app. Orbit assigns a client only when exactly one node reports its MAC online. A roaming client can appear on multiple nodes during a sweep. **Last known** means the snapshot is more than three minutes old.

### 3. Enable optional client controls

The [control service](collector/controls.py) targets the GL.iNet 4.8.1 local API and requires Python 3 with `passlib`. Start it in a separate root terminal on the router and enter the Flint admin password at the prompt.

```sh
python3 /usr/share/orbit/controls.py
```

The [LuCI endpoint](luci/controller.lua) requires a root session and checks the request token. The service uses a private Unix socket and a local router session. Restart it if that session expires.

- **Set limits** under **Devices → Manage**. Rates are in Mbps. Leave one direction blank for unlimited speed or choose **Clear limits** to remove both caps. New limits require network acceleration to be off.
- **Pause internet** adds the device MAC to the existing blocklist. The device may stay connected to Wi-Fi. Use **All devices → Manage → Resume internet** to restore access.
- **Verify the target** by MAC and IP before confirming. New restrictions require a separate, identifiable online client and blocklist mode. Orbit leaves global settings unchanged. Policy readback checks the saved configuration. Test actual throughput separately.

### Stop or remove Orbit

**Router policies can outlast Orbit.** Resume blocked clients and clear unwanted limits before stopping the control service. If a client disappears, check the stock GL.iNet **Clients → Access Control → Blocklist**.

Stop each foreground service with Ctrl+C. Remove the package with `opkg remove luci-app-orbit`. Delete `/tmp/orbit-clients.json` separately when retiring the collector. Keep snapshots, certificates, and credentials out of Git.

## Design references

The incident lab draws on [NetAlertX’s network tree](https://docs.netalertx.com/NETWORK_TREE/), [Uptime Kuma’s heartbeat bar](https://github.com/louislam/uptime-kuma/blob/master/src/components/HeartbeatBar.vue), and [OpenWISP monitoring](https://openwisp.io/docs/dev/monitoring/user/intro.html). Orbit runs independently of these projects.
