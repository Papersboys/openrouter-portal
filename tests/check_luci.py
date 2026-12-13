from pathlib import Path
from lupa.lua51 import LuaRuntime
lua=LuaRuntime()
lua.execute("""
local ctx={authuser='root',authtoken='test-token'}
local test={token='test-token',peer='192.0.2.5',actor='root',method='POST'}
package.loaded['luci.dispatcher']={context=ctx}
package.loaded['luci.http']={
 getenv=function(k) if k=='HTTPS' then return test.secure or 'on' end; if k=='REQUEST_METHOD' then return test.method else return test.peer end end,
 formvalue=function(k) if k=='token' then return test.token else return 'fixture' end end,
 status=function(s) test.code=s end,
 header=function() end,prepare_content=function() end,write_json=function(v) test.response=v end
}
package.loaded['luci.jsonc']={
 parse=function(x) if x=='fixture' then return {action=test.action,peer='untrusted'} else return {state={accepted=true}} end end,
 stringify=function(x) assert(x.peer==test.peer) return 'request' end
}
package.loaded['nixio']={socket=function()
 return {connect=function(self,path) test.path=path return test.connect end,
    setopt=function() end,send=function(self,v) return #v end,recv=function() return 'reply\\n' end,close=function() end}
end}
function verify(action,user,token,method,connect,secure)
    test.secure=secure
 test.action=action;ctx.authuser=user;test.token=token;test.method=method;test.connect=connect
 test.response=nil;test.path=nil;test.code=nil
 luci.controller.orbit.control()
 return test.path,test.code,test.response
end
""")
lua.execute(Path('luci/controller.lua').read_text())
verify=lua.globals().verify
for action,folder in [(op,'orbit-deco') for op in ['deco-reboot','deco-status','deco-ping','deco-refresh','deco-probes','deco-connect','deco-disconnect']]+[('inspect','orbit-control'),('vpn-create','orbit-control'),('vpn-device','orbit-control'),('vpn-catalog','orbit-control'),('vpn-status','orbit-control'),('vpn-apply','orbit-control')]:
    path,code,response=verify(action,'root','test-token','POST',True)
    assert verify(action,'root','test-token','POST',True,'off')[1]==403
    assert path==f'/tmp/{folder}/service.sock' and response.state.accepted
    for user,token,method in [('reader','test-token','POST'),('root','no','POST'),('root','test-token','GET')]:
        assert verify(action,user,token,method,True)==(None,403,None)
    assert verify(action,'root','test-token','POST',False)[2].error
print('Lua 5.1 controller passed with mocked LuCI, socket routing, session, token and method checks')

lua.execute("""
ping_count=0
io.popen=function(command, mode)
    assert(command=='/bin/ping -n -c 1 -W 1 1.1.1.1 2>/dev/null' and mode=='r')
    ping_count=ping_count+1
    return {read=function() return fixture end,close=function() end}
end
""")
for user,token,method in [('reader','test-token','POST'),('root','no','POST'),('root','test-token','GET')]:
    assert verify('latency',user,token,method,True)==(None,403,None)
assert lua.globals().ping_count==0
for output,ms,timeout in [('ttl=55 time=12.43 ms',12.43,False),('100% packet loss',None,True),('',None,False)]:
    lua.globals().fixture=output
    path,code,response=verify('latency','root','test-token','POST',False)
    assert path is None and response.state.ms==ms and response.state.timeout==timeout
print('Fixed-target latency, unavailable probe, timeout and authorization passed')
