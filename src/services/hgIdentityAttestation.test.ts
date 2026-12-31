import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareHgIdentityAttestation } from '../../scripts/attest-hg-identity';
const target={publisherId:'fictional-publisher',profileId:'00000000-0000-4000-8000-000000000001',hgId:'90001'};
const now=new Date('2020-01-01T12:00:00Z');
const base={id:90001,status:'Baptized Publisher',revoked:false,email:'contact@example.invalid',loginemail:'login@example.invalid',cellphone:'+55 (00) 99999-0000'};
test('unique HG contact and login produce distinct digests only',()=>{
    const evidence=prepareHgIdentityAttestation([base],target,now);
    assert.match(evidence.p_contact_digest!,/^[0-9a-f]{64}$/);
    assert.notEqual(evidence.p_contact_digest,evidence.p_login_digest);
    assert(!JSON.stringify(evidence).includes('@example'));
    assert.equal(prepareHgIdentityAttestation([{...base,loginemail:''}],target,now).p_login_digest,null);
});
test('HG cross-field uniqueness, phone sharing and duplicate ID are rejected',()=>{
    for(const duplicate of [
      {id:90002,email:'LOGIN@example.invalid'},
      {id:90002,loginemail:'contact@example.invalid'},
      {id:90002,homephone:'00999990000'},
      {...base},
    ]) assert.throws(()=>prepareHgIdentityAttestation([base,duplicate],target,now));
});
test('HG missing, inactive, revoked and malformed target are held',()=>{
    for(const bad of [{...base,status:'Inactive'},{...base,revoked:true},{...base,revoked:undefined},{...base,cellphone:'123'}])
      assert.throws(()=>prepareHgIdentityAttestation([bad],target,now));
    assert.throws(()=>prepareHgIdentityAttestation([],target,now));
    assert.throws(()=>prepareHgIdentityAttestation([base],{...target,profileId:'arbitrary'},now));
});
