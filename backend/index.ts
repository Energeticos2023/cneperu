const URL = Deno.env.get('SUPABASE_URL')!;
const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ORIGIN = 'https://energeticos2023.github.io';
const ADMIN_EMAIL = 'energeticos.ryc@gmail.com';
const LEVELS = ['Ingeniero','Titulado','Bachiller','Empírico','Estudiante','Empresa'];
const REGIONS = ['Amazonas','Áncash','Apurímac','Arequipa','Ayacucho','Cajamarca','Callao','Cusco','Huancavelica','Huánuco','Ica','Junín','La Libertad','Lambayeque','Lima','Loreto','Madre de Dios','Moquegua','Pasco','Piura','Puno','San Martín','Tacna','Tumbes','Ucayali'];
const cors = {'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'authorization, content-type, apikey','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
const reply = (data:unknown,status=200) => new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'}});
const sha = async (value:string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(n=>n.toString(16).padStart(2,'0')).join('');
async function db(path:string,method='GET',body?:unknown,prefer?:string) {
 const response = await fetch(URL+'/rest/v1/'+path,{method,headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 if(!response.ok){const error=await response.text(); throw new Error(error.includes('RATE_LIMIT')?'RATE_LIMIT':error.includes('NOT_PENDING')?'NOT_PENDING':'DB_ERROR');}
 return response.status===204?null:response.json();
}
async function admin(req:Request) {
 const bearer=req.headers.get('Authorization')||'';
 if(!bearer.startsWith('Bearer '))throw new Error('UNAUTHORIZED');
 const r=await fetch(URL+'/auth/v1/user',{headers:{apikey:KEY,Authorization:bearer}});
 if(!r.ok)throw new Error('UNAUTHORIZED');
 const user=await r.json();
 const allowed=await db('cnep_admin?user_id=eq.'+encodeURIComponent(user.id)+'&select=user_id');
 if(!allowed.length)throw new Error('FORBIDDEN');
 return user;
}
async function json(req:Request){
 if(Number(req.headers.get('Content-Length')||0)>16000)throw new Error('BAD_REQUEST');
 const raw=await req.text();if(raw.length>16000)throw new Error('BAD_REQUEST');
 try{return JSON.parse(raw);}catch{throw new Error('BAD_REQUEST');}
}
export function validate(data:any) {
 const clean:any={};
 const lengths:any={nombre:[5,120],celular:[9,9],correo:[0,180],region:[2,40],ciudad:[2,100],perfil:[2,100],especialidad:[2,180],experiencia:[0,60]};
 for(const [key,[min,max]] of Object.entries(lengths) as any){
   if(typeof data[key]!=='string')throw new Error('BAD_REQUEST');
   const value=data[key].trim();if(value.length<min||value.length>max)throw new Error('BAD_REQUEST');clean[key]=value;
 }
 if(!/^9\d{8}$/.test(clean.celular)||!REGIONS.includes(clean.region)||!LEVELS.includes(data.nivel)||data.consentimiento!==true||typeof data.publicar!=='boolean'||data.website||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.id))throw new Error('BAD_REQUEST');
 if(clean.correo&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.correo))throw new Error('BAD_REQUEST');
 return {...clean,id:data.id,nivel:data.nivel,publicar:data.publicar,source:data.source==='app'?'app':'web'};
}
export async function handle(req:Request) {
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 const origin=req.headers.get('Origin');
 if(origin&&origin!==ORIGIN)return reply({error:'Origen no permitido.'},403);
 const route=new globalThis.URL(req.url).pathname.split('/').pop();
 const query=new globalThis.URL(req.url).searchParams;
 try {
  if(route==='directory'&&req.method==='GET'){
    const offset=Math.max(0,Math.min(100000,parseInt(query.get('offset')||'0')||0));
    const rows=await db('cnep_requests?estado=eq.aprobado&publicar=eq.true&select=id,nombre,nivel,region,ciudad,especialidad&order=created_at.asc,id.asc&limit=500&offset='+offset);
    return reply({members:rows});
  }
  if(route==='submit'&&req.method==='POST'){
    const data=validate(await json(req));
    const ip=req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||req.headers.get('x-real-ip')||'unknown';
    // Hash salado con secreto del servidor; no se conserva la IP original.
    await db('rpc/cnep_submit','POST',{p_data:data,p_ip:await sha(KEY+':'+ip)});
    return reply({ok:true,message:'Recibimos tu envío. Si ya tenías una solicitud, conservamos la anterior. Coordinación revisará tus datos.'});
  }
  if(route==='setup'&&req.method==='POST'){
    const data=await json(req);
    if(typeof data.token!=='string'||data.token.length<40||typeof data.password!=='string'||data.password.length<12||data.password.length>128)throw new Error('BAD_REQUEST');
    const hash=await sha(data.token);
    // Reclamo condicional de un solo uso. No se confía en correo enviado por cliente.
    const claimed=await db('cnep_admin?email=eq.'+encodeURIComponent(ADMIN_EMAIL)+'&setup_hash=eq.'+hash+'&setup_expires_at=gt.'+encodeURIComponent(new Date().toISOString())+'&setup_claimed_at=is.null','PATCH',{setup_claimed_at:new Date().toISOString()},'return=representation');
    if(!claimed.length)throw new Error('FORBIDDEN');
    let authResponse:Response;
    try{
      authResponse=await fetch(URL+'/auth/v1/admin/users',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:JSON.stringify({email:ADMIN_EMAIL,password:data.password,email_confirm:true})});
    }catch{await db('cnep_admin?email=eq.'+encodeURIComponent(ADMIN_EMAIL),'PATCH',{setup_claimed_at:null});throw new Error('DB_ERROR');}
    if(!authResponse.ok){await db('cnep_admin?email=eq.'+encodeURIComponent(ADMIN_EMAIL),'PATCH',{setup_claimed_at:null});throw new Error('SETUP_ERROR');}
    const created=await authResponse.json();const id=created.id||created.user?.id;
    await db('cnep_admin?email=eq.'+encodeURIComponent(ADMIN_EMAIL),'PATCH',{user_id:id,setup_hash:null});
    return reply({ok:true});
  }
  if(route==='requests'&&req.method==='GET'){
    await admin(req);const estado=query.get('estado')||'pendiente';
    if(!['pendiente','aprobado','rechazado'].includes(estado))throw new Error('BAD_REQUEST');
    const offset=Math.max(0,parseInt(query.get('offset')||'0')||0);
    const rows=await db('cnep_requests?select=id,nombre,celular,correo,region,ciudad,perfil,nivel,especialidad,experiencia,publicar,estado,created_at,decided_at&estado=eq.'+estado+'&order=created_at.desc,id.desc&limit=51&offset='+offset);
    return reply({requests:rows.slice(0,50),more:rows.length>50});
  }
  if(route==='decision'&&req.method==='POST'){
    const user=await admin(req),data=await json(req);
    if(!/^[0-9a-f-]{36}$/i.test(data.id)||!LEVELS.includes(data.nivel)||!['aprobado','rechazado'].includes(data.estado))throw new Error('BAD_REQUEST');
    await db('rpc/cnep_decide','POST',{p_id:data.id,p_actor:user.id,p_decision:data.estado,p_nivel:data.nivel});
    return reply({ok:true});
  }
  return reply({error:'Ruta no encontrada.'},404);
 }catch(error){
   const code=error instanceof Error?error.message:'';
   const errors:Record<string,[number,string]>={BAD_REQUEST:[400,'Revisa los datos del formulario.'],RATE_LIMIT:[429,'Alcanzaste el límite de envíos. Inténtalo más tarde.'],UNAUTHORIZED:[401,'Tu sesión terminó. Vuelve a ingresar.'],FORBIDDEN:[403,'No tienes acceso a esta operación.'],NOT_PENDING:[409,'Esta solicitud ya fue revisada. Actualiza la lista.'],SETUP_ERROR:[503,'No se pudo crear el acceso. Contacta a coordinación.']};
   const [status,message]=errors[code]||[503,'No pudimos completar la operación. Tus datos no se han confirmado; vuelve a intentarlo.'];
   return reply({error:message},status);
 }
}
if(import.meta.main)Deno.serve(handle);
