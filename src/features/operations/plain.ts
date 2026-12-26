export function escapeHtml(value: string) {
  return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
    .replaceAll('"',"&quot;").replaceAll("'","&#39;")
}

export function plainPage(title: string, body: string, status = 200) {
  return new Response(`<!doctype html><html lang="en-UG"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} | KORE Uganda</title>
<style>
body{font:1rem/1.55 system-ui,sans-serif;color:#152e32;margin:auto;padding:1rem;max-width:44rem;overflow-wrap:anywhere}
nav,form{display:flex;gap:1rem;flex-wrap:wrap;align-items:end}nav{justify-content:space-between}
a{color:#00675c;text-underline-offset:.2em}h1,h2{line-height:1.25}h2{font-size:1.18rem}
article,footer{border-top:1px solid #cbd9d6;margin-top:1rem;padding:.6rem 0}
input,button{display:block;box-sizing:border-box;font:inherit;padding:.55rem;border-radius:.4rem;border:1px solid #718683;max-width:100%}
label{flex:1 1 12rem;min-width:0}input{width:100%}button{background:#075c53;color:white;cursor:pointer}
:focus-visible{outline:3px solid #c36c00;outline-offset:3px}.description{white-space:pre-wrap}
</style></head><body>
<nav><a href="/lite"><strong>KORE Uganda</strong></a><a href="/">Full job board</a></nav>
<main><h1>${escapeHtml(title)}</h1>${body}</main>
<footer><a href="/privacy">How KORE uses your data</a></footer></body></html>`, {
    status, headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      "Referrer-Policy": "no-referrer", "X-Content-Type-Options":"nosniff", "Cache-Control":"no-store, no-transform",
    },
  })
}
