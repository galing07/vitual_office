import {test} from 'node:test';
import assert from 'node:assert/strict';
import {issueOwner,verifyOwner} from '../backend/bridge.js';
import {connectorSpec,seedStudio} from '../backend/connector.js';
import {fresh} from '../dist/team.js';

test('Kredensial pemilik singkat, terpisah antar profil dan identitas situs',async()=>{
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const pub=await crypto.subtle.exportKey('jwk',keys.publicKey),priv=await crypto.subtle.exportKey('jwk',keys.privateKey),now=Date.now();
 const t=await issueOwner('user-1','profile-1',priv,now);
 const id=await verifyOwner(t,pub,now);
 assert.match(id,/^[0-9a-f-]{36}$/);
 for(const [u,p] of [['user-1','profile-2'],['user-2','profile-1']])assert.notEqual(await verifyOwner(await issueOwner(u,p,priv,now),pub,now),id);
 assert.equal(await verifyOwner(t,pub,now+91000),null);
 assert.equal(await verifyOwner(t.replace('studio.','muse.'),pub,now),null);
});
test('Aktivasi mempertahankan identitas pegawai dan grup serta membuat pekerjaan daring kosong',()=>{
 const old=fresh(7),group={id:crypto.randomUUID(),name:'Produk',members:[old.members[2].id]};
 const s=seedStudio(fresh,{profiles:old.members,groups:[group],name:'Studio'});
 assert.deepEqual(s.rooms[1],group);assert.equal(s.members[2].id,old.members[2].id);assert.equal(s.tasks.length,0);
 assert.throws(()=>seedStudio(fresh,{profiles:old.members,groups:[{...group,members:['asing']}],name:'Studio'}));
 assert.equal(connectorSpec('https://app.test').paths['/agent'].get.operationId,'readWorkspace');
});
