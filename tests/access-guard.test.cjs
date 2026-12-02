const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');const path=require('node:path');

function setup({responses=[],stored=null}={}){
  const store={};if(stored)store.mt_session_v2=JSON.stringify(stored);store.mt_auth='1';
  const calls=[];
  const root={
    sessionStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;},removeItem:k=>{delete store[k];}},
    fetch:async(url,init)=>{calls.push({url,init});const r=responses.shift();return {ok:r.ok,json:async()=>r.body};},
    document:{body:{innerHTML:''}},
  };
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../public/access-guard.js'),'utf8'),vm.createContext(Object.assign(root,{globalThis:root})));
  return {access:root.MatchTrackerAccess,store,calls,body:root.document.body};
}
const okLogin={ok:true,body:{idToken:'id-1',refreshToken:'r-1',localId:'u1',email:'a@b.de',expiresIn:'3600'}};

test('old PIN unlock is removed and never grants access',()=>{
  const {store}=setup();assert.equal(store.mt_auth,undefined);
});

test('successful sign-in stores the session and yields a write token',async()=>{
  const {access,store,calls}=setup({responses:[okLogin]});
  const ok=await access.check({askCredentials:async submit=>{await submit('a@b.de','pw');return true;}});
  assert.equal(ok,true);
  assert.match(calls[0].url,/accounts:signInWithPassword/);
  assert.equal(JSON.parse(store.mt_session_v2).uid,'u1');
  assert.equal(await access.token(),'id-1');
});

test('wrong credentials show a German message and grant nothing',async()=>{
  const {access,store}=setup({responses:[{ok:false,body:{error:{message:'INVALID_LOGIN_CREDENTIALS'}}}]});
  let message='';
  const ok=await access.check({askCredentials:async submit=>{try{await submit('a@b.de','x');return true;}catch(e){message=e.message;return false;}}});
  assert.equal(ok,false);assert.equal(message,'E-Mail oder Passwort falsch.');assert.equal(store.mt_session_v2,undefined);
  assert.equal(await access.token(),null);
});

test('a stored session is reused without asking and refreshed before expiry',async()=>{
  const {access,calls}=setup({stored:{idToken:'old',refreshToken:'r-1',uid:'u1',expiresAt:Date.now()+1000},responses:[{ok:true,body:{id_token:'new',refresh_token:'r-2',expires_in:'3600'}}]});
  let asked=false;
  assert.equal(await access.check({askCredentials:async()=>{asked=true;return false;}}),true);
  assert.equal(asked,false);assert.match(calls[0].url,/securetoken/);assert.equal(await access.token(),'new');
});

test('an expired refresh token forces a new sign-in',async()=>{
  const {access,store}=setup({stored:{idToken:'old',refreshToken:'bad',uid:'u1',expiresAt:0},responses:[{ok:false,body:{}}]});
  let asked=false;
  assert.equal(await access.check({askCredentials:async()=>{asked=true;return false;}}),false);
  assert.equal(asked,true);assert.equal(store.mt_session_v2,undefined);
});

test('SDK mode signs in through Firebase Auth and denies cleanly',async()=>{
  let signedIn=null;const auth={currentUser:null,onAuthStateChanged:cb=>{cb(null);return()=>{};},
    signInWithEmailAndPassword:async(e,p)=>{if(p!=='pw')throw {code:'auth/invalid-credential'};signedIn=e;auth.currentUser={getIdToken:async()=>'sdk-token'};}};
  const {access,body}=setup();
  let message='';
  await access.check({auth,askCredentials:async submit=>{try{await submit('a@b.de','x');}catch(e){message=e.message;}await submit('a@b.de','pw');return true;}});
  assert.equal(message,'E-Mail oder Passwort falsch.');assert.equal(signedIn,'a@b.de');assert.equal(await access.token(),'sdk-token');
  access.deny();assert.match(body.innerHTML,/Zugang verweigert/);
});
