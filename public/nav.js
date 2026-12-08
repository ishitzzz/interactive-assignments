(async()=>{
  const me=await fetch('/api/me').then(r=>r.ok?r.json():null).catch(()=>null);
  const n=document.getElementById('nav'); if(!n) return;
  n.innerHTML=`<a class="logo" href="/"><span>Assign<b>Loop</b></span></a><span class="sp"></span>`+(me
    ?`<a href="/dashboard">Dashboard</a><a href="/new" class="btn sm">New assignment</a><a href="#" id="lo">Log out (${me.name.split(' ')[0].replace(/[<>&]/g,'')})</a>`
    :`<a href="/login">Log in</a><a href="/signup" class="btn sm">Sign up free</a>`);
  const lo=document.getElementById('lo'); if(lo) lo.onclick=async e=>{e.preventDefault();await fetch('/api/logout',{method:'POST'});location.href='/';};
  window.ME=me; document.dispatchEvent(new Event('me'));
})();
