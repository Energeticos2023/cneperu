(()=>{
 'use strict';
 const URL='https://ihwxxnhonvcsofwuotcy.supabase.co',KEY='sb_publishable_vL4n1-i0s-a4mjFpVCUUfg_WvwZ0Ow5',API=URL+'/functions/v1/cnep-membership';
 const $=id=>document.getElementById(id),message=$('adminMessage');
 let token='',offset=0,loading=false;
 const fragment=new URLSearchParams(location.hash.slice(1));let setupToken=fragment.get('activar')||'';
 if(setupToken){history.replaceState(null,'',location.pathname);$('setup').hidden=false;$('login').hidden=true;}
 function signOut(){token='';try{sessionStorage.removeItem('cnep-admin');}catch{}$('dashboard').hidden=true;$('login').hidden=false;$('requests').replaceChildren();$('password').value='';}
 async function request(path,options={}){
  const response=await fetch(API+path,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...options.headers},signal:AbortSignal.timeout(20000)});
  const result=await response.json();if(response.status===401){signOut();throw new Error('Tu sesión terminó. Vuelve a ingresar.');}
  if(!response.ok)throw new Error(result.error||'No se pudo completar la operación.');return result;
 }
 async function auth(path,data){
  const response=await fetch(URL+'/auth/v1/'+path,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
  const result=await response.json();if(!response.ok)throw new Error('No pudimos ingresar. Comprueba tu contraseña o espera unos minutos antes de volver a intentar.');return result;
 }
 function element(tag,text,className){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;}
 async function load(){
  if(loading)return;loading=true;message.textContent='Cargando solicitudes…';$('refresh').disabled=true;$('previous').disabled=true;$('more').disabled=true;
  try{
   const result=await request('/requests?estado='+$('estado').value+'&offset='+offset);$('requests').replaceChildren();
   for(const row of result.requests){
    const card=element('article',undefined,'admin-card');card.append(element('h2',row.nombre));
    card.append(element('p',row.perfil+' · '+row.especialidad));card.append(element('p',row.ciudad+', '+row.region+' · '+(row.experiencia||'Experiencia por confirmar'),'admin-meta'));
    card.append(element('p','Recibida: '+new Date(row.created_at).toLocaleString('es-PE',{timeZone:'America/Lima'}),'admin-meta'));
    const contact=element('p',undefined,'admin-contact');
    if(row.celular){const phone=element('a','WhatsApp: '+row.celular);phone.href='https://wa.me/51'+row.celular;phone.target='_blank';phone.rel='noopener noreferrer';contact.append(phone);}
    if(row.correo){contact.append(document.createTextNode(' · '));const mail=element('a',row.correo);mail.href='mailto:'+row.correo;contact.append(mail);}card.append(contact);
    card.append(element('p',row.publicar?'Autorizó aparecer en el directorio público.':'Membresía privada: no autorizó publicar su perfil.','admin-private'));
    if(row.estado==='pendiente'){
     const actions=element('div',undefined,'admin-actions'),label=element('label','Nivel que validas '),level=element('select');level.setAttribute('aria-label','Nivel validado de '+row.nombre);
     for(const value of ['Ingeniero','Titulado','Bachiller','Empírico','Estudiante','Empresa']){const opt=element('option',value);opt.value=value;opt.selected=value===row.nivel;level.append(opt);}label.append(level);actions.append(label);
     for(const [state,text,cls] of [['aprobado','Aceptar miembro','admin-approve'],['rechazado','Rechazar','admin-reject']]){
      const button=element('button',text,cls);button.type='button';button.addEventListener('click',async()=>{
       if(!confirm((state==='aprobado'?'¿Aceptar a ':'¿Rechazar la solicitud de ')+row.nombre+'?'))return;
       actions.querySelectorAll('button,select').forEach(n=>n.disabled=true);message.textContent='Guardando decisión…';
       try{await request('/decision',{method:'POST',body:JSON.stringify({id:row.id,estado:state,nivel:level.value})});await load();message.textContent=state==='aprobado'?(row.publicar?'Miembro aceptado. Su perfil ya está disponible en el directorio.':'Miembro aceptado. Su membresía es privada por elección del solicitante.'):'Solicitud rechazada.';}
       catch(error){message.textContent=error.message;actions.querySelectorAll('button,select').forEach(n=>n.disabled=false);}
      });actions.append(button);
     }card.append(actions);
    }else card.append(element('p','Estado: '+row.estado+' · Nivel: '+row.nivel));
    $('requests').append(card);
   }
   $('pageInfo').textContent=result.requests.length?'Mostrando '+(offset+1)+' a '+(offset+result.requests.length):'No hay solicitudes en este estado.';
   $('previous').disabled=offset===0;$('more').disabled=!result.more;message.textContent='';
  }catch(error){message.textContent=error.message;$('requests').replaceChildren();}
  finally{loading=false;$('refresh').disabled=false;}
 }
 $('loginForm').addEventListener('submit',async event=>{
  event.preventDefault();const button=event.submitter;button.disabled=true;message.textContent='Comprobando acceso…';
  try{const session=await auth('token?grant_type=password',{email:$('email').value,password:$('password').value});token=session.access_token;await request('/requests?estado=pendiente&offset=0');try{sessionStorage.setItem('cnep-admin',token);}catch{}$('password').value='';$('login').hidden=true;$('dashboard').hidden=false;offset=0;await load();}
  catch(error){signOut();message.textContent=error.message;}finally{button.disabled=false;}
 });
 $('setupForm').addEventListener('submit',async event=>{
  event.preventDefault();if($('newPassword').value!==$('repeatPassword').value){message.textContent='Las contraseñas no coinciden.';return;}
  const button=event.submitter;button.disabled=true;message.textContent='Creando tu acceso privado…';
  try{await request('/setup',{method:'POST',body:JSON.stringify({token:setupToken,password:$('newPassword').value})});setupToken='';$('setupForm').reset();$('setup').hidden=true;$('login').hidden=false;message.textContent='Acceso creado. Ingresa con tu correo y tu nueva contraseña.';}
  catch(error){message.textContent=error.message;}finally{button.disabled=false;}
 });
 $('logout').addEventListener('click',async()=>{try{await fetch(URL+'/auth/v1/logout',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+token}});}finally{signOut();message.textContent='Sesión cerrada.';}});
 $('estado').addEventListener('change',()=>{offset=0;load();});$('refresh').addEventListener('click',load);$('previous').addEventListener('click',()=>{offset=Math.max(0,offset-50);load();});$('more').addEventListener('click',()=>{offset+=50;load();});
 if(!setupToken){try{token=sessionStorage.getItem('cnep-admin')||'';}catch{}if(token){$('login').hidden=true;$('dashboard').hidden=false;load();}}
})();
