const grants = {
  "406e3b3ec4cf30e2": {
    "digest": "2f5a42cb4dfc1b5b707151afc67171b52ec54b88bcef1197a5a917785d9eb9da",
    "preview": true
  }
};

async function hash(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
}

const headers = { 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff' };
const cookie = '__Host-jiujiu';
function redirect(location, token) {
  return new Response(null,{status:303,headers:{...headers, Location:location,
    'Set-Cookie':cookie+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+(token ? 2592000 : 0)}});
}

export default { async fetch(request, env) {
  const url = new URL(request.url);
  const preview = url.hostname.endsWith('.jiujiu-english.pages.dev');
  const allowed = async token => {
    const digest = await hash(token);
    return Object.values(grants).some(g => g.preview === preview && g.digest === digest);
  };
  if (request.method === 'POST') {
    if (request.headers.get('Origin') !== url.origin) return new Response(null,{status:403,headers});
    if (url.pathname === '/logout') return redirect('/','');
    if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded') ||
        Number(request.headers.get('content-length')) > 512) return new Response(null,{status:400,headers});
    const code = new URLSearchParams(await request.text()).get('code')?.replace(/[-\s]/g,'').toUpperCase();
    if (/^[A-Z2-9]{25}$/.test(code || '')) {
      const token = await hash(code);
      if (await allowed(token)) return redirect(url.href,token);
    }
    return login(true);
  }
  if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers});
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-jiujiu=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!token || !await allowed(token)) {
    if (url.pathname === '/' || url.pathname === '/index.html' || request.headers.get('Sec-Fetch-Mode') === 'navigate') return login(false);
    return new Response(null,{status:401,headers});
  }
  if (url.pathname === '/session') return new Response(null,{status:204,headers});
  const response = await env.ASSETS.fetch(request);
  const result = new Response(response.body,response);
  result.headers.set('Cache-Control','private, no-store');
  return result;
}};

function login(error) {
  return new Response(`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>登录 · 啾啾英语</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:20px;background:linear-gradient(#c7ebff,#fff8ec 55%);color:#39291c;font:16px/1.6 system-ui}
main{width:min(100%,380px);background:white;padding:28px 22px;border-radius:28px;box-shadow:0 6px #52351012}
h1{margin:0 0 22px;font-size:26px;text-align:center}label{font-weight:700}
input,button{width:100%;font:inherit;border-radius:14px;padding:12px;margin-top:10px}
input{background:#fff9ef;border:1px solid #e3dacf}button{background:#ef203e;color:white;border:none;font-weight:700}
small{display:block;margin-top:14px;color:#706458}p{color:#b81932;margin:8px 0}
</style><main><h1>🐥 啾啾英语</h1><form method="post">
<label for="code">家庭授权码</label><input type="password" id="code" name="code" placeholder="输入或粘贴授权码" autocomplete="current-password" maxlength="80" required>
${error?'<p role="alert">授权码无效或已停用，请核对后重试。</p>':''}
<button>登录并开始练习</button></form><small>此浏览器记住登录 30 天。授权码由管理员提供，学习记录保存在本机。</small></main></html>`,
    {status:error?401:200,headers:{...headers,'Content-Type':'text/html; charset=utf-8',
      'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
}
