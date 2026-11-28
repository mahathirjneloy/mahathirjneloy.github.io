/* nsu-cursor: custom pointer shared by every page */
(function(){
if(window.__nsuCursor)return;window.__nsuCursor=true;
if(!window.matchMedia||!matchMedia('(hover:hover) and (pointer:fine)').matches)return;
var HOT='a,button,summary,select,[role=button],input[type=checkbox],input[type=radio],input[type=range],input[type=submit],input[type=button],.photo,.pill,.game,.file';
var TXT='textarea,[contenteditable="true"],input:not([type]),input[type=text],input[type=search],input[type=number],input[type=email],input[type=tel],input[type=url],input[type=password]';
var old=document.getElementById('cur');if(old&&old.parentNode)old.parentNode.removeChild(old);
var c=document.createElement('div');c.id='cur';c.setAttribute('aria-hidden','true');
c.innerHTML='<svg viewBox="0 0 24 28" fill="none" aria-hidden="true">'
 +'<circle class="ring" cx="2" cy="2" r="9"/>'
 +'<path class="pin" d="M2 8H.2M2 13H.2M2 18H.2"/>'
 +'<path class="body" d="M2 2V22.5L7.4 17.6L11 25.8L14.6 24.3L11 16.3H18Z"/>'
 +'<path class="trace" d="M5.3 8.4V15.2"/><circle class="via" cx="5.3" cy="7.6" r="1"/>'
 +'</svg>';
document.body.appendChild(c);
var de=document.documentElement,x=-100,y=-100,on=false,lt=null,raf=0;
function draw(){raf=0;c.style.transform='translate3d('+x+'px,'+y+'px,0)'}
document.addEventListener('mousemove',function(e){
 x=e.clientX;y=e.clientY;
 if(!on){on=true;de.classList.add('nocur');c.classList.add('on')}
 var t=e.target;
 if(t!==lt){lt=t;var tx=!!(t.closest&&t.closest(TXT));
  c.classList.toggle('txt',tx);c.classList.toggle('hot',!tx&&!!(t.closest&&t.closest(HOT)))}
 if(!raf)raf=requestAnimationFrame(draw);
},{passive:true});
de.addEventListener('mouseleave',function(){on=false;c.classList.remove('on')});
document.addEventListener('mousedown',function(){c.classList.add('down')});
document.addEventListener('mouseup',function(){c.classList.remove('down')});
})();
