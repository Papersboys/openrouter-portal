# Orbit

Orbit brings the GL.iNet Flint 2 (GL-MT6000) and TP-Link Deco mesh into one dashboard. Select a room to see which devices use its Deco, compare download and upload rates, or simulate an outage before changing your network.

[Try the offline demo](#try-it-offline) · [Install on OpenWrt](#run-on-the-router) · [Screenshots](#screenshots) · [Flint 2 test results](#flint-2-test-results)

![Orbit network map with throughput and latency charts, the Family Room main Deco and client counts across six sample nodes](docs/screenshots/network-map.png)

## Screenshots

The login screen comes from the router package. All dashboard screenshots use the offline demo’s sample data. Select a screenshot to see it at full size.

| Router sign-in | Device controls |
| --- | --- |
| [![Orbit sign-in form with a blank password field and Chinese language switch](docs/screenshots/login.png)](docs/screenshots/login.png) | [![Office devices moving data, with simulated priority enabled for one speaker](docs/screenshots/devices.png)](docs/screenshots/devices.png) |
| Use your existing LuCI account over HTTPS. | Filter by Deco, compare LAN latency and undo a simulated boost. |
| **Traffic · 中文** | **WireGuard failover** |
| [![中文流量页面显示下载、上传、延迟和选定时间点的接口速率](docs/screenshots/traffic-zh.png)](docs/screenshots/traffic-zh.png) | [![Simulated WireGuard failure with a 60-second recovery window before switching from West to North](docs/screenshots/vpn-failover.png)](docs/screenshots/vpn-failover.png) |
| 将鼠标悬停在图表上，查看该时刻的上传和下载速率。 | Preview when Orbit would request the backup profile. |

## Flint 2 test results

**Experimental build 0.19.0-17** was installed on a GL-MT6000 running GL.iNet firmware 4.8.1 with OpenWrt 21.02-SNAPSHOT. All twelve installed files matched the package checksums.

| Feature | Verified on this setup |
| --- | --- |
| LuCI access | HTTPS sign-in opened Orbit. Signed-out requests and reuse of the logged-out session returned HTTP 403. |
| Router data | The dashboard read DHCP leases and refreshed WAN counters every five seconds. The router also returned a ping measurement. |
| Deco mesh | The on-router service connected to six BE11000 and X60 nodes. Browser checks through a restricted local bridge covered a node ping, a manual refresh in Chinese, and canceling the satellite reboot review. No physical node was restarted. |
| Device cards | In the Devices view, the summary and six node cards had equal dimensions at each tested width from 320 to 1440 px. Device counts and load bars aligned in English and Chinese. |
| Scroll position | In the live browser, the device list stayed at the same offset through a five-second poll and a full reload. VPN refresh kept the viewport in place. Reloading restored the selected policy, search text and scroll position. |
| Saved VPNs | The English and Chinese views listed both saved WireGuard profiles with the correct disabled policies. Browser checks covered filtering, search and opening policy details. Both rules and the default route matched their pre-upgrade values. OpenVPN, duplicate IDs across groups and large catalogs were tested with fixtures. |
| VPN activation | Browser checks covered both saved policies for one phone, status refresh and the creation review for an unassigned device. Tests with simulated router responses covered delayed interface assignment, first-rule creation, activation and failures between saving and enabling. |
| Device controls | The managed control service restarted independently of Deco. The Chinese device dialogs showed the live access policy, speed caps and per-device VPN action. The VPN configuration stayed unchanged. A second disabled WireGuard policy was saved for one phone. Readback confirmed its device, profile and kill switch, with the original rule and default route unchanged. Activating tunnels and switching traffic were tested with fixtures only. |

## Refresh behavior

Live polling keeps the current scroll position. Refreshing the VPN panel leaves the current layout in place while the Flint responds. Reloading Orbit in the same browser tab restores the active view and scroll position after data arrives. Navigation details such as search filters, sort order, selected node and policy ID use tab-scoped session storage. A fresh visit starts on the network map. Reloading discards unsaved edits and closes dialogs.

实时更新和手动刷新会保留滚动位置。在同一标签页重新加载 Orbit 时，页面会在数据加载后恢复到原来的位置，并保留设备筛选、所选节点或 VPN 策略。未保存的修改和弹窗不会恢复。

## English / 简体中文

Choose **中文** or **English** in the dashboard header. Orbit starts in Simplified Chinese for Chinese browser locales and remembers your choice in browser storage when available. The separate incident lab is in English.

打开 [离线演示](preview/index.html)，点击右上角的 **中文** 即可切换语言。选择房间可查看连接到该 Deco 的设备、下载和上传速率。演示中的限速、暂停上网和加速操作均为模拟，不会更改路由器设置。

## Sign in to Orbit / 登录 Orbit

- **Router** — After installing the package, open `https://<router>:<LuCI HTTPS port>/orbit/` on your LAN. Use the existing LuCI username and password. The page posts directly to [LuCI](https://github.com/openwrt/luci/blob/openwrt-21.02/modules/luci-base/luasrc/dispatcher.lua) on the same origin. LuCI handles authentication, errors and logout. Orbit uses the full browser window. Choose **Open LuCI** in the header to return to the standard overview, or **Sign out** to end the LuCI session. The Orbit form stays disabled on plain HTTP and inside frames.
- **Private snapshot** — Open an encrypted export and paste its separate snapshot key. Choose **Lock snapshot** to close the local view. Keep the key apart from the HTML file. Only the new export is encrypted. Earlier files and browser preferences such as edited room labels remain unchanged.
- **Offline demo** — Choose **Enter demo** to explore sample data without credentials. **Exit demo** returns to the welcome page.

安装后，请通过局域网内 LuCI 的 HTTPS 地址打开 `/orbit/`，使用已有的 LuCI 账号和密码登录，完成后从 LuCI 菜单退出。打开加密快照时，请使用单独保存的快照密钥，查看后点击**锁定快照**。旧版快照和浏览器保存的房间名称不会自动加密。点击**进入演示**即可免密查看示例数据。

## Try it offline

Clone the repository and open [preview/index.html](preview/index.html) in a modern browser. Choose **Enter demo**. The file includes all assets and sample data. You can use it without a router, credentials, or a build step.

```sh
git clone https://github.com/Papersboys/openrouter-portal.git
cd openrouter-portal
open preview/index.html  # macOS
```

1. On **Network map**, switch to **Client load**. Select **Office** and open its 12 clients.
2. In **Devices**, search for a name, room, IP address, or MAC address. Select **Moving data** and sort by **Download** to find busy clients.
3. Click **Boost** next to a device. Its row highlights and shows the simulated priority. Click **Undo** to restore its previous limits.
4. Choose **Manage**, select **10 / 5**, then **Review limits → Simulate**. Try pausing and resuming internet access. Reload to clear simulated policies.
5. In **Traffic**, hover, tap, or use the arrow keys on a chart to inspect individual samples.
6. Return to **Network map → Simulate failover**. Fail Ethernet 1 and Ethernet 2 to see the Wi-Fi repeater take over. **Reset simulation** restores the sample links.

Use the pencil beside a room name to edit its label. Orbit saves labels in the current browser when local storage is available. The Deco controller keeps its original names.

[preview/lab.html](preview/lab.html) is a separate experiment for replaying sample incidents and tracing client paths.

## Settings

Open **Settings** in the header. The badge identifies the live router, a private snapshot or sample data. Device list filters and sorting save automatically in the current browser when storage is available. **Reset list defaults** restores **Online** and **Most traffic** without changing room labels, language or router policies.

The latency panel identifies where measurements originate. On the live router you can start or stop internet ping for this session. **Bandwidth and access** shows reported interface limits and links to device controls. **Deco and Wi-Fi** links to mesh management and simulations.

点击顶部的**设置**，查看当前数据来源、延迟测量方式、接口限速和 Deco 节点。设备列表的显示范围和排序方式保存在当前浏览器。**恢复列表默认设置**只重置列表偏好，不会更改房间名称、语言或路由器策略。

## Identifying the main Deco

A gold crown marks the main Deco reported by the controller. Selecting a satellite or editing a room label keeps that designation intact. Orbit groups matching models together on the map. The version beside each model is its hardware revision. Firmware appears on a separate line. Open **Deco → Nodes** and select a unit for the full firmware build and reported parent.

金色皇冠标记控制器上报的主 Deco。地图按型号分组，型号旁的版本号表示硬件版本，固件版本另列。选择其他节点或修改房间名称不会改变主节点。

## Deco outage simulator

On **Network map**, select a node and open **Simulate Deco outage**. Choose a failed node and a destination for its wireless clients. Expand **Moved** and **Disconnected** to see names. Change **Traffic demand** to scale all remaining client rates from 50% to 300%. **Reset simulation** restores baseline demand and clears the outage. Close the dialog to discard the scenario.

The simulator uses a snapshot of assigned online clients. It assumes that dependent nodes lose their backhaul and a main Deco outage isolates the mesh. Wired clients and clients with unknown connection types stay disconnected on affected nodes. Wi-Fi clients move only to a selected connected node outside the affected branch. The numbers show requested traffic assuming the clients can reconnect. The simulator cannot predict coverage, roaming decisions or achievable throughput. It sends no network commands.

在**网络地图**中选择节点，点击**模拟 Deco 离线**。选择接收无线设备的节点，调节流量需求，展开**已转移**和**已断开**查看设备名单。模拟不会更改实际网络设置。

## Speed and latency

**Per-Deco traffic** appears on the network map, Deco cards and device filters. Mint ↓ shows download and lavender ↑ shows upload in Mbps. Each node sums the rates of online clients assigned directly to it. Unassigned devices only contribute to the all-devices total. An asterisk marks an incomplete sum, a dash means no readings, and zero means measured idle. These totals describe client traffic at capture time. Backhaul capacity and peak Wi-Fi link speed are separate measurements.

**各 Deco 节点速率**显示该节点直连在线设备的下载和上传总量（Mbps）。星号表示只有部分设备提供了数据，短横线表示暂无数据，零表示采样时没有流量。

On **Network map**, **Devices** or **Traffic**, hover, tap or focus a chart and use the arrow keys to compare download, upload and latency at the same time. Home and End jump to the first and last samples. Escape returns to the latest readings. The live panel resumes after eight seconds of inactivity.

- **Download and upload** show observed throughput in Mbps across active WAN interfaces. Orbit counts each shared network device once. These readings reflect current usage and do not measure maximum line capacity.
- **Latency** defaults to the elapsed time for the browser’s LuCI board request, including API processing. Choose **Ping 1.1.1.1** to measure internet latency from the router. A root LuCI session sends one fixed ICMP echo per visible five-second poll until you select **Stop ping**, reload, or leave Orbit. No Python service is required. Switching sources clears the previous latency trace.
- **Traffic** shows average latency, jitter (mean absolute change between consecutive valid samples), replies and timeouts. A dash means no reading. Missing measurements and counter resets leave gaps. The offline demo uses synthetic samples and never sends pings.

## What the dashboard measures

| View | Data source | How to read it |
| --- | --- | --- |
| Network map | Optional Deco collector | Lines show logical membership. Open Deco for reported uplink bands and known parents. Client load is each node’s share of all online clients. |
| Deco | Optional Deco collector | Select a unit for its hardware, firmware, connected clients, parent, and reported uplink levels. Wi-Fi shows main, guest, IoT, and MLO networks when available. |
| Devices | Deco snapshot or DHCP leases | Deco reports the serving node, connection band, and observed download and upload converted from KB/s to Mbps. A dash means no reading. DHCP alone provides no proof of association or current speed. |
| Traffic | OpenWrt interface counters | Rates in Mbps come from byte deltas. Missing samples, long polling gaps, and counter resets leave gaps in the chart. |
| VPN | Optional control service | Search saved WireGuard and OpenVPN client profiles. Review supported WireGuard policies and failover. Use Refresh for current readings. |
| Router | LuCI system, network, lease, and optional SQM data | Review link changes, inventory, leases, queues, and system health. The SQM calculator only estimates settings. |

**Network map → Simulate failover** models WAN links only. Orbit chooses the first available link in its display order, starting with `wan`, `secondwan`, `wwan`, and `tethering`. It does not change routes, probe internet reachability, or verify which uplink carried a connection.

## Saved VPNs

Open **VPN → Saved VPNs** to see the Flint’s saved WireGuard and OpenVPN client profiles across groups. Search by profile, group or policy name and filter by protocol. Cards include disabled policies and unused profiles. Empty provider groups are omitted. A policy’s enabled flag does not confirm connectivity.

Select a linked WireGuard policy to inspect it below. Opening a card leaves routing unchanged. OpenVPN and unsupported layouts are view-only. The inventory uses a separate read request, so it remains available even when Orbit cannot edit the policy layout. Only profile and group names, IDs, protocol, policy labels, enabled flags and scope summaries leave the local inventory service. The offline preview uses sample profiles.

在 **VPN → 已保存的 VPN** 查看所有分组的 WireGuard 和 OpenVPN 客户端线路，包括未关联策略的线路。可按协议筛选，或搜索线路、分组和策略名。点击支持的 WireGuard 策略可以查看详情，不会启用连接或切换线路。OpenVPN 目前仅供查看。

## VPN for individual devices

**Devices** shows the enabled VPN policy ID, name and WireGuard profile below each matching device. Search by policy name, ID or profile. While the live device list is visible, Orbit checks for policy changes on each five-second refresh. The dialog keeps the active policy separate from the policy you select for inspection. An enabled rule does not prove traffic is crossing the tunnel.

**设备** 列表会在设备名下显示已启用的 VPN 策略编号、名称和线路。策略与线路同名时只显示一次。可按策略编号、名称或线路搜索。打开其他策略查看时，弹窗仍会标明当前启用的策略。

Open **Devices → VPN** next to an online device. If a dedicated policy already exists, select it and choose **Enable this policy**. Otherwise Orbit opens the new policy form. Choose a saved WireGuard profile, check the suggested name and select **Review policy → Create and enable**. Use **Save disabled policy** to defer activation. The first rule requires one configured WireGuard group and a direct default route in policy mode.

Orbit saves the new rule disabled with the kill switch on, verifies the profile and single-device scope, then checks the device again before enabling the rule. If confirmation fails, refresh the status before retrying. Orbit keeps a verified rule even if activation fails. Only one active policy may cover a device. Disable the old policy before enabling an overlapping one.

When Flint enables a rule, the WireGuard interface name may appear later. Orbit retries status reads with up to three seconds of backoff. It sends each change once. If the interface is still pending, choose **Refresh VPN status** in the device dialog to verify the selected policy and handshake before making further changes. A recent handshake alone cannot confirm the traffic path of an individual phone.

启用策略后，Flint 可能需要几秒才能分配 WireGuard 接口。Orbit 只重试读取状态。若仍提示接口未就绪，点击 **刷新 VPN 状态** 核对所选策略和握手状态，无需再次提交。

When a stopped tunnel has no saved client list, select a saved WireGuard profile for the first device. Orbit verifies the profile and device list before turning on the tunnel. Review the device name, IP, MAC, profile and kill switch before choosing **Enable VPN for this device**. The checkmark shows inclusion in the enabled rule. Confirm handshake and actual traffic separately. When the kill switch is off, traffic may go directly to the internet during a VPN outage.

- Orbit preserves device lists belonging to other inactive policies. Orbit verifies the MAC list before starting the tunnel. Adding another device preserves the active list. Selected devices share the same profile and failover plan.
- **Remove from VPN** restores direct routing for that device. Removing the last device disables the tunnel and keeps its last saved selection. The VPN tab shows the saved scope even when the tunnel is off.
- Live changes require the optional control service with `--vpn-writes`. A new device must have a unique matching online entry with the same MAC and IP on the Flint. If a device uses a rotating private address, check its selection again after the address changes. Orbit declines to replace an active all-device rule or change a disabled direct default route.
- The standalone HTML simulates changes until reset or reload. New policy creation requires a live router with VPN writes enabled.

在 **设备 → VPN** 中选择已有策略并启用。没有专属策略时，会自动打开新建表单。选择线路，点击 **核对策略 → 新建并启用**。Orbit 先检查设备和线路，再启用新策略，默认开启断线保护。也可以选择 **保存并保持停用**。同一设备只能启用一条策略。

## WireGuard failover

Open **VPN** or **Settings → VPN failover**. The left panel shows the last reading. The primary profile cards list saved WireGuard profiles in the current group. Choosing a card only edits the draft. The backup menu lists other eligible profiles when the primary supports failover. In the offline demo, enable the tunnel, pick a different backup profile and choose **Simulate failure**. **Review simulation → Save simulation** keeps the scenario until reset or reload. These actions send no router commands.

**Direct fallback can expose traffic outside the VPN.** Check the kill switch and direct default route before enabling a plan. Orbit displays these settings and leaves them unchanged. Use the [GL.iNet VPN Dashboard](https://docs.gl-inet.com/router/en/4/interface_guide/vpn_dashboard_v4.8/) for changes to routing scope or blocking policy.

The adapter supports one to five WireGuard policies in the same group, each covering all clients or an explicit MAC list, with the default destination and one direct default route. Select a policy before editing. A stopped tunnel may have an unassigned interface. Orbit monitors one failover plan at a time. Orbit declines edits to other configurations. The authenticated control service reads metadata locally. The VPN view receives profile IDs, names, selected client MAC addresses, monitoring eligibility, a configuration digest and status fields. The adapter was tested against live read responses. Saving a disabled device policy was tested on the Flint. Automatic switching was tested with fixtures.

- **Read only** is the default for VPN controls. Start the service described below with `--vpn-writes` to allow reviewed tunnel changes. Use **Review changes → Apply to router**. Switching can interrupt traffic across the network. Refresh after applying and confirm connectivity separately.
- **Automatic failover** requires the `wg` utility and keepalive intervals from 1 to 60 seconds on both profiles. Orbit checks the configured peer every 15 seconds while the service runs. No handshake or a handshake older than 180 seconds starts a 30, 60 or 120 second recovery window. A fresh handshake resets the timer. A telemetry error pauses the monitor. No internet destination is probed by this monitor.
- **After a failure** Orbit requests the backup once and checks the saved selection. This does not prove internet connectivity. Use the original profile as primary and apply again to switch back. Select **Manual only** and apply to disarm. Closing the page leaves monitoring running. Stopping or restarting the service clears the plan. Router profile changes can persist. An expired session requires restarting the service and reviewing the plan again.

在 **VPN** 页面核对当前隧道、主备配置、握手状态、断线保护和默认直连路由。离线版仅模拟切换。实时版需要在控制服务上启用写入权限并确认更改。自动切换只执行一次，需手动切回主配置。服务停止后监测结束。隧道断开时，流量可能绕过 VPN 直接上网。

## Build and test

Run these commands from the repository root with Python 3, a recent Node.js release, and `tar`. The build and tests use local fixtures and require no router credentials.

```sh
python3 luci/build.py
node tests/check.mjs
python3 -m unittest discover -s tests
```

The [builder](luci/build.py) regenerates both HTML previews and writes `work/luci-app-orbit_0.19.0-17_all.ipk`. Edit the sources in [luci/](luci/) and rebuild before committing changes to the previews.

For an additional Lua 5.1 controller test with mocked LuCI and sockets, run `uv run --no-project --with lupa python tests/check_luci.py`.

The JavaScript checks cover login form behavior, package contents, permissions, mocked LuCI polling, counter handling, chart inspection, failover, and device dialogs. The Python tests cover Deco client matching and router policy handling with simulated responses.

The optional [snapshot exporter](luci/standalone.py) and its round-trip test require Python’s `cryptography` package. The exporter encrypts the saved data with AES-256-GCM using a random IV and a key derived with PBKDF2-HMAC-SHA256 (600,000 iterations and a random salt). Use an independently generated random key for each export. Decryption runs locally with Web Crypto.

## Run on the router

The package serves Orbit alongside the stock administration panel. The base dashboard uses an authenticated LuCI session. The two optional Python services run independently on the router.

```mermaid
flowchart LR
    UI[Orbit in the browser] -->|Authenticated requests| LuCI
    LuCI -->|Read status| OpenWrt
    Deco[Deco controller] -->|Client data| Collector[Optional collector]
    Collector --> Snapshot[Local JSON snapshot]
    LuCI -->|Read| Snapshot
    LuCI -->|Optional satellite reboot| Collector
    LuCI -->|Confirmed changes| Controls[Optional control service]
    Controls -->|Local RPC| Flint[GL.iNet client policies]
```

### 1. Install the LuCI panel

Check that the firmware supports local IPK installation, `luci-base`, and `rpcd-mod-luci`. Keep a working route back to the stock administration panel. Avoid forcing dependencies or exposing administration ports to the internet.

For a compatible test router, copy the built IPK to `/tmp` and run the following command in a router terminal.

```sh
opkg install /tmp/luci-app-orbit_0.19.0-17_all.ipk
```

Open the LuCI HTTPS listener at `/orbit/` or sign in to LuCI and open **Status → Orbit**. On the tested firmware, LuCI used port 8443 for HTTPS. Verify the router certificate before entering credentials.

If upgrading from 0.18.0-1, install the current package even if the earlier package appears in `opkg list-installed`. The earlier archive could omit files on first install because the package manager expects parent directories. Check that `/www/orbit/index.html` and `/usr/share/orbit/deco.py` exist after installation.

The panel polls every five seconds while open and keeps up to 61 samples per interface and 30 link transitions in browser memory. If the menu is missing, check LuCI menu registration and rpcd permissions.

Start with the base panel. It can show interface traffic and DHCP leases without either Python service. Installation does not start the services or install their Python dependencies.

### 2. Add Deco associations and client speeds

#### Live Deco controls

Use one collector at a time. The IPK includes the [Deco service](collector/deco_service.py) and its [OpenWrt startup script](luci/orbit-deco.init). It needs Python 3.11+, `tplink-deco-api==1.2.2` and compatible `cryptography` wheels. On firmware with these available to `/usr/bin/python3`, configure the service directly. On the tested Flint 2, the firmware feed only supplied Python 3.9, so the service used a separate ARM64 runtime in `/opt/orbit-deco`. The IPK excludes that runtime.

1. Verify the main Deco's LAN address and TLS certificate. Create a root-only `/opt/orbit-deco` directory on the router and place its verified PEM certificate in `controller.pem` there.
2. In the same directory create a private `controller.conf` with one line containing the main Deco's IPv4 address and the LAN subnet separated by a space. Append the word `reboot` only to allow reviewed satellite restarts. Keep passwords out of this file.
3. Start the service with `/etc/init.d/orbit-deco enable` and `/etc/init.d/orbit-deco start`. After changing the configuration use `/etc/init.d/orbit-deco restart`.
4. Open Orbit through LuCI HTTPS and choose **Deco → Connect Deco**. Enter the Deco owner password. The service uses an in-memory session shared by the router's LuCI administrators. Signing out of LuCI leaves the collector running. Reconnect after a router or service restart or an expired session.

For the tested ARM64 setup, the isolated runtime used CPython 3.12.16 for Linux aarch64 musl from `uv python install`, the SDK and `cryptography==46.0.7` installed into its site-packages, and a private musl loader from Alpine 3.23. The startup script runs `/opt/orbit-deco/loader /opt/orbit-deco/bin/python3.12` when that loader is present. Keep these files private to Orbit. Leave the system loader and OpenWrt packages unchanged.

#### Alternative collectors


The [collector](collector/deco.py) targets Python 3.11+, [tplink-deco-api 1.2.2](https://github.com/roquerodrigo/tplink-deco-api), and `cryptography`. Verify availability on the router. Substitute the main Deco’s private IPv4 address and a verified copy of its leaf certificate in PEM format.

```sh
python3 /usr/share/orbit/deco.py MAIN_DECO_IP --certificate /path/to/verified-deco.pem --repeat
```

On firmware with only Python 3.9 in the package feed, run the collector on a trusted LAN computer with the required dependencies instead. The following example sends a single capture to the router over SSH. Set `ROUTER` to the verified LAN hostname or IP address. The snapshot lives in memory on the router and disappears on reboot. Repeat the capture to refresh it.

```sh
(
    set -eu
    umask 077
    tmpdir=$(mktemp -d)
    trap 'rm -f "$tmpdir/mesh.json" && rmdir "$tmpdir"' EXIT
    python3 collector/deco.py MAIN_DECO_IP --certificate /path/to/verified-deco.pem --output "$tmpdir/mesh.json"
    ssh "root@${ROUTER:?Set ROUTER first}" 'set -e
        umask 077
        tmp=$(mktemp /tmp/orbit-data.XXXXXX)
        cat > "$tmp"
        mv "$tmp" /tmp/orbit-clients.json' < "$tmpdir/mesh.json"
)
```

Enter the Deco owner password at the prompt. Omit `--repeat` for a single capture. Each successful sweep replaces `/tmp/orbit-clients.json` atomically. Repeat mode waits 60 seconds between sweeps.

For optional **LAN latency**, append `--ping-lan 192.168.1.0/24` to the collector command, substituting your own private IPv4 subnet. This requires the system `ping` utility. Each sweep sends one echo to each unique online client address in that subnet, with up to four probes running at once. The dashboard shows the round trip from the collector to the device. Measuring internet latency from a device itself requires a measurement on that device.

Click **LAN latency** to sort slowest first. **No reply** means the probe timed out. A device can ignore ping while remaining online. **No IP** means Deco did not provide an address. A dash indicates an unavailable reading. Device rates show traffic at capture time. Bars compare speed within the visible list and latency on a 0–100 ms scale. LAN colors change at 10 and 50 ms. Internet latency badges change at 50 and 100 ms. These thresholds are visual guides.

在**设备**页面，顶部显示外网总流量和延迟。点击**局域网延迟**可按延迟排序。每行的延迟是采集端到设备的往返时间。设备不响应 Ping 时仍可能在线。

Compare a known device with the Deco app. Orbit assigns a client only when exactly one node reports its MAC online. A roaming client can appear on multiple nodes during a sweep. **Last known** means the snapshot is more than three minutes old.

### 3. Manage Decos

**Deco → Refresh now** requests a full reading. The next automatic sweep starts 60 seconds after the previous one finishes. A busy controller can take over a minute to answer for all nodes. Use the capture time to judge freshness. **Ping node** measures the router's round trip to the selected Deco. **Start client ping** adds LAN latency measurements for eligible online clients on subsequent sweeps. **Disconnect** clears the shared snapshot and ends updates without switching off Wi-Fi.

打开 **Deco → 连接 Deco**，输入主节点的管理员密码。连接成功后，点击**立即刷新**可更新所有节点。选择节点后点击**测试节点延迟**，或点击**启动设备延迟检测**查看客户端的局域网延迟。**断开连接**会清除快照并停止所有管理员的数据更新，Wi-Fi 保持开启。路由器重启后需要重新连接。

![Offline Deco controls with a selected satellite, parent, firmware, uplink, client rates and simulated ping](docs/screenshots/deco.png)

Choose **Network map → Manage Deco** or open **Deco** from the top navigation. Click a node to inspect it, then use **View clients** to filter Devices. Signal levels are controller values. Orbit matches reported parent IDs within this mesh and leaves unknown parents unassigned. Main Deco CPU and memory readings apply only to the controller.

**Wi-Fi** starts with network names hidden. The local snapshot includes SSIDs, device names, addresses, and firmware information. Keep it private. The collector discards wireless passwords. **Maintenance → Download diagnostics** saves a smaller JSON report with numbered units, firmware, client counts, signal, and channel information. It omits client records, SSIDs, room labels, IPs, and MACs. Review the file before sharing.

Use **Open Deco portal** for firmware upgrades, time settings, and raw system logs. This opens TP-Link’s local owner interface in a new tab. Sign in separately. Wireless configuration changes stay in the Deco app.

**Optional satellite reboot.** The collector is read-only by default. For the managed service, opt in with the `reboot` setting above. For the standalone collector, use both `--repeat` and `--enable-reboot`. A root LuCI session can then use **Deco → Nodes → Manage unit → Review reboot**. Check the target MAC, IP and listed clients before confirming. Connected clients may lose access. Unreported dependencies can affect other units too.

The collector rechecks the target and attached clients. It rejects a main unit, a known parent, an expired or changed snapshot, or a satellite reporting the administrator’s IPv4 address among its clients. It sends one request and enforces a three-minute cooldown. An accepted request does not confirm a successful restart. Check subsequent readings in Deco. Hardware reboots have only been tested with a mock controller. The offline dashboard always simulates them.

### 4. Enable optional client controls

The [control service](collector/controls.py) runs separately from [Deco](#2-add-deco-associations-and-client-speeds). A working mesh map alone does not enable device controls. The [OpenWrt startup script](luci/orbit-control.init) uses the isolated Python runtime described above or a system Python 3 installation with the standard library. On the tested Flint 2 it uses [GL.iNet’s on-router RPC interface](https://forum.gl-inet.com/t/i-need-to-log-and-save-to-nas-the-user-traffic-on-my-x3000/56867) on loopback. It stores no administrator password and opens no network listener.

Run the following as root on the Flint to enable client management now and after reboot. VPN settings remain read-only by default.

```sh
/etc/init.d/orbit-control enable
/etc/init.d/orbit-control start
/etc/init.d/orbit-control status
```

**If Orbit shows “Controls unavailable” or “控制不可用”**, check that the service is running and `/tmp/orbit-control/service.sock` exists. If needed, run `/etc/init.d/orbit-control restart`, allow a few seconds for startup, then reopen **Devices → Manage** or **Devices → VPN** over HTTPS. The [LuCI endpoint](luci/controller.lua) verifies the root session and request token and sends requests over a private Unix socket. A working service still requires compatible GL.iNet firmware.

**Optional VPN changes.** To allow root administrators to apply reviewed VPN changes, create the opt-in file after the service has created its private directory.

```sh
touch /etc/orbit/vpn-writes
/etc/init.d/orbit-control restart
```

The startup script adds `--vpn-writes` only when that file exists. This makes the controls available without starting a tunnel or changing the device list. To restore read-only VPN access, remove `/etc/orbit/vpn-writes` and restart the service. A restart clears any active Orbit failover plan.

如提示“控制不可用”，请检查 Flint 上的 `orbit-control` 服务。通过 HTTPS 登录后，选择 **设备 → 管理** 查看限速和上网权限，或选择 **设备 → VPN** 核对设备、配置和断线保护。只有确认启用后才会改变 VPN 规则。

**Interactive alternative.** Stop the managed service before running `python3 /usr/share/orbit/controls.py` in a root terminal. This mode requires `passlib` and prompts for the Flint admin password. Restart it if its local session expires.

- **Set limits** under **Devices → Manage**. Rates are in Mbps. Leave one direction blank for unlimited speed or choose **Clear limits** to remove both caps. New limits require network acceleration to be off.
- **Pause internet** adds the device MAC to the existing blocklist. The device may stay connected to Wi-Fi. Use **All devices → Manage → Resume internet** to restore access.
- **Verify the target** by MAC and IP before confirming. New restrictions require a separate, identifiable online client and blocklist mode. Orbit leaves global settings unchanged. Policy readback checks the saved configuration. Test actual throughput separately.

### 5. Boost one device

In **Devices**, click **Boost** on an online client with priority support or **Lift cap** to remove a speed limit. The action runs immediately. Click **Undo** on that row or **Undo boost** above the list, even if a search hides the client. One device can be boosted at a time.

| Setup | What Boost does |
| --- | --- |
| Offline preview | Simulates priority and removes simulated limits until Undo or reload. |
| Standard Orbit control service | Shows **Unlimited** for verified uncapped clients and **Lift cap** for capped clients. Orbit rechecks the policy on click. |
| Control service with LAN CAKE priority | Adds a higher traffic class for the selected MAC in both directions and lifts its existing cap. |

The visible device table refreshes Boost status about every 30 seconds. If a read fails, Orbit retries after about 10 seconds or when you choose **Retry**. It never retries a policy change automatically. A status response includes cap flags for up to 128 online clients to stay within the LuCI reply limit. Use **Manage** to check any device whose cap is unknown.

“**不限速**”表示这台设备当前没有可解除的限速。只有启用了兼容的局域网优先队列，才可以为未限速设备优先分配带宽。读取状态失败时，页面会自动重试，也可以点击“**重试**”。

For optional priority, the router must already have two compatible **LAN-side** root CAKE queues in `diffserv4` mode, one on the LAN interface and one on its ingress IFB. Verify the interface names and that client MAC addresses are visible there. A WAN-only shaper cannot be used for this mode. The example below assumes `br-lan` and `ifb4br-lan`. Run this instead of the standard control service command only if those are the configured queues.

```sh
python3 /usr/share/orbit/controls.py --boost-queues br-lan ifb4br-lan
```

This experimental integration requires `tc` with `flower` and `skbedit`. It reserves filter preference 44501 on those queues, matches the client MAC and selects CAKE class 3. Orbit checks for conflicts and reads back the filters. It does not create queues, change multi-WAN routing, or disable acceleration. Priority can help during congestion. It cannot increase the ISP's capacity. See [OpenWrt SQM setup](https://openwrt.org/docs/guide-user/network/traffic-shaping/sqm-details) and [CAKE traffic classification](https://man7.org/linux/man-pages/man8/tc-cake.8.html).

Boost requires a verified online client separate from the admin device, with internet access, matching IP and MAC, and network acceleration off. The service saves a private recovery record in `/etc/orbit/boost.json` before making changes. Undo restores the original caps unless a newer policy exists. Router reboot clears the kernel filters. Use Undo to finish restoring caps after a reboot or interrupted operation. If the device has changed IP or is offline, verify the original limits in GL.iNet Clients. Router enforcement and throughput changes have only been exercised with simulated responses.

### Stop or remove Orbit

**Router policies can outlast Orbit.** Undo any active boost, resume blocked clients and clear unwanted limits before stopping the control service. If a client disappears, check the stock GL.iNet **Clients → Access Control → Blocklist**.

For managed device controls, run `/etc/init.d/orbit-control stop` and `/etc/init.d/orbit-control disable`. Remove the optional `/etc/orbit/vpn-writes` flag if present. For the mesh service, choose **Deco → Disconnect**, then run `/etc/init.d/orbit-deco stop` and `/etc/init.d/orbit-deco disable`. The private runtime and controller configuration under `/opt/orbit-deco` are separate from the IPK. Stop any foreground services with Ctrl+C. Remove the package with `opkg remove luci-app-orbit`. Delete `/tmp/orbit-clients.json` separately when retiring the collector. Keep snapshots, certificates, and credentials out of Git.

## Integration references

- [TP-Link’s Deco web management guide](https://community.tp-link.com/en/home/kb/detail/412520) describes the owner portal tools.
- [Home Assistant Deco integration](https://github.com/amosyuen/ha-tplink-deco/blob/main/custom_components/tplink_deco/api.py) documents the local API request format for targeted reboots.

## Design references

The incident lab draws on [NetAlertX’s network tree](https://docs.netalertx.com/NETWORK_TREE/), [Uptime Kuma’s heartbeat bar](https://github.com/louislam/uptime-kuma/blob/master/src/components/HeartbeatBar.vue), and [OpenWISP monitoring](https://openwisp.io/docs/dev/monitoring/user/intro.html). Orbit runs independently of these projects.
