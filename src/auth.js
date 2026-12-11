import {createClient} from '@supabase/supabase-js';
const config=window.ESCALA_CONFIG||{};
export const supabase=config.url&&config.key?createClient(config.url,config.key,{auth:{flowType:'pkce',detectSessionInUrl:true,persistSession:true,autoRefreshToken:true}}):null;
export async function token(){
 if(!supabase)return null;
 const {data}=await supabase.auth.getSession();
 return data.session?.access_token||null;
}
export async function signIn(){
 if(!supabase)throw Error('Login indisponível: configuração do Supabase ausente.');
 const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+'/'}});
 if(error)throw error;
}
export async function signOut(){
 try{await supabase?.auth.signOut()}finally{location.href='/'}
}
