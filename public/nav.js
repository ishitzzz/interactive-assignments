(async()=>{
  const me=await fetch('/api/me').then(r=>r.ok?r.json():null).catch(()=>null);
  const n=document.getElementById('nav'); if(!n) return;
  n.innerHTML=`<a class="logo" href="/"><span>Assign<b>Loop</b></span></a><span class="sp"></span>`+(me
    ?`<a href="/dashboard">Dashboard</a><a href="/new" class="btn sm">New</a><a href="#" id="lo">Log out</a>`
    :new URLSearchParams(location.search).get('key')?`<a href="/dashboard">Open dashboard</a><span class="mute" style="font-size:12.5px">Private teacher link. Do not share it.</span>`:`<a href="/login">Log in</a><a href="/signup" class="btn sm">Sign up free</a>`);
  const lo=document.getElementById('lo'); if(lo) lo.onclick=async e=>{e.preventDefault();await fetch('/api/logout',{method:'POST'});location.href='/';};
  window.ME=me; document.dispatchEvent(new Event('me'));
})();
