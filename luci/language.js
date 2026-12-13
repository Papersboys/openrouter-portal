// Only rendered labels are localized. Control payloads and device identifiers stay unchanged.
const orbitChinese=new Map(Object.entries({
    'Internet traffic':'互联网流量','Throughput':'实际吞吐量','Not a speed test':'非宽带测速','LuCI response':'LuCI 响应',
    'Low latency':'低延迟','Moderate latency':'中等延迟','High latency':'高延迟','Local response only':'仅本地响应','No ping reply':'Ping 无响应',
    'LAN latency':'局域网延迟','LAN latency unavailable':'暂无局域网延迟数据','Simulated LAN ping':'模拟局域网延迟',
    'LAN ping · Mac → device':'局域网延迟 · Mac → 设备','LAN ping · Collector → device':'局域网延迟 · 采集端 → 设备','No reply':'无响应','No IP':'无 IP 地址',
    'LAN latency measures the local path to each device. A device may ignore ping. A dash means no reading. Zero means idle.':'局域网延迟指采集端到各设备的往返时间。设备可能不响应 Ping。短横线表示暂无数据，速率为零表示空闲。',
    'Client traffic':'客户端流量','* Partial data':'* 部分数据',
    'Simulate Deco outage':'模拟 Deco 离线','Failed Deco':'离线节点','No outage':'全部正常','Move Wi-Fi clients to':'将无线设备移至','Keep disconnected':'保持断开',
    'Traffic demand':'流量需求','Moved':'已转移','Disconnected':'已断开','Before':'模拟前',
    'Assumes no alternate backhaul. Only Wi-Fi clients can move. Coverage and capacity are unknown. Rates show demand at the selected load.':'假设没有备用回程链路。仅无线设备可转移，覆盖范围和可用带宽未知。速率表示所选负载下的流量需求。',
    'This is the round trip to each device on your home network. A device can ignore ping and still be online.':'这是家庭网络内到各设备的往返时间。即使设备不响应 Ping，也可能仍然在线。',
    'Smart Queue Management (SQM) limits traffic on a network interface. For one device, open Devices and choose Manage to set limits or pause internet access.':'智能队列管理（SQM）用于限制整个网络接口的流量。如需为单台设备限速或暂停上网，请在“设备”页面选择“管理”。',
    'No interface limits reported.':'未检测到接口限速配置。',
    'Lock snapshot':'锁定快照','Exit demo':'退出演示','Open LuCI':'打开 LuCI','Sign out':'退出登录',
    'Settings':'设置','Live router':'实时路由器','Device list defaults':'设备列表默认设置','Show':'显示范围','Sort by':'排序方式',
    'Router readings refresh every five seconds. Device actions can change your network.':'每 5 秒刷新一次路由器数据。设备操作可能更改实际网络。',
    'Offline preview. Device controls and failover are simulated.':'离线预览。设备控制和故障切换均为模拟操作。',
    'Applies when you open Devices. Selecting a room shows its online devices.':'打开设备页面时生效。选择房间时仅显示该房间的在线设备。',
    'Changes save in this browser':'自动保存在此浏览器中','Reset list defaults':'恢复列表默认设置','Latency measurements':'延迟测量',
    'Ping sends one request every five seconds while visible. Reloading stops it. Local response includes LuCI processing time.':'开启 Ping 后，页面可见时每 5 秒发送一次请求，重新加载后停止。本地响应时间包含 LuCI 处理时间。',
    'Recorded once per sample. Open the live router dashboard to start a new ping.':'每个样本记录一次。请在路由器实时面板启动新的 Ping 测量。',
    'The demo uses sample readings and sends no pings.':'演示使用示例数据，不会发送 Ping 请求。',
    'View traffic':'查看流量','Bandwidth and access':'带宽和上网权限',
    'Boost can remove limits immediately. Priority requires LAN CAKE queues and the Orbit service.':'加速可立即解除限速。优先分配带宽需要局域网 CAKE 队列和 Orbit 服务。',
    'The bandwidth calculator only previews limits.':'带宽计算器仅预览限速结果。','Review SQM':'查看 SQM','Deco and Wi-Fi':'Deco 和无线网络',
    'Test an outage or change traffic demand without changing network settings.':'模拟节点离线或调整流量需求，不会更改网络设置。',
    '100% uses captured traffic. 200% doubles demand for every connected device.':'100% 使用采样流量。200% 将每台已连接设备的流量需求加倍。',
    'Choose a failed Deco to try moving clients.':'选择一个离线节点后，即可模拟转移设备。',
    'A main Deco outage isolates the entire mesh in this simulation.':'在此模拟中，主 Deco 离线会导致整个 Mesh 网络断开。',
    'No connected Deco remains outside the affected branch.':'受影响的分支之外没有可用的在线节点。',
    'Choose a backup for wireless devices. Wired devices stay disconnected.':'为无线设备选择备用节点。有线设备将保持断开。',
    '1 device':'1 台设备','Device VPN':'设备 VPN','Device scope':'设备范围','Saved device list':'已保存的设备列表','Choose devices':'选择设备',
    'Another policy is being monitored. Stop its failover plan before editing.':'另一条策略正在监测中。请先停用该策略的自动故障切换。',
    'Saved but disabled':'已保存，未启用','Enable this policy':'启用此策略',
    'Select the saved policy or create a new one for a different profile.':'请选择已有策略，或为另一条线路新建策略。',
    'Enabling this policy routes only this device through the selected profile.':'启用后，只有这台设备会使用这条 VPN 线路。',
    'Saved VPNs':'已保存的 VPN','All VPNs':'全部线路','Search profile, group or policy':'搜索线路、分组或策略',
    'No linked policy':'未关联策略','No matching VPNs.':'没有匹配的 VPN 线路。','Custom scope':'自定义范围',
    'No saved VPN profiles.':'暂无已保存的 VPN 线路。','Check saved VPN profiles.':'请检查已保存的 VPN 配置。',
    'Active VPN policy':'已启用的 VPN 策略','VPN policy':'VPN 策略','New VPN policy':'新建策略','Policy name':'策略名称','Review policy':'核对策略',
    'Create and enable':'新建并启用','Policy created and enabled.':'已新建并启用策略。',
    'Only this device will use the new policy. The kill switch blocks direct access if the VPN fails.':'新策略仅用于这台设备。VPN 断开时，断线保护会阻止设备直连上网。',
    'No VPN policies yet. Choose a device to create the first policy.':'暂无 VPN 策略，请选择设备新建第一条策略。',
    'Policy saved. Activation unconfirmed. Refresh VPN status before retrying.':'策略已保存，尚未确认是否启用。请先刷新 VPN 状态。',
    'Save disabled policy':'保存并保持停用','Policy saved and verified. VPN remains off for this policy.':'策略已保存并核实，当前保持停用。','View policy':'查看策略',
    'Cannot create this policy. Check the profile, route and policy limit.':'无法新建策略，请检查线路、默认路由及策略数量上限。',
    'Use a short policy name with letters, numbers, spaces, dots, underscores or hyphens.':'请使用简短的策略名，可包含中文、字母、数字、空格、点、下划线或连字符。',
    'A policy with this name or device and profile already exists.':'策略名称重复，或该设备与线路的组合已存在。',
    'Creation unconfirmed. Refresh the policy list before retrying.':'无法确认是否保存成功，请刷新并检查策略列表后再操作。',
    'This policy has a different saved device list. Create a new policy instead.':'这条策略已保存其他设备，请新建策略。',
    'Another active policy already covers this device. Check VPN policies first.':'已有其他生效的策略覆盖这台设备，请先检查 VPN 策略。',
    'VPN profile':'VPN 线路','Failover eligible':'支持故障切换',
    'All devices on this tunnel share one profile.':'这条隧道上的所有设备共用同一条 VPN 线路。',
    'VPN rule':'VPN 规则','Included':'已加入 VPN 规则','Not included':'未加入 VPN 规则','Remove from VPN':'移出 VPN','Enable VPN for this device':'为此设备启用 VPN',
    'Check the device list in the GL.iNet VPN Dashboard.':'请检查 GL.iNet VPN 面板中的设备列表。',
    'Review the active network-wide policy in GL.iNet first.':'请先在 GL.iNet 中检查现有的全网路由策略。',
    'Verify this online device and its address in GL.iNet.':'请在 GL.iNet 中确认设备在线且地址一致。',
    'This is the last device. The tunnel will turn off and keep its saved device list.':'这是最后一台设备。隧道将关闭并保留已保存的设备列表。',
    'This device will return to the direct route. Other VPN devices stay selected.':'此设备将恢复直连。其他 VPN 设备保持不变。',
    'This device will join the current VPN group. Existing devices stay selected.':'此设备将加入当前 VPN 组。其他设备保持不变。',
    'This replaces the inactive rule’s device selection and starts the tunnel for this device only.':'这将替换未启用规则的设备列表，并仅为此设备启动隧道。',
    'VPN failover':'VPN 故障切换','Review WireGuard profiles, tunnel status and fallback behavior.':'查看 WireGuard 配置、隧道状态和故障切换方式。',
    'Waiting for a WireGuard interface. Refresh status before making another change.':'WireGuard 接口尚未就绪。请先刷新 VPN 状态，确认后再操作。',
    'Waiting for the router to confirm the policy…':'正在等待路由器确认策略…','Refresh VPN status':'刷新 VPN 状态',
    'Checking VPN configuration…':'正在读取 VPN 配置…','VPN data unavailable':'暂无 VPN 数据','Refresh':'刷新',
    'Check the VPN service and GL.iNet dashboard before retrying.':'请先检查 VPN 服务和 GL.iNet 管理面板再重试。',
    'Readings update when you refresh.':'点击刷新可获取最新状态。','Configuration read back. Check handshake status.':'已回读配置，请检查握手状态。',
    'Tunnel':'隧道','Selected profile':'已选配置','Handshake':'握手状态','Automatic failover':'自动故障切换','Backup':'备用配置','Recovery window':'恢复等待时间',
    'VPN kill switch':'VPN 断线保护','Direct default route':'默认直连路由','Manual only':'仅手动切换','Monitoring primary':'正在监测主配置','Monitoring paused':'监测已暂停',
    'Waiting for recovery':'等待恢复','Switch unconfirmed':'切换尚未确认','Backup selected. Check handshake.':'已选择备用配置，请检查握手。',
    'No handshake':'尚未握手','Recent handshake':'近期握手成功','Stale handshake':'握手已超时','Configuration changed. Review again.':'配置已变更，请重新核对。',
    'Traffic may use the internet directly when the tunnel is down.':'隧道断开时，流量可能绕过 VPN 直接访问互联网。',
    'Check fallback and blocking rules in the GL.iNet VPN Dashboard.':'请在 GL.iNet VPN 面板中查看回退和阻断规则。',
    'Configure failover':'配置故障切换','WireGuard tunnel':'WireGuard 隧道','Primary profile':'主配置','Backup profile':'备用配置',
    'Orbit checks every 15 seconds. A missing handshake or one older than 180 seconds starts the recovery window.':'Orbit 每 15 秒检查一次。没有握手记录或上次握手已超过 180 秒时，开始等待恢复。',
    'One switch only. Return to the primary manually. Monitoring ends when the service stops.':'仅自动切换一次。恢复主配置需要手动操作。服务停止后监测结束。',
    'Simulate failure':'模拟故障','Review changes':'核对更改','Review simulation':'核对模拟配置',
    'Read only. Start the control service with --vpn-writes to allow changes.':'当前为只读模式。启动控制服务时添加 --vpn-writes 参数才能更改配置。',
    'Enable the tunnel in this draft to choose a backup.':'先在草稿中启用隧道，再选择备用配置。',
    'No automatic switch. Select a different saved profile for failover.':'当前仅手动切换。请选择另一份已保存的配置作为备用。',
    'The backup must have keepalive enabled. A handshake does not test internet access.':'备用配置必须启用持续保活。握手成功无法确认互联网是否可用。',
    'Simulated primary failure':'模拟主配置故障','After the recovery window, Orbit requests the backup profile. Connection is not guaranteed.':'等待期结束后，Orbit 将尝试切换到备用配置。连接可能失败。',
    'No backup selected. The tunnel stays on the failed profile.':'未选择备用配置。隧道将继续使用出现故障的配置。',
    'Changing this tunnel can interrupt connections for all devices. Existing routing and kill switch settings stay in place.':'更改隧道可能导致所有设备断网。现有路由和断线保护设置保持不变。',
    'Apply to router':'应用到路由器','Save simulation':'保存模拟配置','Requires one WireGuard rule and one default route.':'需要一条 WireGuard 规则和一条默认路由。',
    'Unsupported policy. Review the GL.iNet VPN Dashboard.':'暂不支持该策略，请查看 GL.iNet VPN 面板。','Check saved WireGuard profiles.':'请检查已保存的 WireGuard 配置。',
    'Change unconfirmed. Check the GL.iNet VPN Dashboard.':'更改尚未确认，请检查 GL.iNet VPN 面板。',
    'VPN changes unavailable or outdated. Refresh first.':'无法更改 VPN 或当前数据已过期，请先刷新。','Choose distinct profiles with keepalive enabled.':'请选择两份不同且启用了持续保活的配置。',
    'Network map':'网络地图','Devices':'设备','Traffic':'流量','Router':'路由器','Primary':'主导航',
    'Sample data':'示例数据','Offline':'离线','WAN snapshot':'外网快照','Router snapshot':'路由器快照',
    'Private snapshot':'本地快照','Snapshot':'快照','Last known':'上次记录','All devices':'所有设备',
    'Simulate failover':'模拟故障切换','Exit simulation':'退出模拟','Failover simulation':'故障切换模拟',
    'Reset simulation':'重置模拟','Toggle a link to simulate failure in priority order. No routing changes are sent.':'按优先级切换线路以模拟故障。实际路由不会改变。',
    'Simulated active':'模拟使用中','Fail':'模拟故障','Standby':'备用','Failed':'已断开','Restore':'恢复',
    'Link down':'线路断开','Simulated route':'模拟线路','No available simulated route':'没有可用的模拟线路',
    'Ethernet 1':'有线网络 1','Ethernet 2':'有线网络 2','Wi-Fi repeater':'无线中继','Tethering':'USB 网络共享',
    'Mesh topology':'Mesh 拓扑','Nodes':'节点','Client load':'客户端分布','Gateway':'网关','Logical map':'逻辑拓扑',
    'See Deco for reported uplinks':'在 Deco 中查看上行链路','Edit room label':'编辑房间名称','Room label':'房间名称',
    'Save label':'保存名称','Cancel':'取消','Reset':'重置','Manage Deco':'管理 Deco','Main Deco':'主 Deco',
    'Choose a unique room name.':'房间名称已存在，请换一个。','Saved in this browser.':'已保存在当前浏览器中。',
    'Session only':'仅本次会话有效','Storage unavailable.':'浏览器存储不可用。','Deco feed unavailable':'暂无 Deco 数据',
    'Waiting for Deco data':'正在等待 Deco 数据','Start the Deco collector to display room assignments and client load.':'启动 Deco 采集器后即可查看房间和客户端分布。',
    'Browse DHCP candidates':'查看 DHCP 候选设备','Interface traffic':'接口流量','Hover or tap to inspect':'悬停或轻触查看详情',
    '● Up':'● 已连接','○ Down':'○ 已断开','Up':'已连接','Down':'已断开','Waiting for samples':'等待采样',
    'Interface data unavailable.':'暂无接口数据。','Download':'下载','Upload':'上传','Latency':'延迟','Latest':'最新',
    'Network performance':'网络性能','First sample':'首次采样','All WANs':'所有外网线路','Sample ping':'模拟延迟',
    'Browser':'浏览器','Ping timed out':'请求超时','No latency sample':'暂无延迟数据','Latency unavailable':'暂无延迟数据',
    'Ping 1.1.1.1':'测试 1.1.1.1 延迟','Stop ping':'停止测试','Waiting for next sample…':'等待下一次采样…',
    'Recent interface traffic':'近期接口流量','Receive and transmit rates':'接收和发送速率','Receive':'接收','Transmit':'发送',
    'Interface uptime':'接口运行时间','Protocol':'协议','Network':'网络','IPv4':'IPv4','DNS':'DNS',
    'Deco timed out. Retrying in 60 seconds.':'Deco 响应超时，将在 60 秒后重试。',
    'Connecting to Deco…':'正在连接 Deco…','Reading mesh…':'正在更新组网数据…','Live mesh':'已连接 Deco','Deco disconnected':'Deco 未连接',
    'Connection lost. Check the controller and reconnect.':'连接失败，请检查主节点并重新连接。','Offline preview':'离线预览',
    'Use HTTPS for Deco controls.':'请通过 HTTPS 使用 Deco 控制功能。','Deco service unavailable.':'Deco 服务不可用。','Checking connection…':'正在检查连接…',
    'Refresh now':'立即刷新','Stop client ping':'停止设备延迟检测','Start client ping':'启动设备延迟检测','Disconnect':'断开连接',
    'Connect Deco':'连接 Deco','Check again':'重新检查','Updates 60 seconds after each reading.':'每次读取完成后 60 秒自动更新。',
    'Disconnect Deco?':'断开 Deco 连接？','Use the main Deco owner password. Reconnect after a router restart.':'请输入主 Deco 的管理员密码。路由器重启后需要重新连接。',
    'Deco password':'Deco 密码','This stops updates for everyone and clears the mesh snapshot. Wi-Fi stays on.':'所有用户的实时更新都将停止，组网快照将被清除。无线网络保持开启。',
    'Connect':'连接','Testing…':'正在测试…','Ping node':'测试节点延迟','Simulate ping':'模拟延迟测试','Satellite reboot…':'重启子节点…',
    'Connect to see nodes, Wi-Fi bands and device assignments.':'连接后即可查看节点、无线频段和设备归属。',
    'Satellite reboot is disabled on the router.':'路由器未启用子节点重启功能。','Wait for a fresh Deco reading.':'请等待 Deco 数据更新。',
    'Deco is busy. Wait for the current refresh.':'Deco 正忙，请等待本次刷新完成。','Connect the main Deco first.':'请先连接主 Deco。',
    'Check the Deco connection and password.':'请检查 Deco 连接和密码。','Node outside the configured LAN.':'节点不在指定的局域网内。',
    'Deco service unavailable. Check the connection before retrying.':'Deco 服务不可用。请检查连接后重试。',
    'Deco management':'Deco 管理','Connected units':'已连接节点','Operating mode':'工作模式','Access point':'接入点',
    'Main Deco CPU':'主 Deco CPU','Main Deco memory':'主 Deco 内存','Maintenance':'维护','Deco tools':'Deco 工具',
    '● Connected':'● 已连接','disconnected':'已断开','Main':'主节点','Role':'角色','Satellite':'子节点',
    'Model / hardware':'型号 / 硬件版本','Firmware':'固件版本','IP address':'IP 地址','MAC address':'MAC 地址',
    'Internet':'互联网','online':'在线','offline':'离线','Parent':'上级节点','Unreported':'未上报','Uplink':'上行链路',
    'Client download':'客户端下载','Client upload':'客户端上传','Manage unit':'管理节点','Wireless networks':'无线网络',
    'Show network names':'显示网络名称','Hide network names':'隐藏网络名称','Guest':'访客','Guest network':'访客网络',
    'Multi-Link Operation':'多链路操作','IoT network':'物联网网络','Channel unavailable':'暂无信道数据',
    'No wireless settings reported by this controller.':'控制器未上报无线设置。','Name unavailable':'暂无名称',
    'Use the Deco app to change wireless settings. Orbit never saves Wi-Fi passwords.':'请在 Deco 应用中更改无线设置。Orbit 不保存 Wi-Fi 密码。',
    'On':'已开启','Off':'已关闭','Unknown':'未知','Controller tools':'控制器工具','Internet link':'外网连接',
    'plugged':'已接入','unplugged':'未接入','Deco clock':'Deco 时间','Log categories':'日志类别','Download diagnostics':'下载诊断报告',
    'Includes firmware, signal, client counts and channels. Omits names and addresses.':'包含固件、信号、客户端数量和信道，不含名称和地址。',
    'For firmware upgrades, time settings or a system log export, open':'如需升级固件、设置时间或导出系统日志，请在 TP-Link 管理页面打开',
    'Advanced → System':'高级 → 系统','in the TP-Link portal. Owner sign-in may be required.':'。可能需要使用所有者账号登录。',
    'Open Deco portal':'打开 Deco 管理页面','Change unit':'切换节点','Model':'型号','Review reboot':'核对重启信息',
    'Simulate reboot':'模拟重启','Confirm simulation':'确认模拟','Reboot this satellite':'重启此子节点',
    'Select a satellite. The main Deco stays online.':'请选择子节点。主 Deco 将保持在线。',
    'This satellite has no verified connection.':'无法确认该子节点的连接状态。',
    'Another Deco links through this unit. Review its downstream devices in TP-Link.':'其他 Deco 通过此节点连接，请先在 TP-Link 中查看下游设备。',
    'Reboot is disabled. The collector requires --repeat --enable-reboot.':'重启未启用。请使用 --repeat --enable-reboot 启动采集器。',
    'No Deco data yet. Start the collector to read node status, Wi-Fi bands and client associations.':'暂无 Deco 数据。启动采集器即可查看节点状态、Wi-Fi 频段和设备连接情况。',
    'Snapshot changed. Review again.':'快照已更新，请重新核对。','Simulation only. No command will be sent.':'仅模拟，不会发送命令。',
    'Check the MAC above. Firmware support is experimental.':'请核对上方的 MAC 地址。固件支持仍处于试验阶段。',
    'Reviewing satellite…':'正在核对子节点…','Request accepted. Check the next readings for reconnection.':'请求已接受，请等待数据更新并确认节点重新连接。',
    'Check Deco status before retrying.':'请先检查 Deco 状态再重试。',
    'All nodes':'全部节点','Online devices':'在线设备','Simulated devices':'模拟设备','DHCP only':'仅 DHCP','Search devices':'搜索设备',
    'Search device, room, IP, MAC or VPN policy':'搜索设备、房间、IP、MAC 或 VPN 策略',
    'Search device, room, IP or MAC':'搜索设备、房间、IP 或 MAC 地址','Device status':'设备状态','Order devices':'设备排序',
    'Online':'在线','Moving data':'正在传输','Most traffic':'流量最高','Device name':'设备名称','Mesh node':'Mesh 节点',
    'Connection':'连接方式','Measured traffic at capture':'采样时的实际速率','Device':'设备','Controls':'操作',
    'Boost':'加速','Undo':'撤销','Undo boost':'撤销加速','Manage':'管理','Limits…':'限速…','Resume…':'恢复…',
    'Unconfirmed':'未确认','Multiple reports':'多个节点上报','Wired':'有线','unknown':'未知','No matching devices.':'未找到匹配设备。',
    'Node and traffic readings are collected sequentially. A dash means no reading. Zero means no traffic reported at that moment.':'节点和流量依次采集。短横线表示暂无读数，零表示采样时没有流量。',
    'Only DHCP leases are available. Connect the Deco collector for mesh nodes and per-device rates.':'目前仅有 DHCP 租约。连接 Deco 采集器后可查看所属节点和单台设备的速率。',
    'Simulation':'模拟','Simulated':'模拟','Priority enabled':'已优先分配带宽','Limits lifted':'已解除限速','Checking boost…':'正在检查加速状态…',
    'Check boost status':'请检查加速状态','Boost gives one device priority and lifts its speed limits until you undo it.':'加速会优先为一台设备分配带宽并解除限速，直到你撤销为止。',
    'Boost can lift existing caps. Device priority is off.':'当前仅支持解除限速，未启用设备带宽优先分配。',
    'Could not read Boost status. Retrying automatically.':'暂时无法读取加速状态，正在自动重试。',
    'This device has no speed limit.':'此设备未设置限速。','Lift cap':'解除限速','Retry':'重试',
    'Restore previous policy':'恢复原有策略',
    'Check the Orbit control service':'请检查 Orbit 控制服务','Undo the current boost first':'请先撤销当前加速',
    'Wait for a fresh snapshot':'请等待快照更新','Device offline':'设备已离线','Resume internet first':'请先恢复上网',
    'Address unavailable':'暂无地址','Prioritize this device and lift its speed limits':'优先为此设备分配带宽并解除限速',
    'Lift this device’s speed limits':'解除此设备的限速','Speed limits and internet access':'限速与上网权限',
    'Close':'关闭','Simulation only':'仅模拟','No router changes':'不会更改路由器设置','Internet access':'上网权限',
    'Allowed':'允许','Paused':'已暂停','Pause blocks internet access until you resume it. The device may stay on Wi-Fi.':'暂停后，设备将无法上网，直到你恢复权限。设备仍可能连接到 Wi-Fi。',
    'Pause internet':'暂停上网','Resume internet':'恢复上网','Speed limits':'限速','Leave a direction blank for unlimited speed.':'留空表示该方向不限速。',
    'Unlimited':'不限速','Review limits':'核对限速','Clear limits':'解除限速','Back':'返回','Simulate':'模拟执行',
    'Confirm change':'确认更改','Current':'当前','New':'更改后','Pause internet until resumed?':'暂停该设备上网，直到手动恢复？',
    'Resume internet?':'恢复上网？','Remove both speed limits?':'解除上传和下载限速？','Set speed limits?':'设置限速？',
    'Checking current settings…':'正在读取当前设置…','Checking router policy…':'正在核对路由器策略…','Simulation updated':'模拟已更新',
    'Reset on reload':'刷新后重置','Router policy verified':'已核实路由器策略','Enter a positive cap in 0.008 Mbps steps, or clear both limits.':'请输入 0.008 Mbps 的正整数倍，或解除两个方向的限速。',
    'Undo boost on the device row before changing limits.':'更改限速前，请先在设备列表中撤销加速。',
    'Network acceleration must be off to apply limits.':'要启用限速，必须先关闭网络加速。',
    'Restrictions unavailable for this target. Verify the online client and admin device on the Flint.':'无法限制该设备，请在 Flint 上核实在线客户端和管理设备。',
    'Offline dashboard':'离线面板','Failover, boosts, reboots and device controls are simulated. Room labels stay in this browser.':'故障切换、加速、重启及设备控制均为模拟操作。房间名称仅保存在此浏览器中。'
}));
for(const [key,value] of Object.entries({
    'Router tools':'路由器工具','Overview':'概览','Inventory':'节点清单','Leases':'租约','Health':'运行状态','Tools':'工具',
    'Internet interfaces':'外网接口','Link state':'线路状态','select for details':'选择查看详情',
    'No WAN interface data available.':'暂无外网接口数据。','Rates use device counters. An up link does not establish which route is active.':'速率由设备计数器计算。线路在线不代表正在使用该路由。',
    'Mesh candidates':'候选 Mesh 节点','DHCP leases':'DHCP 租约','Router uptime':'路由器运行时间','Link changes':'线路变化',
    'Link restored':'线路已恢复','No transitions observed since opening this view.':'打开此页面后未检测到线路变化。',
    'Mesh inventory':'Mesh 节点清单','Source':'来源','DHCP hostnames':'DHCP 主机名',
    'These entries identify possible mesh devices. Parent links, radio bands and attached clients require controller data.':'以下为可能的 Mesh 设备。上级节点、频段和连接的客户端需要从控制器获取。',
    'No Deco or eero hostnames found.':'未找到 Deco 或 eero 主机名。','DHCP data unavailable.':'暂无 DHCP 数据。','Room name':'房间名称',
    'Browser storage unavailable.':'浏览器存储不可用。','Saved only in this browser. Clear the field to remove a label.':'仅保存在此浏览器中。清空输入框即可移除名称。',
    'Label saved in this browser':'名称已保存在此浏览器中','Label cleared':'名称已清除','storage unavailable':'存储不可用',
    'Search leases':'搜索租约','Search leases by host, IP or MAC':'按主机名、IP 或 MAC 地址搜索租约',
    'A lease does not prove a device is online or identify its mesh node.':'租约无法确认设备是否在线或其所属节点。',
    'Host':'主机','Address':'地址','Remaining':'剩余时间','Configured':'配置状态','Queue':'队列','Overhead':'额外开销',
    'Enabled':'已启用','Disabled':'已禁用','No SQM queues returned by LuCI.':'LuCI 未返回 SQM 队列。',
    'Configured ceilings only. Zero disables shaping in that direction. Verify actual performance under load.':'此处仅显示配置上限。设为零将关闭对应方向的流量整形，请在负载下测试实际性能。',
    'Bandwidth calculator':'带宽计算器','Enter measured speeds in Mbps and preview a percentage. No settings are applied.':'输入实测速率（Mbps）并按百分比预估。不会应用任何设置。',
    'Percent':'百分比','Open SQM settings':'打开 SQM 设置','Enter positive speeds and a percentage from 1 to 100.':'请输入正数速率和 1 至 100 之间的百分比。',
    'Uptime':'运行时间','Memory free':'空闲内存','Available':'可用内存','including reclaimable memory':'包含可回收内存',
    'System load':'系统负载','Load averages count tasks, not CPU percentage.':'平均负载表示任务数量，不是 CPU 使用率。',
    'Open native LuCI pages. Availability depends on firmware and permissions.':'打开原生 LuCI 页面。可用功能取决于固件和权限。',
    'Available through LuCI when installed. Preview links are inactive.':'安装后可通过 LuCI 访问。预览中的链接不可用。',
    'Interfaces':'接口','Routes':'路由','Wireless':'无线网络','Channel analysis':'信道分析','Connections':'连接','Diagnostics':'诊断',
    'System log':'系统日志','Kernel log':'内核日志','Processes':'进程','Check LuCI access and installed packages.':'请检查 LuCI 权限及已安装的软件包。',
    'Board information unavailable':'暂无主板信息','Link state alone cannot confirm internet access.':'线路状态无法单独确认互联网是否可用。',
    'Waiting for counters.':'正在等待计数器数据。','example readings':'示例读数','Connection status unavailable':'暂无连接状态',
    'Controls unavailable. Start the optional Orbit service on the Flint.':'控制不可用，请在 Flint 上启动 Orbit 控制服务。',
    'Orbit controls require an authenticated root session.':'请使用 root 账号登录后再操作。','Unable to verify the change.':'无法验证更改。',
    'Device state changed. Reopen controls to review the new state.':'设备状态已变更，请重新打开控制面板核对。',
    'Already uncapped. Enable LAN CAKE priority in the Orbit service to boost this device.':'这台设备已不限速，路由器尚未配置设备优先队列。',
    'Boost requires network acceleration to be off. No settings changed.':'加速需要先关闭网络加速。未更改任何设置。',
    'No unique match in the Flint client list.':'在 Flint 客户端列表中无法唯一匹配该设备。',
    'Traffic control unavailable. Check tc, CAKE and the LAN queues.':'流量控制不可用，请检查 tc、CAKE 和局域网队列。',
    'Specify separate LAN and LAN ingress device names.':'请分别指定局域网设备和入口设备的名称。',
    'Boost requires LAN and ingress CAKE queues in diffserv4 mode.':'加速需要将局域网和入口的 CAKE 队列设为 diffserv4 模式。',
    'A traffic filter conflicts with Orbit. Existing filters were left in place.':'流量过滤规则与 Orbit 冲突。已保留现有规则。',
    'Could not verify the priority filter. Check the LAN queues.':'无法验证优先级规则，请检查局域网队列。',
    'Original queues unavailable. Restore the LAN queue configuration first.':'原队列不可用，请先恢复局域网队列配置。',
    'Reconnect the same device and verify acceleration is off to restore its cap.':'请重新连接同一设备并确认已关闭网络加速，以恢复限速。',
    'Boost ended. A newer speed limit was kept.':'加速已结束，已保留较新的限速设置。',
    'No matching boost. Refresh Devices.':'未找到对应的加速记录，请刷新设备列表。',
    'Another boost is already active. Undo it first.':'已有设备正在加速，请先撤销。',
    'Choose a verified online client with internet access and a matching IP.':'请选择已验证且可上网的在线设备，并确认 IP 一致。',
    'Current limits cannot be safely restored.':'无法安全恢复当前限速设置。',
    'Priority filters already exist. Check the LAN queues.':'已有优先级规则，请检查局域网队列。',
    'Boost incomplete. Use Undo boost to retry cleanup and verify the router.':'加速未完成，请点击“撤销加速”重试清理并检查路由器。',
    'Router API unavailable.':'路由器接口不可用。',
    'Router rejected the request. Refresh before trying again.':'路由器拒绝了请求，请刷新后重试。',
    'Unsupported GL.iNet authentication method.':'不支持此 GL.iNet 认证方式。',
    'Requires blocklist mode. Orbit will not change the global policy.':'需要使用黑名单模式。Orbit 不会更改全局策略。',
    'Another policy blocks this device. Check GL.iNet access controls.':'其他策略已阻止此设备，请检查 GL.iNet 访问控制。',
    'Invalid device identifier.':'设备标识无效。',
    'Cannot verify a separate, online client with the same IP. Check the router list.':'无法确认同一 IP 对应另一台在线设备，请检查路由器设备列表。',
    'Invalid rate. Use Clear limits to remove both caps.':'速率无效。要取消双向限速，请选择“解除限速”。',
    'Speed limits require network acceleration to be off.':'限速前需要关闭网络加速。',
    'Unknown action.':'未知操作。',
    'Change not confirmed. Check GL.iNet Clients before retrying.':'更改尚未确认，请先查看 GL.iNet 客户端列表再重试。',
    'Undo boost before editing speed limits.':'请先撤销加速再修改限速。',
    'Satellite reboot is unavailable.':'无法重启子节点。',
    'Snapshot changed or expired. Review the satellite again.':'快照已变化或过期，请重新检查子节点。',
    'Only an unchanged, connected satellite without known child nodes can restart.':'只能重启状态未变、已连接且没有已知下级节点的子节点。',
    'Use a direct LAN IPv4 connection to review the satellite.':'请使用局域网 IPv4 直连来检查子节点。',
    'Clients changed or this device uses the satellite. Review from another connection.':'客户端列表已变化，或当前设备正连接此节点。请换用其他连接检查。',
    'Wait for the previous satellite to reconnect before trying again.':'请等上一个子节点重新连接后再试。',
    'Reboot unconfirmed. Check Deco status before retrying.':'重启尚未确认，请先检查 Deco 状态再重试。',
    'Request unconfirmed. Check the Deco portal before retrying.':'请求尚未确认，请先查看 Deco 管理页面再重试。',
    'Readback unavailable. Check GL.iNet Clients and the Orbit service.':'无法读取结果，请检查 GL.iNet 客户端列表及 Orbit 服务。'
}))orbitChinese.set(key,value);

function orbitTranslate(text){
    const s=text.trim();
    if(!s||!/[a-zA-Z]/.test(s))return text;
    const phrase=v=>orbitChinese.get(v)??v;
    let result=orbitChinese.get(s);
    if(!result){
        result=s
            .replace(/^(Manage|Undo boost for|Boost|Unlimited|Lift cap) (.+)$/,(_,action,name)=>(action==='Undo boost for'?'撤销加速':phrase(action))+' '+name)
            .replace(/^Restart (.+) only\?$/,'仅重启 $1？')
            .replace(/(\d+) clients? may disconnect\. Other devices may also rely on this satellite\./,'$1 台客户端可能会断开连接。其他设备也可能依赖该子节点。')
            .replace(/Simulation complete\. (\d+) clients? could lose their connection\. No reboot sent\./,'模拟完成。$1 台客户端可能会断开连接。未发送重启命令。')
            .replace(/View (\d+) clients?/,'查看 $1 台客户端')
            .replace(/(\d+) clients? directly attached/,'直接连接 $1 台客户端')
            .replace(/(\d+) clients?\b/g,'$1 台客户端').replace(/(\d+) Decos/g,'$1 个 Deco 节点')
            .replace(/(\d+) online devices/,'$1 台设备在线').replace(/(\d+) devices/,'$1 台设备')
            .replace(/(\d+) online/,'$1 台在线').replace(/(\d+) offline/,'$1 台离线')
            .replace(/(\d+) shown/,'显示 $1 台').replace(/(\d+) unassigned/,'$1 台未分配')
            .replace(/(\d+) IPv4 leases/,'$1 条 IPv4 租约').replace(/(\d+) leases/,'$1 条租约')
            .replace(/(\d+)s (earlier|before latest)/,'$1 秒前').replace(/(\d+) replies|1 reply/,m=>parseInt(m)+' 次响应')
            .replace(/(\d+) timeouts?/,'$1 次超时').replace(/Average latency/,'平均延迟').replace(/Jitter/,'抖动')
            .replace(/\bPeak /,'峰值 ').replace(/\bAvg /,'平均 ').replace(/\bScale /,'刻度上限 ')
            .replace(/(Download|Upload|Latency) history/,(_,key)=>phrase(key)+'历史')
            .replace(/Last (\d+) samples/,'最近 $1 个样本').replace(/Waiting for counters\. /,'正在等待计数器数据。')
            .replace('Link state alone cannot confirm internet access.','线路状态无法单独确认互联网是否可用。')
            .replace(/Last check /,'上次检查 ').replace(/Channel (\d+)/,'信道 $1').replace(/level (\d+)/g,'信号等级 $1')
            .replace(/\(partial\)/,'（部分数据）').replace(/(\d+) min\b/,'$1 分钟')
            .replace(/(\d+)d (\d+)h (\d+)m/,'$1 天 $2 小时 $3 分钟').replace(/^of /,'总计 ')
            .replace(/Lease /,'租约 ').replace('unlimited','不限时')
            .replace(/^(.*) unavailable\. Check LuCI access and installed packages\.$/,(_,key)=>phrase(key)+'不可用。请检查 LuCI 权限和软件包。')
            .replace(/ traffic$/,' 流量');
        result=result.split(/(\s*[·↗→↓↑]\s*| \/ )/).map(v=>phrase(v)).join('');
    }
    return text.replace(s,()=>result);
}

// Orbit renders dynamic HTML inside two shadow roots. Keep the original strings
// on the nodes so a language change preserves filters, focus and pending edits.
function orbitLanguage(root,standalone){
    let zh=standalone?document.documentElement.lang==='zh-CN':/^zh/i.test(navigator.language);
    try{const saved=localStorage.getItem('orbit.language');if(saved)zh=saved==='zh-CN'}catch{}
    const originals=new WeakMap(),watched=new WeakSet();
    const button=root.querySelector('#language');
    const attrs=['title','placeholder','aria-label'];
    const skip='style,script,[translate=no],.id>b,.id>[data-trace],.node,.impact,.nodeSummary h3,[data-pick] b,.loadBar span span,.units b,.sheet h2,dialog:not(.meshPrompt) h2,.radio .ssid';
    function localize(node,key){
        const current=key?node.getAttribute(key):node.data;
        if(!current)return;
        let state=originals.get(node);
        const old=state?.[key];
        const source=old?.rendered===current?old.source:current;
        const rendered=zh?orbitTranslate(source):source;
        if(rendered===current)return;
        if(!state){state={};originals.set(node,state)}
        state[key]={source,rendered};
        if(key)node.setAttribute(key,rendered);else node.data=rendered;
    }
    function visit(node){
        if(node.nodeType===3){
            if(!node.parentElement?.closest(skip))localize(node,'');
            return;
        }
        if(node.nodeType===1){
            if(node.matches('style,script,[translate=no]'))return;
            for(const key of attrs)if(node.hasAttribute(key))localize(node,key);
            if(node.shadowRoot)watch(node.shadowRoot);
        }
        for(const child of node.childNodes)visit(child);
    }
    function watch(tree){
        if(!watched.has(tree)){
            watched.add(tree);
            new MutationObserver(changes=>{
                if(!zh)return;
                for(const change of changes){
                    if(change.target.getRootNode()!==tree)continue;
                    if(change.type==='attributes')localize(change.target,change.attributeName);
                    else for(const child of change.addedNodes)if(child.getRootNode()===tree)visit(child);
                }
            }).observe(tree,{childList:true,subtree:true,attributeFilter:attrs});
        }
        visit(tree);
    }
    function apply(){
        const lang=zh?'zh-CN':'en';
        root.host.lang=lang;
        button.textContent=zh?'English':'中文';
        button.lang=zh?'en':'zh-CN';
        if(standalone){
            document.documentElement.lang=lang;
            document.title=zh?'Orbit · 家庭网络':'Orbit · Home network';
            const footer=document.querySelector('main>footer');
            if(footer)visit(footer);
        }
        watch(root);
    }
    button.onclick=()=>{
        zh=!zh;
        try{localStorage.setItem('orbit.language',zh?'zh-CN':'en')}catch{}
        apply();
    };
    apply();
}
