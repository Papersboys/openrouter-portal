module("luci.controller.orbit", package.seeall)

function index()
    entry({"admin","orbit_control"}, post("control"), nil).leaf = true
end

function control()
    local http = require "luci.http"
    local json = require "luci.jsonc"
    local nixio = require "nixio"
    local ctx = require "luci.dispatcher".context
    if ctx.authuser ~= "root" or not ctx.authtoken or http.getenv("REQUEST_METHOD") ~= "POST"
        or http.formvalue("token") ~= ctx.authtoken then
        http.status(403, "Forbidden")
        return
    end
    local raw = http.formvalue("payload") or ""
    local req = #raw < 2048 and json.parse(raw)
    if type(req) ~= "table" then http.status(400, "Bad request"); return end
    if req.action == "latency" then
        -- The client cannot supply a destination, command or flags.
        local pipe = io.popen("/bin/ping -n -c 1 -W 1 1.1.1.1 2>/dev/null", "r")
        local output = pipe and pipe:read("*a") or ""
        if pipe then pipe:close() end
        local ms = tonumber(output:match("time=([%d.]+)%s*ms"))
        local timeout = output:match("100%% packet loss") ~= nil
        http.header("Cache-Control", "no-store")
        http.prepare_content("application/json")
        http.write_json({state={ms=ms,timeout=timeout}})
        return
    end
    req.peer = http.getenv("REMOTE_ADDR") or ""
    local result
    local actions = { ["deco-status"]=true, ["deco-connect"]=true, ["deco-disconnect"]=true,
        ["deco-refresh"]=true, ["deco-probes"]=true, ["deco-ping"]=true, ["deco-reboot"]=true }
    local mesh = actions[req.action]
    if http.getenv("HTTPS") ~= "on" then
        http.status(403, "Forbidden")
        return
    end
    local sock = nixio.socket("unix","stream")
    local path = mesh and "/tmp/orbit-deco/service.sock" or "/tmp/orbit-control/service.sock"
    if sock and sock:connect(path) then
        sock:setopt("socket","rcvtimeo",30)
        local msg = json.stringify(req) .. "\n"
        if sock:send(msg) == #msg then
            local data = ""
            local vpn_reply = req.action == "vpn-catalog" or req.action == "vpn-status" or req.action == "vpn-create"
                or req.action == "vpn-apply" or req.action == "vpn-device"
            while #data < (vpn_reply and 24576 or 4096) do
                local chunk = sock:recv(1024)
                if not chunk then break end
                if #chunk == 0 then break end
                data = data .. chunk
                if data:find("\n",1,true) then result = json.parse(data); break end
            end
        end
    end
    if sock then sock:close() end
    http.header("Cache-Control", "no-store")
    http.prepare_content("application/json")
    http.write_json(result or {error=mesh and "Deco service unavailable. Check the connection before retrying." or "Controls unavailable. Start the optional Orbit service on the Flint."})
end
