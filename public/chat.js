const EMOJI = ['😀','😂','😍','🤔','👍','👏','🎉','🔥','💡','😮','😅','🙌','❤️','✅','❓','🧠'];
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };
const css = `
#cd{position:fixed;right:16px;bottom:16px;z-index:60;font-family:Lato,Lato,system-ui,sans-serif}
#cd *{box-sizing:border-box}
#cdb{background:#1865f2;color:#fff;border:0;border-radius:24px;height:48px;padding:0 20px;font-size:16px;font-weight:700;cursor:pointer;box-shadow:0 2px 8px rgba(33,36,44,.25);display:flex;align-items:center;gap:8px}
#cdb:hover{background:#1b4eb8}#cdb b{background:#d92916;border-radius:10px;font-size:12px;padding:1px 7px}
#cdp{display:none;width:360px;height:520px;max-height:calc(100vh - 32px);background:#fff;border:1px solid #dfe1e5;border-radius:8px;box-shadow:0 8px 24px rgba(33,36,44,.2);flex-direction:column;overflow:hidden}
#cd.open #cdp{display:flex}#cd.open #cdb{display:none}
#cdh{background:#0b2149;color:#fff;padding:0 8px 0 16px;height:48px;display:flex;align-items:center;gap:6px;flex:none}
#cdh h3{margin:0;font-size:16px;font-weight:700;flex:1}
#cdh button{background:transparent;border:1px solid rgba(255,255,255,.4);color:#fff;border-radius:4px;height:32px;min-width:44px;padding:0 10px;font-size:14px;cursor:pointer}
#cdh button.on{background:#1865f2;border-color:#1865f2}#cdh button.end{background:#d92916;border-color:#d92916}
#cdv{display:none;gap:6px;padding:8px;background:#21242c;flex-wrap:wrap;flex:none}
#cdv video{width:calc(50% - 3px);aspect-ratio:4/3;background:#000;border-radius:4px;object-fit:cover}
#cdv .vt{color:#fff;font-size:13px;padding:6px 10px;background:#3b3e45;border-radius:4px}
#cdm{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#f7f8fa}
.cxm{max-width:85%;font-size:15px;line-height:1.4}.cxm small{display:block;color:#626569;font-size:12px;margin-bottom:2px}
.cxm span{font-family:Lato,"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif;display:inline-block;padding:8px 12px;border-radius:12px;background:#fff;border:1px solid #dfe1e5;color:#21242c;word-break:break-word;white-space:pre-wrap}
.cxm.me{align-self:flex-end;text-align:right}.cxm.me span{background:#1865f2;border-color:#1865f2;color:#fff}
.cxm.bot span{background:#e6f4ea;border-color:#b6dec2}
.cxm .cxs{width:100%;height:320px;border:1px solid #b6dec2;border-radius:8px;background:#fff;margin-top:4px;display:block}
.cs{align-self:center;color:#626569;font-size:13px}
#cde{display:none;flex-wrap:wrap;gap:2px;padding:6px 8px;border-top:1px solid #dfe1e5;background:#fff;flex:none}
#cde.show{display:flex}#cde button{border:0;background:transparent;font-size:22px;width:40px;height:40px;cursor:pointer;border-radius:4px}#cde button:hover{background:#eef2fe}
#cch{display:flex;gap:6px;overflow-x:auto;padding:8px 8px 0;background:#fff;border-top:1px solid #dfe1e5;flex:none;scrollbar-width:none}#cch button{flex:none;min-height:32px;padding:0 12px;border:1px solid #dcdee0;border-radius:16px;background:#fff;color:#1865f2;font:700 13px Lato,system-ui,sans-serif;cursor:pointer}#cch button:hover{border-color:#1865f2;background:#eef4ff}
#chp{display:flex;gap:8px;align-items:flex-start;padding:6px 12px;font-size:12px;color:#626569;background:#fff;flex:none;line-height:1.3}#chp input{margin-top:1px;flex:none}
#cdf{display:flex;gap:6px;padding:8px;border-top:1px solid #dfe1e5;background:#fff;flex:none}
#cdf input{flex:1;height:44px;border:1px solid #626569;border-radius:4px;padding:0 12px;font:inherit;font-size:16px;min-width:0}
#cdf input:focus{outline:2px solid #1865f2;border-color:#1865f2}
#cdf button{height:44px;min-width:44px;border:1px solid #dfe1e5;background:#fff;border-radius:4px;font-size:20px;cursor:pointer}
#cdf button.go{background:#1865f2;border-color:#1865f2;color:#fff;font-size:16px;font-weight:700;padding:0 16px}
#cdt{padding:0 12px 6px;color:#626569;font-size:12px;background:#fff;flex:none}
@media(max-width:600px){#cd{right:0;bottom:0;left:0}#cdb{position:fixed;right:12px;bottom:12px}#cdp{width:100%;height:70vh;border-radius:12px 12px 0 0}}
`;
export function initChat({ post, me, rid, strings, aid: aidOf }) {
  const aid = () => (typeof aidOf === 'function' ? aidOf() : (aidOf || ''));
  const W = (k, d) => String((strings && strings()[k]) || d);
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const root = document.createElement('div'); root.id = 'cd';
  root.innerHTML = `<button id="cdb" aria-label="Open chat"><span id="cdl">Chat</span> <b id="cdn" hidden>0</b></button>
<div id="cdp" role="dialog" aria-label="Chat"><div id="cdh"><h3>${W('chat_title','Chat')}</h3><button id="cinv" title="Copy invite link">${W('chat_invite','Invite')}</button><button id="cva" title="Voice call">${W('chat_voice','Voice')}</button><button id="cvv" title="Video call">${W('chat_video','Video')}</button><button id="cdx" aria-label="Close chat">✕</button></div>
<div id="cdv"></div><div id="cdm" aria-live="polite"></div><div id="cdt">${W('chat_tip','Ask the study helper anything, or tap a suggestion. In a group, start with @helper.')}</div><label id="chp"><input type="checkbox" id="chk" checked> ${W('chat_helper_note','The helper reads this chat and can step in when someone is stuck.')}</label><div id="cde"></div>
<div id="cch" aria-label="Ask the helper"></div><form id="cdf"><button type="button" id="cdj" aria-label="Emoji"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#626569" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/></svg></button><input id="cdi" maxlength="500" placeholder="${W('chat_placeholder','Message')}" autocomplete="off"><button class="go" type="submit">${W('chat_send','Send')}</button></form></div>`;
  document.body.appendChild(root);
  const $ = (id) => root.querySelector('#' + id);
  const seen = new Set(); let unread = 0;
  const rcn = () => document.getElementById('rcn');
  const open = () => { root.classList.add('open'); unread = 0; $('cdn').hidden = true; if (rcn()) rcn().hidden = true; const m = $('cdm'); m.scrollTop = m.scrollHeight; setTimeout(() => $('cdi').focus(), 50); };
  $('cinv').onclick = async () => { const u = location.origin + location.pathname.replace(/\/$/, '') + '?r=' + rid(); try { await navigator.clipboard.writeText(u); $('cinv').textContent = W('chat_copied','Copied'); } catch { prompt('Copy this invite link', u); } setTimeout(() => { $('cinv').textContent = W('chat_invite','Invite'); }, 1500); };
  $('cdb').onclick = open; $('cdx').onclick = () => window.openPanel('');
  $('cde').innerHTML = EMOJI.map((e) => `<button type="button">${e}</button>`).join('');
  $('cdj').onclick = () => $('cde').classList.toggle('show');
  $('cde').onclick = (e) => { if (e.target.tagName === 'BUTTON') { $('cdi').value += e.target.textContent; $('cdi').focus(); } };
  $('cdf').onsubmit = (e) => { e.preventDefault(); const v = $('cdi').value.trim(); if (!v) return; $('cdi').value = ''; post('chat', { text: v, bid: cur.bid }); };
  let cur = {}; let chipKey = '';
  const chips = (st) => {
    cur = st || {}; const key = [st.type, st.answered, st.wrong, st.done].join(); if (key === chipKey) return; chipKey = key;
    let list;
    if (st.type === 'question') list = st.wrong ? [W('chat_why_wrong','Why is this wrong?'), W('chat_simpler','Explain it more simply'), W('chat_example','Give me an example')] : st.answered ? [W('chat_simpler','Explain it more simply'), W('chat_example','Give me an example')] : [W('chat_hint','Give me a hint'), W('chat_simpler','Explain it more simply'), W('chat_example','Give me an example')];
    else if (st.type === 'sim' || st.type === 'graph') list = [W('chat_notice','What should I notice?'), W('chat_simpler','Explain it more simply'), W('chat_example','Give me an example')];
    else list = [W('chat_simpler','Explain it more simply'), W('chat_example','Give me an example'), W('chat_shorter','Make it shorter')];
    $('cch').innerHTML = list.map((t) => `<button type="button">${t}</button>`).join('');
  };
  $('cch').onclick = (e) => { if (e.target.tagName !== 'BUTTON') return; const text = e.target.textContent; post('chat', { text, bid: cur.bid, helper: true }); };
  const add = (m, quiet) => {
    if (seen.has(m.id)) return; seen.add(m.id);
    const d = document.createElement('div'); const mine = m.from === me();
    d.className = 'cxm' + (mine ? ' me' : '') + (m.bot ? ' bot' : '');
    const s = document.createElement('small'); s.textContent = mine ? W('chat_you','You') : (m.bot ? W('chat_helper','Helper (AI)') : m.from); const sp = document.createElement('span'); sp.textContent = m.text;
    if (!mine) d.appendChild(s); d.appendChild(sp);
    // A sim the helper built for this request is shown here, in the conversation, as the working
    // thing itself. It is the same /api/sim route the lesson uses, so it is the same tested sim.
    if (m.sim && m.sim.id && aid()) {
      const f = document.createElement('iframe'); f.className = 'cxs';
      f.title = W('chat_sim_title','Simulation from the helper');
      f.setAttribute('sandbox', 'allow-scripts');
      f.src = '/api/sim/' + aid() + '/' + encodeURIComponent(m.sim.id);
      d.appendChild(f);
    }
    const box = $('cdm'); const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 80; box.appendChild(d);
    if (atEnd || mine) box.scrollTop = box.scrollHeight;
    if (!mine && !quiet && m.kind !== 'proactive' && !root.classList.contains('open')) { unread++; if (rcn()) { rcn().textContent = unread; rcn().hidden = false; } }
  };
  let known = null;
  const note = (t) => { const d = document.createElement('div'); d.className = 'cs'; d.textContent = t; $('cdm').appendChild(d); };
  $('chk').onchange = () => post('chat', { toggle: true, on: $('chk').checked });
  function onState(S) {
    if (S.hp !== undefined && $('chk') && $('chk').checked !== S.hp) $('chk').checked = S.hp;
    for (const m of S.chat || []) add(m, true);
    const names = (S.members || []).filter((x) => x.online).map((x) => x.name);
    if (known) { for (const n of names) if (!known.has(n) && n !== me()) note(W('chat_joined','{name} joined').replace('{name}', n)); for (const n of known) if (!names.includes(n) && n !== me()) note(W('chat_left','{name} left').replace('{name}', n)); }
    known = new Set(names);
  }
  function onChat(m) { add(m); }

  const peers = new Map(); let local = null, inCall = false, wantVideo = false;
  const tile = (name, stream) => {
    let v = $('cdv').querySelector(`[data-n="${CSS.escape(name)}"]`);
    if (!v) { v = document.createElement('video'); v.dataset.n = name; v.autoplay = true; v.playsInline = true; $('cdv').appendChild(v); }
    v.srcObject = stream; v.muted = name === '__me'; $('cdv').style.display = 'flex'; v.play?.().catch(() => {});
  };
  const mkPeer = (name) => {
    if (peers.has(name)) return peers.get(name);
    const pc = new RTCPeerConnection(ICE); peers.set(name, pc);
    local.getTracks().forEach((t) => pc.addTrack(t, local));
    pc.onicecandidate = (e) => { if (e.candidate) post('rtc', { to: name, kind: 'ice', data: e.candidate }); };
    pc.ontrack = (e) => tile(name, e.streams[0]);
    pc.onconnectionstatechange = () => { root.dataset.rtc = pc.connectionState; window.__rtcState = pc.connectionState; if (['failed', 'closed'].includes(pc.connectionState)) drop(name); };
    return pc;
  };
  const drop = (name) => { const pc = peers.get(name); if (pc) { try { pc.close(); } catch {} peers.delete(name); } const v = $('cdv').querySelector(`[data-n="${CSS.escape(name)}"]`); if (v) v.remove(); };
  async function startCall(video) {
    if (inCall) return endCall();
    const btn = $(video ? 'cvv' : 'cva'), label = btn.textContent;
    btn.disabled = true; btn.textContent = video ? 'Waiting for camera...' : 'Waiting for mic...';
    let settled = false;
    const slow = setTimeout(() => { if (!settled) note('Still waiting for ' + (video ? 'camera' : 'microphone') + ' permission. Check the browser prompt, usually near the address bar.'); }, 8000);
    try { local = await navigator.mediaDevices.getUserMedia({ audio: true, video: !!video }); }
    catch (e) { settled = true; clearTimeout(slow); btn.disabled = false; btn.textContent = label; note('Could not use your ' + (video ? 'camera or microphone' : 'microphone') + '. Check browser permission.'); return; }
    settled = true; clearTimeout(slow); btn.disabled = false; btn.textContent = label;
    inCall = true; wantVideo = !!video; $(video ? 'cvv' : 'cva').classList.add('end'); $(video ? 'cvv' : 'cva').textContent = 'End'; $(video ? 'cva' : 'cvv').disabled = true;
    if (video) tile('__me', local);
    note('You joined the call'); post('rtc', { kind: 'hello' });
  }
  function endCall() {
    post('rtc', { kind: 'bye' }); for (const n of [...peers.keys()]) drop(n);
    if (local) local.getTracks().forEach((t) => t.stop()); local = null; inCall = false; $('cdv').innerHTML = ''; $('cdv').style.display = 'none';
    for (const [id, l] of [['cva', 'Voice'], ['cvv', 'Video']]) { const b = $(id); b.classList.remove('end'); b.textContent = l; b.disabled = false; }
    note('You left the call');
  }
  $('cva').onclick = () => startCall(false); $('cvv').onclick = () => startCall(true);
  async function onRtc(m) {
    if (m.from === me()) return; if (m.to && m.to !== me()) return;
    if (m.kind === 'hello') { note(m.from + ' joined the call'); if (!inCall) return; const pc = mkPeer(m.from); const o = await pc.createOffer(); await pc.setLocalDescription(o); post('rtc', { to: m.from, kind: 'offer', data: pc.localDescription }); }
    else if (m.kind === 'offer') { if (!inCall) return; const pc = mkPeer(m.from); await pc.setRemoteDescription(m.data); const a = await pc.createAnswer(); await pc.setLocalDescription(a); post('rtc', { to: m.from, kind: 'answer', data: pc.localDescription }); }
    else if (m.kind === 'answer') { const pc = peers.get(m.from); if (pc && pc.signalingState === 'have-local-offer') await pc.setRemoteDescription(m.data); }
    else if (m.kind === 'ice') { const pc = peers.get(m.from); if (pc) try { await pc.addIceCandidate(m.data); } catch {} }
    else if (m.kind === 'bye') { drop(m.from); note(m.from + ' left the call'); }
  }
  window.addEventListener('beforeunload', () => { if (inCall) post('rtc', { kind: 'bye' }); });
  return { onState, onChat, onRtc, open, chips, show: (v) => { if (v) open(); else root.classList.remove('open'); } };
}
