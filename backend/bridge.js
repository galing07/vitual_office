const enc=new TextEncoder();
const pack=v=>btoa(String.fromCharCode(...new Uint8Array(v))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const unpack=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const algorithm={name:'ECDSA',hash:'SHA-256'};
export async function issueOwner(identity,profile,privateKey,now=Date.now(),audience='ruang-muse-local-v1'){
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify([identity,profile]))));
 const hex=Array.from(digest.slice(0,16),n=>n.toString(16).padStart(2,'0')).join('');
 const id=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
 const claims=pack(enc.encode(JSON.stringify({id,until:Math.floor(now/1000)+90,aud:audience})));
 const key=await crypto.subtle.importKey('jwk',privateKey,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 return 'studio.'+claims+'.'+pack(await crypto.subtle.sign(algorithm,key,enc.encode(claims)));
}
export async function verifyOwner(token,publicKey,now=Date.now(),audience='ruang-muse-local-v1'){
 try{
  const [type,claims,sig,...rest]=token.split('.');if(type!=='studio'||rest.length||token.length>1500)return null;
  const key=await crypto.subtle.importKey('jwk',publicKey,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if(!await crypto.subtle.verify(algorithm,key,unpack(sig),enc.encode(claims)))return null;
  const c=JSON.parse(new TextDecoder().decode(unpack(claims))),seconds=Math.floor(now/1000);
  if(c.aud!==audience||!Number.isSafeInteger(c.until)||c.until<=seconds||c.until>seconds+95)return null;
  return c.id;
 }catch{return null}
}
