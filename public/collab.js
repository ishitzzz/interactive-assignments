const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function initCollab({ post, me, rid, relay }) {
  let S = null, ice = null, local = null, camTrack = null, inVoice = false, pending = false, micOn = false, camOn = false, failed = '';
  const links = new Map();
  const speak = new Map();
  let ac = null, statT = null, qualT = null, lastQ = 0;
  const ev = (type, data, qid) => post('cev', { type, data, qid }).catch(() => {});
  const dock = document.createElement('div');
  dock.id = 'gdock'; dock.className = 'sans'; dock.setAttribute('aria-label', 'Group');
  dock.style.cssText = 'position:fixed;left:12px;bottom:84px;z-index:60;width:min(300px,calc(100vw - 24px));background:#fff;border:1px solid #dfe3ee;border-radius:14px;box-shadow:0 6px 24px rgba(20,30,60,.16);font-size:14px;color:#21242c';
  const prop = document.createElement('div');
  prop.id = 'gprop'; prop.className = 'sans'; prop.hidden = true;
  prop.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:84px;z-index:61;width:min(460px,calc(100vw - 24px));background:#fff;border:2px solid #1865f2;border-radius:14px;box-shadow:0 6px 24px rgba(20,30,60,.2);padding:12px 14px;font-size:15px';
  const media = document.createElement('div'); media.style.cssText = 'display:none';
  document.body.append(dock, prop, media);

  const gv = () => S && S.group;
  const curQ = () => S && S.blocks && S.blocks[S.idx];

  function level(analyser, buf) { analyser.getByteTimeDomainData(buf); let m = 0; for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i] - 128)); return m / 128; }
  function watchSpeaking(name, stream) {
    try {
      ac ??= new (window.AudioContext || window.webkitAudioContext)();
      const src = ac.createMediaStreamSource(stream); const an = ac.createAnalyser(); an.fftSize = 512; src.connect(an);
      const buf = new Uint8Array(an.fftSize); const st = { on: false, since: 0, t: setInterval(() => {
        const l = level(an, buf); const now = Date.now();
        if (l > 0.08) { st.since = now; if (!st.on) { st.on = true; if (name === me) ev('speaking_started', {}, curQ()?.bid); paint(); } }
        else if (st.on && now - st.since > 700) { st.on = false; if (name === me) ev('speaking_stopped', {}, curQ()?.bid); paint(); }
      }, 150) };
      speak.get(name)?.stop?.(); st.stop = () => { clearInterval(st.t); try { src.disconnect(); } catch {} };
      speak.set(name, st);
    } catch {}
  }

  async function getIce() {
    if (ice) return ice;
    try { const r = await post('ice', {}); const j = await r.json(); ice = j.iceServers || []; } catch { ice = [{ urls: 'stun:stun.l.google.com:19302' }]; }
    return ice;
  }

  function mk(peer) {
    let L = links.get(peer); if (L) return L;
    const pc = new RTCPeerConnection({ iceServers: ice, iceTransportPolicy: relay ? 'relay' : 'all' });
    L = { peer, pc, pend: [], remote: false, audio: null, video: null, stats: { ice: '', rtt: 0, loss: 0, sent: 0, recv: 0, vsent: 0 }, last: { sent: 0, recv: 0, t: 0, lost: 0, pk: 0 }, bad: 0 };
    links.set(peer, L);
    if (local) local.getAudioTracks().forEach((t) => pc.addTrack(t, local));
    else pc.addTransceiver('audio', { direction: 'recvonly' });
    L.vt = pc.addTransceiver('video', { direction: 'sendrecv' });
    if (camTrack) L.vt.sender.replaceTrack(camTrack).then(() => capVideo(L)).catch(() => {});
    pc.onicecandidate = (e) => { if (e.candidate) post('rtc', { to: peer, kind: 'gice', data: e.candidate }).catch(() => {}); };
    pc.ontrack = (e) => {
      if (e.track.kind === 'audio') {
        if (!L.audio) { L.audio = document.createElement('audio'); L.audio.autoplay = true; L.audio.playsInline = true; media.append(L.audio); }
        L.audio.srcObject = new MediaStream([e.track]); L.audio.play().catch(() => {}); watchSpeaking(peer, new MediaStream([e.track]));
      } else {
        if (!L.video) { L.video = document.createElement('video'); L.video.autoplay = true; L.video.muted = true; L.video.playsInline = true; L.video.style.cssText = 'width:100%;border-radius:8px;background:#000;display:none'; }
        L.video.srcObject = new MediaStream([e.track]);
        e.track.onunmute = () => { L.video.style.display = 'block'; L.video.play().catch(() => {}); paint(); };
        e.track.onmute = () => { L.video.style.display = 'none'; paint(); };
      }
    };
    pc.oniceconnectionstatechange = () => {
      const s = pc.iceConnectionState;
      if (s === 'failed') { failed = 'Voice unavailable on this network, use text chat.'; ev('media_failed', { reason: 'ice_failed', peer }); paint(); }
      if (s === 'connected' || s === 'completed') { failed = ''; ev('link_state', { peer, state: s }); paint(); }
    };
    return L;
  }

  async function offerTo(peer) {
    const L = mk(peer); const o = await L.pc.createOffer(); await L.pc.setLocalDescription(o);
    post('rtc', { to: peer, kind: 'goffer', data: L.pc.localDescription }).catch(() => {});
  }
  async function flush(L) { L.remote = true; for (const c of L.pend.splice(0)) try { await L.pc.addIceCandidate(c); } catch {} }
  function drop(peer) { const L = links.get(peer); if (!L) return; try { L.pc.close(); } catch {} L.audio?.remove(); links.delete(peer); speak.get(peer)?.stop?.(); speak.delete(peer); paint(); }

  async function onRtc(m) {
    if (!inVoice || m.from === me || (m.to && m.to !== me) || !String(m.kind).startsWith('g')) return;
    const peer = m.from;
    try {
      if (m.kind === 'ghello' || m.kind === 'ghi') {
        if (m.kind === 'ghello') post('rtc', { to: peer, kind: 'ghi' }).catch(() => {});
        if (me < peer && !links.has(peer)) await offerTo(peer);
      } else if (m.kind === 'goffer') {
        const L = mk(peer); await L.pc.setRemoteDescription(m.data); await flush(L);
        const vt = L.pc.getTransceivers().find((t) => t.mid && t.receiver.track.kind === 'video'); if (vt) { vt.direction = 'sendrecv'; L.vt = vt; if (camTrack) { await vt.sender.replaceTrack(camTrack); capVideo(L); } }
        const a = await L.pc.createAnswer(); await L.pc.setLocalDescription(a); post('rtc', { to: peer, kind: 'ganswer', data: L.pc.localDescription }).catch(() => {});
      } else if (m.kind === 'ganswer') {
        const L = links.get(peer); if (L && L.pc.signalingState === 'have-local-offer') { await L.pc.setRemoteDescription(m.data); await flush(L); }
      } else if (m.kind === 'gice') {
        const L = links.get(peer); if (!L) return;
        if (L.remote) try { await L.pc.addIceCandidate(m.data); } catch {} else L.pend.push(m.data);
      } else if (m.kind === 'gbye') drop(peer);
    } catch (e) { ev('media_failed', { reason: 'signal_' + String(e.name || 'error').slice(0, 20), peer }); }
  }

  function capVideo(L) {
    try { const p = L.vt.sender.getParameters(); p.encodings = p.encodings?.length ? p.encodings : [{}]; p.encodings[0].maxBitrate = 250000; p.encodings[0].maxFramerate = 15; L.vt.sender.setParameters(p).catch(() => {}); } catch {}
  }

  async function join() {
    if (inVoice || pending) return;
    failed = ''; pending = true; paint();
    if (!navigator.mediaDevices || !window.RTCPeerConnection) { failed = 'This browser cannot do voice. Use the text chat.'; pending = false; paint(); return; }
    try {
      local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      failed = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'Microphone is blocked. Allow it in your browser settings, or use the text chat.' : e && e.name === 'NotFoundError' ? 'No microphone found. Use the text chat, or plug one in.' : 'Could not start the microphone. Use the text chat.';
      ev('media_failed', { reason: 'mic_' + String(e && e.name).slice(0, 24) }); pending = false; paint(); return;
    }
    local.getAudioTracks().forEach((t) => { t.enabled = false; }); micOn = false;
    await getIce(); inVoice = true; pending = false; watchSpeaking(me, local);
    post('rtc', { kind: 'ghello' }).catch(() => {});
    statT = setInterval(poll, 3000); paint();
  }
  function leave() {
    if (!inVoice) return;
    post('rtc', { kind: 'gbye' }).catch(() => {});
    for (const p of [...links.keys()]) drop(p);
    local?.getTracks().forEach((t) => t.stop()); camTrack?.stop(); local = null; camTrack = null; inVoice = false;
    if (micOn) ev('mic_off', {}); if (camOn) ev('cam_off', {}); micOn = false; camOn = false;
    speak.get(me)?.stop?.(); speak.delete(me); clearInterval(statT); statT = null; paint();
  }
  function setMic(on) {
    if (!local || (on && gv()?.muted?.[me])) return;
    local.getAudioTracks().forEach((t) => { t.enabled = on; }); if (on !== micOn) ev(on ? 'mic_on' : 'mic_off', {}, curQ()?.bid); micOn = on; paint();
  }
  async function setCam(on) {
    if (!inVoice) return;
    if (on) {
      if (!gv()?.video) return;
      try { const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 15 } } }); camTrack = s.getVideoTracks()[0]; }
      catch (e) { failed = e && e.name === 'NotAllowedError' ? 'Camera is blocked. Voice still works.' : 'No camera found. Voice still works.'; ev('media_failed', { reason: 'cam_' + String(e && e.name).slice(0, 24) }); paint(); return; }
      for (const L of links.values()) { await L.vt.sender.replaceTrack(camTrack); capVideo(L); }
      camOn = true; ev('cam_on', {}, curQ()?.bid);
    } else {
      for (const L of links.values()) await L.vt.sender.replaceTrack(null).catch(() => {});
      camTrack?.stop(); camTrack = null; if (camOn) ev('cam_off', {}, curQ()?.bid); camOn = false;
    }
    paint();
  }

  async function poll() {
    let worst = null;
    for (const L of links.values()) {
      try {
        const rep = await L.pc.getStats(); const byId = new Map(); rep.forEach((r) => byId.set(r.id, r));
        let sel = null; rep.forEach((r) => { if (r.type === 'transport' && r.selectedCandidatePairId) sel = byId.get(r.selectedCandidatePairId); });
        if (!sel) rep.forEach((r) => { if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') sel = r; });
        let sent = 0, recv = 0, vsent = 0, lost = 0, pk = 0, jit = 0;
        rep.forEach((r) => {
          if (r.type === 'outbound-rtp') { sent += r.bytesSent || 0; if (r.kind === 'video') vsent += r.bytesSent || 0; }
          if (r.type === 'inbound-rtp') { recv += r.bytesReceived || 0; lost += r.packetsLost || 0; pk += r.packetsReceived || 0; jit = Math.max(jit, r.jitter || 0); }
        });
        if (sel) { const lc = byId.get(sel.localCandidateId), rc = byId.get(sel.remoteCandidateId); L.stats.ice = [lc?.candidateType, rc?.candidateType].includes('relay') ? 'relay' : (lc?.candidateType || ''); L.stats.local = lc?.candidateType || ''; L.stats.remote = rc?.candidateType || ''; L.stats.rtt = Math.round((sel.currentRoundTripTime || 0) * 1000); }
        const dl = lost - L.last.lost, dp = pk - L.last.pk; L.stats.loss = dp + dl > 0 ? Math.round(1000 * dl / (dp + dl)) / 10 : 0;
        L.stats.sent = sent; L.stats.recv = recv; L.stats.vsent = vsent; L.stats.jitter = Math.round(jit * 1000);
        L.last = { sent, recv, t: Date.now(), lost, pk };
        const bad = L.stats.loss > 10 || L.stats.rtt > 400; L.bad = bad ? L.bad + 1 : 0;
        if (!worst || L.bad > worst.bad) worst = L;
      } catch {}
    }
    if (camOn && worst && worst.bad >= 2) { await setCam(false); failed = 'Video turned off because the connection is weak. Audio is still on.'; ev('media_failed', { reason: 'video_degraded', loss: worst.stats.loss, rtt: worst.stats.rtt }); paint(); }
    if (Date.now() - lastQ > 15000 && links.size) { lastQ = Date.now(); for (const L of links.values()) ev('conn_quality', { peer: L.peer, ice: L.stats.ice, rtt: L.stats.rtt, loss: L.stats.loss, kbps_out: Math.round(L.stats.sent / 1000) }); }
    paint();
  }

  function paint() {
    const g = gv();
    if (!g || !g.enabled) { dock.style.display = 'none'; prop.hidden = true; return; }
    dock.style.display = '';
    const members = (S.members || []).filter((m) => (g.assigned || []).includes(m.name));
    const rows = (g.assigned || []).map((n) => {
      const on = members.find((m) => m.name === n)?.online; const sp = speak.get(n)?.on; const mu = g.muted?.[n]; const rm = g.removed?.[n];
      return `<div style="display:flex;align-items:center;gap:8px;padding:3px 0"><i style="width:10px;height:10px;border-radius:50%;background:${sp ? '#16a34a' : on ? '#9aa3b5' : '#dfe3ee'};box-shadow:${sp ? '0 0 0 3px rgba(22,163,74,.25)' : 'none'}"></i><span style="flex:1">${esc(n)}${n === me ? ' (you)' : ''}</span><span class="mute" style="font-size:12px">${rm ? 'removed' : mu ? 'muted by teacher' : on ? '' : 'offline'}</span></div>`;
    }).join('');
    const vids = [...links.values()].filter((L) => L.video && L.video.style.display !== 'none').map((L) => `<div data-v="${esc(L.peer)}" style="margin-top:6px"></div>`).join('');
    const btn = (id, t, on) => `<button id="${id}" class="ghost" style="min-height:44px;padding:6px 12px;${on ? 'background:#1865f2;color:#fff;border-color:#1865f2' : ''}">${t}</button>`;
    let ctl = '';
    if (g.voice) {
      if (g.removed?.[me]) ctl = '<p class="mute" style="margin:6px 0">Your teacher removed you from this group.</p>';
      else if (pending) ctl = '<button id="gjoin" class="ghost" disabled style="min-height:44px;padding:6px 12px">Waiting for microphone...</button><p role="status" class="mute" style="margin:6px 0;font-size:13px;width:100%">Allow the microphone if your browser asks.</p>';
      else if (!inVoice) ctl = btn('gjoin', 'Join voice (mic starts off)');
      else ctl = btn('gmic', micOn ? 'Mute' : 'Unmute', micOn) + (g.video ? btn('gcam', camOn ? 'Camera off' : 'Camera on', camOn) : '') + btn('gleave', 'Leave voice');
    } else ctl = '<p class="mute" style="margin:6px 0;font-size:13px">Voice is off. Use the chat.</p>';
    dock.innerHTML = `<div style="padding:10px 12px"><b>${esc(g.name)}</b><div style="margin-top:4px">${rows}</div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${ctl}</div>${failed ? `<p role="status" style="margin:6px 0 0;color:#7a4a00;font-size:13px">${esc(failed)}</p>` : ''}${vids}</div>`;
    dock.querySelectorAll('[data-v]').forEach((h) => { const L = links.get(h.dataset.v); if (L?.video) h.append(L.video); });
    const $ = (id) => dock.querySelector('#' + id);
    if ($('gjoin')) $('gjoin').onclick = join; if ($('gleave')) $('gleave').onclick = leave;
    if ($('gmic')) { $('gmic').onclick = () => setMic(!micOn); $('gmic').disabled = !!g.muted?.[me]; }
    if ($('gcam')) $('gcam').onclick = () => setCam(!camOn);
    paintProp();
  }

  function paintProp() {
    const g = gv(); const q = curQ();
    if (!g || !q || q.type !== 'question' || S.answers?.[q.bid]?.correct) { prop.hidden = true; return; }
    const P = g.prop?.[q.bid];
    if (!P) { prop.hidden = true; return; }
    const present = new Set((S.members || []).filter((m) => m.online).map((m) => m.name)); present.add(P.by); present.add(me); const n = present.size;
    const yes = [...present].filter((m) => P.votes[m] === true).length; const mine = P.votes[me];
    prop.hidden = false;
    prop.innerHTML = `<div><b>${esc(P.by === me ? 'You propose' : P.by + ' proposes')}:</b> ${esc(q.options[P.option]?.text || '')}</div><div class="mute" style="font-size:13px;margin:4px 0">${yes} of ${n} agree. More than half must agree.</div>` + (P.by === me || mine === true ? '' : `<button id="gag" style="min-height:44px">Agree</button> `) + (P.by === me || mine === false ? '' : `<button id="gdis" class="ghost" style="min-height:44px">Disagree</button>`) + (P.by === me ? '<span class="mute" style="font-size:13px">Waiting for your group.</span>' : mine === true ? '<span class="mute" style="font-size:13px">You agreed.</span>' : mine === false ? '<span class="mute" style="font-size:13px">You disagreed.</span>' : '');
    const vote = (agree) => post('act', { type: 'vote', qid: q.bid, agree }).catch(() => {});
    if (prop.querySelector('#gag')) prop.querySelector('#gag').onclick = () => vote(true);
    if (prop.querySelector('#gdis')) prop.querySelector('#gdis').onclick = () => vote(false);
  }

  function onState(s) {
    S = s; const g = gv();
    if (g && (!g.enabled || !g.voice || g.removed?.[me]) && inVoice) leave();
    if (g?.muted?.[me] && micOn) setMic(false);
    for (const p of [...links.keys()]) { const m = (S.members || []).find((x) => x.name === p); if (m && !m.online) drop(p); }
    paint();
  }
  window.addEventListener('beforeunload', () => { if (inVoice) post('rtc', { kind: 'gbye' }); });
  return {
    onState, onRtc, join, leave, setMic, setCam,
    snapshot: () => ({ inVoice, micOn, camOn, links: [...links.values()].map((L) => ({ peer: L.peer, state: L.pc.iceConnectionState, ...L.stats })) }),
  };
}
