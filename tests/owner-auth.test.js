import test from 'node:test';
import assert from 'node:assert/strict';
import {login,callback,session} from '../dist/auth.js';

test('Login menolak provider nonaktif dan menyelesaikan PKCE ke tujuan studio yang semula dibuka', async t => {
  const memory=new Map();
  globalThis.sessionStorage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
  globalThis.location=new URL('https://studio.test/tugas');
  let authorize;
  location.assign=url=>{authorize=new URL(url)};
  globalThis.history={replaceState:(_s,_t,path)=>{globalThis.location=new URL(path,location.origin)}};
  const fetcher=t.mock.method(globalThis,'fetch',async()=>Response.json({external:{google:false}}));
  await assert.rejects(login(),/belum aktif/);
  assert.equal(authorize,undefined);
  fetcher.mock.mockImplementation(async()=>Response.json({external:{google:true}}));
  await login();
  assert.equal(authorize.searchParams.get('redirect_to'),'https://studio.test/masuk');
  assert.equal(authorize.searchParams.get('code_challenge_method'),'s256');
  const verifier=memory.get('ruang-muse.pkce');
  assert.equal(authorize.searchParams.get('code_challenge'),Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))).toString('base64url'));
  globalThis.location=new URL('https://studio.test/masuk?code=code-for-test');
  fetcher.mock.mockImplementation(async (url,init)=>{
    assert.equal(new URL(url).searchParams.get('grant_type'),'pkce');
    assert.deepEqual(JSON.parse(init.body),{auth_code:'code-for-test',code_verifier:verifier});
    return Response.json({access_token:'test-access',expires_in:3600});
  });
  await callback();
  assert.equal(session().access_token,'test-access');
  assert.equal(location.pathname,'/tugas');
  assert.equal(memory.has('ruang-muse.pkce'),false);
});
