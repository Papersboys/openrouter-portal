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
    req.peer = http.getenv("REMOTE_ADDR") or ""
    local sock = nixio.socket("unix","stream")
    local result
    if sock and sock:connect("/tmp/orbit-control/service.sock") then
        sock:setopt("socket","rcvtimeo",30)
        local msg = json.stringify(req) .. "\n"
        if sock:send(msg) == #msg then
            local data = ""
            while #data < 4096 do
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
    http.write_json(result or {error="Controls unavailable. Start the optional Orbit service on the Flint."})
end
