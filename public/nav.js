(async()=>{
  const me=await fetch('/api/me').then(r=>r.ok?r.json():null).catch(()=>null);
  const n=document.getElementById('nav'); if(!n) return;
  n.innerHTML=`<a class="logo" href="/"><span>Assign<b>Loop</b></span></a><span class="sp"></span>`+(me
    ?`<a href="/dashboard">Dashboard</a><a href="/new" class="btn sm">New</a><a href="#" id="lo">Log out</a>`
    :(()=>{const k=new URLSearchParams(location.search).get('key')||'';
      // "Do not share it" is true of a teacher's own key and false of a read-only link, which the
      // landing page hands to every visitor. Saying both on the same page contradicted itself.
      if(!k) return `<a href="/login">Log in</a><a href="/signup" class="btn sm">Sign up free</a>`;
      if(String(k).startsWith('ro-')) return `<a href="/login">Log in</a>`;
      return `<a href="/login">Log in</a><span class="mute" style="font-size:12.5px">Private teacher link. Do not share it.</span>`;})());
  const lo=document.getElementById('lo'); if(lo) lo.onclick=async e=>{e.preventDefault();await fetch('/api/logout',{method:'POST'});location.href='/';};
  window.ME=me; document.dispatchEvent(new Event('me'));
})();
(()=>{const m=document.querySelector('meta[name="ia-build"]');if(!m)return;const b=m.getAttribute('content'),sha=m.dataset.sha||'',at=m.dataset.at||'',boot=m.dataset.boot||'';document.documentElement.dataset.build=b;console.log('[ia] build',b,sha,at,'boot',boot);if(!/[?&]build=1/.test(location.search))return;const d=document.createElement('div');d.className='ia-build';d.style.cssText='position:fixed;left:8px;bottom:8px;z-index:9999;background:#111;color:#fff;font:12px/1.4 system-ui;padding:4px 8px;border-radius:6px;opacity:.92;pointer-events:none';d.textContent='build '+b+' '+sha+(at?' '+at.replace(/\.\d+Z$/,'Z'):'');document.body.appendChild(d);})();
