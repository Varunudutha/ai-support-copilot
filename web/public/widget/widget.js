(() => {
  'use strict';
  // M13.03.02 — polished visitor chat experience
  const script = document.currentScript;
  if (!script) return;
  const workspace = script.dataset.workspaceId;
  if (!/^[a-fA-F0-9]{24}$/.test(workspace || '')) return;
  const server = new URL(script.src).origin;
  const base = `${server}/api/workspaces/${workspace}/widget`;
  const storageKey = `copilot-widget-v2:${server}:${workspace}`;
  const hostId = `copilot-widget-${workspace}`;
  if (document.getElementById(hostId)) return;
  const host = document.createElement('div'); host.id = hostId;
  (document.body || document.documentElement).append(host);
  const shadow = host.attachShadow({ mode: 'open' });
  const el = (tag, value, cls) => { const node = document.createElement(tag); if (value != null) node.textContent = value; if (cls) node.className = cls; return node; };
  const button = (label, cls) => { const b = el('button', label, cls); b.type = 'button'; return b; };
  const icon = kind => {
    const paths = { chat:['M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-3.5-.7L3 21l1.7-5.7A8.5 8.5 0 1 1 21 11.5Z','M8 11h8','M8 15h5'], close:['M6 6l12 12','M18 6 6 18'], send:['m22 2-7 20-4-9-9-4 20-7Z','M22 2 11 13'], shield:['M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z','m9 12 2 2 4-4'] };
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class','icon');svg.setAttribute('aria-hidden','true');
    for(const d of paths[kind]){const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d);svg.append(p)}return svg;
  };
  const contrast = hex => {
    const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2] > .179 ? '#101827' : '#ffffff';
  };

  const style = el('style', `
    :host{all:initial;position:fixed;bottom:20px;right:20px;z-index:2147483000;font:14px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#18243a;--accent:#5968e8;--surface:#fff;--wash:#f5f7fb;--line:#e1e6ef;--muted:#596579;--ink:#18243a;--bubble:#eef2f8;--on-accent:#fff}
    :host([data-position="bottom-left"]){left:20px;right:auto}
    :host([data-dark]){--surface:#172134;--wash:#111b2c;--line:#35445b;--muted:#b9c6da;--ink:#f1f4fa;--bubble:#28374d;color:var(--ink)}
    *,*::before,*::after{box-sizing:border-box} [hidden]{display:none!important}
    button,input,textarea{font:inherit} button{cursor:pointer} button:disabled{opacity:.6;cursor:default} button:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
    .icon{width:20px;height:20px;flex:none;display:inline-block;vertical-align:middle;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    .launch,.send{background:var(--accent);color:var(--on-accent);border:0;font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:9px;transition:transform .18s,filter .18s}
    .launch{border-radius:999px;min-height:54px;padding:0 20px;box-shadow:0 8px 25px #12213b40;float:right;max-width:calc(100vw - 32px)} :host([data-position="bottom-left"]) .launch{float:left}
    .launch:hover,.send:hover{filter:brightness(.95);transform:translateY(-1px)}
    .panel{width:min(400px,calc(100vw - 40px));height:min(650px,calc(100dvh - 96px));min-height:0;display:flex;flex-direction:column;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:22px;box-shadow:0 20px 60px #14213b38,0 3px 12px #14213b15;overflow:hidden;margin-bottom:12px;animation:arrive .22s ease-out}
    @keyframes arrive{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:none}}
    header{padding:19px 17px;background:var(--accent);color:var(--on-accent);display:flex;align-items:center;gap:12px;flex:none}
    .brand{width:44px;height:44px;border:1px solid currentColor;border-radius:15px;display:grid;place-items:center;flex:none}.brand .icon{width:25px;height:25px}
    .heading{flex:1;min-width:0} h2{font-size:16px;line-height:1.3;margin:0;font-weight:750;overflow-wrap:anywhere} header p{font-size:12px;margin:4px 0 0;overflow-wrap:anywhere;opacity:.95}
    .close{color:inherit;background:transparent;border:0;border-radius:9px;width:34px;height:34px;display:grid;place-items:center;flex:none}.close:hover{background:#0002}
    .conversation-shell{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;overscroll-behavior:contain;background:var(--wash)}
    .messages{overflow:auto;flex:1;min-height:0;padding:18px 16px;display:flex;flex-direction:column;gap:14px;overscroll-behavior:contain;scrollbar-width:thin}
    .welcome{padding:6px 0 2px}.welcome strong{display:block;font-size:19px;font-weight:750;letter-spacing:-.4px;margin:0 0 5px}.welcome p{color:var(--muted);margin:0;font-size:13px}
    .bubble{padding:11px 14px;border-radius:15px 15px 15px 5px;background:var(--bubble);max-width:91%;align-self:flex-start;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.6}
    .bubble.customer{align-self:flex-end;background:var(--accent);color:var(--on-accent);border-radius:15px 15px 5px 15px}.speaker{display:block;font-size:10px;font-weight:750;margin-bottom:4px;color:inherit;opacity:.85;letter-spacing:.15px}.stamp{display:block;text-align:right;font-size:10px;opacity:.8;margin-top:4px}
    .status{font-size:12px;color:var(--muted);margin:0;padding:9px 14px;overflow-wrap:anywhere;background:var(--surface);border-top:1px solid var(--line);flex:none}.status:empty{display:none}.status[data-kind="pending"]{background:#fff5db;color:#704309}.status[data-kind="error"]{background:#fff0f0;color:#9f2531}:host([data-dark]) .status[data-kind="pending"]{background:#423317;color:#ffe2a0}:host([data-dark]) .status[data-kind="error"]{background:#482631;color:#ffd4da}
    form{padding:15px 16px 12px;background:var(--surface);border-top:1px solid var(--line);display:grid;gap:11px;flex:none} label{display:grid;gap:5px;font-size:12px;font-weight:650} .intro{font-size:12px;color:var(--muted);margin:0}.identity{display:grid;gap:10px}
    input,textarea{width:100%;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink);padding:10px 12px;resize:vertical;min-height:42px;outline:none;transition:border-color .15s}input::placeholder,textarea::placeholder{color:var(--muted);opacity:.85} input:focus,textarea:focus{border-color:var(--accent)} textarea{max-height:100px;min-height:66px}
    .send{border-radius:11px;min-height:44px;padding:0 16px;width:100%}.send .icon{width:17px;height:17px}
    .meta{display:flex;align-items:center;justify-content:center;gap:6px;font-size:10px;color:var(--muted);background:var(--surface);padding:7px 12px 10px;flex:none}.meta .icon{width:13px;height:13px}
    .reset{background:var(--surface);border:0;color:var(--muted);text-decoration:underline;text-underline-offset:3px;font-size:11px;padding:5px 12px;flex:none}.reset:hover{color:var(--ink)}
    .panel[data-active] form{grid-template-columns:minmax(0,1fr) 46px;gap:8px;align-items:end;padding:10px 12px}.panel[data-active] form textarea{min-height:46px;max-height:92px;resize:none}.panel[data-active] .message-label>span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}.panel[data-active] .send{width:46px;height:46px;padding:0}.panel[data-active] .send span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
    .panel:not([data-active]) .messages{flex:0 0 auto;overflow:visible;padding-bottom:15px}.panel:not([data-active]) .conversation-shell{background:var(--surface)}.panel:not([data-active]) .status{position:sticky;top:0;z-index:1}
    @media(max-width:480px){:host{bottom:12px;right:12px}:host([data-position="bottom-left"]){left:12px;right:auto}.panel{width:calc(100vw - 24px);height:min(650px,calc(100dvh - 82px));border-radius:18px;margin-bottom:8px}.launch{min-height:48px}header{padding:15px 13px}.messages{padding:14px 12px}form{padding:12px}}
    @media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
  `);
  shadow.append(style);
  let config, session = null, busy = false, open = false, poll = null, conversationStatus = 'open';
  let messages = [];
  const launch = button('', 'launch'); const launchText=el('span','Chat with us'); launch.append(icon('chat'),launchText); launch.setAttribute('aria-expanded','false');
  const panel = el('section', null, 'panel'); panel.hidden = true; panel.id='copilot-chat-panel'; launch.setAttribute('aria-controls',panel.id); panel.setAttribute('role','region'); panel.setAttribute('aria-label','Customer support chat');
  const header = el('header'); const brand=el('div',null,'brand');brand.append(icon('chat'));const heading = el('div',null,'heading'); const title = el('h2','Customer support'); const subtitle = el('p'); heading.append(title,subtitle); const close = button('','close');close.append(icon('close')); close.setAttribute('aria-label','Close chat'); header.append(brand,heading,close);
  const shell=el('div',null,'conversation-shell');
  const log = el('div',null,'messages'); log.setAttribute('role','log'); log.setAttribute('aria-live','polite');
  const status = el('p',null,'status'); status.setAttribute('role','status');
  const form = el('form');
  function field(labelText, control) { const label = el('label');label.append(el('span',labelText),control); return label; }
  const name = el('input'); name.autocomplete = 'name'; name.maxLength = 100; name.required = true; name.placeholder='Your full name';
  const email = el('input'); email.type = 'email'; email.autocomplete = 'email'; email.maxLength = 254;email.placeholder='you@example.com';
  const nameLabel = field('Full name',name), emailLabel = field('Email address',email);
  const identity=el('div',null,'identity');identity.append(el('p','Tell us a little about yourself to start a conversation.','intro'),nameLabel,emailLabel);
  const message = el('textarea'); message.maxLength = 2000; message.rows = 2; message.required = true;message.placeholder='How can we help you?';
  const messageLabel=field('Your message',message);messageLabel.className='message-label';
  const send = el('button',null,'send');send.type='submit';const sendText=el('span','Start conversation');send.append(sendText,icon('send'));
  const reset = button('Start a new conversation','reset'); reset.hidden = true;
  const meta=el('div',null,'meta');meta.append(icon('shield'),el('span','Powered by AI Support Copilot'));
  form.append(identity,messageLabel,send);shell.append(log,status,form);panel.append(header,shell,reset,meta); shadow.append(panel,launch);
  launch.disabled = true;
  function remember(value) { session = value; try { if (value) sessionStorage.setItem(storageKey,JSON.stringify(value)); else sessionStorage.removeItem(storageKey); } catch {} }
  function restore() { try { const v=JSON.parse(sessionStorage.getItem(storageKey)||'null'); if (v && /^[a-f0-9]{24}$/.test(v.id) && /^[a-f0-9]{64}$/.test(v.token)) session=v; } catch {} }
  async function request(path, init={}) {
    const headers = {'Accept':'application/json'};
    if (init.body) headers['Content-Type']='application/json';
    if (session) headers.Authorization=`Bearer ${session.token}`;
    const r=await fetch(base+path,{...init,headers,mode:'cors',credentials:'omit',cache:'no-store'});
    const body=await r.json().catch(()=>({}));
    if (!r.ok) { const e=new Error(body.error?.message || `Support service unavailable (${r.status})`); e.status=r.status; throw e; }
    return body;
  }
  function setStatus(value,kind='') { status.textContent=value; status.dataset.kind=kind; }
  function render() {
    const oldScroll = log.scrollHeight-log.scrollTop-log.clientHeight;
    const previous = log.dataset.ids;
    const ids = messages.map(m=>m.id).join('|');
    if (previous !== ids || (!session && !messages.length)) {
      log.replaceChildren();
      if (!session) { const welcome=el('div',null,'welcome'); welcome.append(el('strong','How can we help?'),el('p','Ask a question or get help from our support team.'));log.append(welcome); }
      const greeting=el('div',config?.greetingMessage || 'Hi! How can we help?','bubble'); log.append(greeting);
      for(const m of messages) {
        const bubble=el('div',null,`bubble ${m.senderType==='customer'?'customer':''}`);
        if (config?.showAgentAvatar !== false || m.senderType==='customer') bubble.append(el('span',m.senderType==='customer'?'You':m.senderType==='agent'?'Support team':'AI assistant','speaker'));
        bubble.append(document.createTextNode(m.content)); const at=new Date(m.createdAt);if(!Number.isNaN(at.getTime()))bubble.append(el('time',at.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),'stamp'));log.append(bubble);
      }
      log.dataset.ids=ids; if (oldScroll<100 || previous===undefined) log.scrollTop=log.scrollHeight;
    }
    const wasActive=panel.hasAttribute('data-active');identity.hidden=!!session;panel.toggleAttribute('data-active',!!session);if(session&&!wasActive)requestAnimationFrame(()=>{log.scrollTop=log.scrollHeight});emailLabel.querySelector('span').textContent=config?.requireEmail?'Email address':'Email address (optional)';
    name.required=!session; email.required=!session && !!config?.requireEmail;
    reset.hidden=!session; reset.disabled=busy;
    const closed=conversationStatus==='closed'; send.disabled=busy || closed || !config; message.disabled=busy || closed || !config;
    sendText.textContent=busy?'Sending…':session?'Send message':'Start conversation';send.setAttribute('aria-label',sendText.textContent);message.placeholder=session?'Write a message…':'How can we help you?';
  }
  function apply(data) { messages=Array.isArray(data.messages)?data.messages:[]; conversationStatus=data.conversation.status; render(); setStatus(conversationStatus==='pending'?'Your conversation is in the human support queue.':conversationStatus==='closed'?'Conversation closed. Start a new one if needed.':'',conversationStatus==='pending'?'pending':''); }
  async function sync() {
    if (!session || busy || !open || document.hidden || syncing) return;
    const current=session, version=epoch; syncing=true;
    try { const data=await request(`/conversations/${current.id}`); if (session===current && !busy && version===epoch) apply(data); }
    catch(e) { if(session===current && !busy && version===epoch) setStatus(e.status===401?'Session expired. Start a new conversation to continue.':'Unable to refresh chat. Please retry later.','error'); }
    finally { syncing=false; }
  }
  let syncing=false, epoch=0;
  function toggle(value) { open=value; panel.hidden=!value; launch.setAttribute('aria-expanded',String(value)); if(value){ render(); (session?message:name).focus(); void sync(); if(!poll) poll=setInterval(sync,12000); } else { clearInterval(poll); poll=null; launch.focus(); } }
  launch.addEventListener('click',()=>toggle(!open)); close.addEventListener('click',()=>toggle(false));
  panel.addEventListener('keydown',e=>{ if(e.key==='Escape') toggle(false); });
  reset.addEventListener('click',()=>{ if(busy || !confirm('Start a new conversation? This browser will lose access to the previous visitor session.')) return; remember(null); messages=[]; conversationStatus='open'; delete log.dataset.ids; setStatus(''); render(); name.focus(); });
  form.addEventListener('submit',async e=>{
    e.preventDefault(); if(busy || !config || !message.value.trim() || conversationStatus==='closed')return;
    busy=true; epoch++; render(); setStatus('Sending your message…');
    try {
      const text=message.value.trim();
      const data=session?await request(`/conversations/${session.id}/messages`,{method:'POST',body:JSON.stringify({content:text})}):await request('/conversations',{method:'POST',body:JSON.stringify({customer:{displayName:name.value.trim(),email:email.value.trim()||null},initialMessage:text})});
      if(!session) remember({id:data.conversation.id,token:data.visitorToken});
      message.value=''; apply(data);
    } catch(e) { setStatus(e.status===401?'Session expired. Start a new conversation.':`${e.message}. A message may already have been received; check before retrying.`,'error'); }
    finally { busy=false; render(); if(open && session && conversationStatus!=='closed')message.focus(); }
  });
  request('/config').then(c=>{
    config=c; restore();
    host.dataset.position=c.position==='bottom-left'?'bottom-left':'bottom-right';
    if(/^#[a-fA-F0-9]{6}$/.test(c.primaryColor)){host.style.setProperty('--accent',c.primaryColor);host.style.setProperty('--on-accent',contrast(c.primaryColor));}
    const dark=c.theme==='dark'||(c.theme==='system'&&matchMedia('(prefers-color-scheme: dark)').matches); if(dark)host.setAttribute('data-dark','');
    title.textContent=c.title||'Customer support'; subtitle.textContent=c.subtitle||''; launchText.textContent=c.title||'Chat with us'; launch.disabled=false; render();
  }).catch(()=>{ host.remove(); });
})();
