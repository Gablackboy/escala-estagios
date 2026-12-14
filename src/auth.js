import {createClient} from '@supabase/supabase-js';
// Configuração pública (URL e chave publishable) injetada pelo servidor na página.
const AUTH_CONFIG=window.__CFG__||{};
const TOKEN_COOKIE='cfp_access_token';
const supabase=AUTH_CONFIG.url&&AUTH_CONFIG.key?createClient(AUTH_CONFIG.url,AUTH_CONFIG.key,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
let accessToken='';
function syncToken(session){
 accessToken=session?.access_token||'';
 const secure=location.protocol==='https:'?'; Secure':'';
 // Cookie lido só pelo servidor: permite abrir PDF, planilha e agenda (.ics) em nova aba já autenticado.
 document.cookie=TOKEN_COOKIE+'='+(accessToken?encodeURIComponent(accessToken)+'; Max-Age=3600':'; Max-Age=0')+'; Path=/; SameSite=Lax'+secure;
}
const authReady=supabase?supabase.auth.getSession().then(({data})=>syncToken(data.session)).catch(()=>syncToken(null)):Promise.resolve();
if(supabase)supabase.auth.onAuthStateChange((_event,session)=>syncToken(session));
async function signInWithGoogle(){
 if(!supabase)throw Error('Login indisponível: o servidor não tem SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY configuradas.');
 const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+'/'}});
 if(error)throw error;
}
async function signOutEverywhere(){
 try{if(supabase)await supabase.auth.signOut();}catch{}
 syncToken(null);location.assign('/');
}
