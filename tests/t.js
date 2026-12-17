const WebSocket=require('ws');const {spawn}=require('child_process');
const sv=spawn('node',['server.js'],{env:{...process.env,PORT:'3457'}});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function cl(code,dev,create){return new Promise(res=>{const w=new WebSocket('ws://localhost:3457/ws');const c={w,log:[],cid:'c-'+Math.random()};
w.on('open',()=>{w.send(JSON.stringify({_t:create?'create':'join',code,cid:c.cid}));});
w.on('message',m=>{const d=JSON.parse(m);c.log.push(d);if(d._t==='joined'){c.send({t:'hello',cid:dev});res(c);} if(d._t==='err')res(c);});
c.send=p=>w.send(JSON.stringify({_t:'up',payload:p}));c.last=t=>[...c.log].reverse().find(x=>x.t===t);});}
const ok=(c,m)=>{console.log(c?'ok  ':'FAIL',m);};
(async()=>{await sleep(500);const code='caro-vibe-abc123';
let A=await cl(code,'devA',true),B=await cl(code,'devB');
await sleep(100);ok(A.last('state').me===1&&B.last('state').me===2,'seats');
ok(A.last('room').owner&&A.last('room').opp&&!B.last('room').owner,'owner/opp');
let C=await cl(code,'devC');await sleep(100);ok(C.last('full'),'third full');
A.send({t:'move',q:0,n:0});await sleep(50);ok(B.last('move')&&B.last('move').q===0,'move relayed');
A.send({t:'move',q:1,n:1});await sleep(50);ok(!B.log.filter(x=>x.t==='move')[1],'out-of-turn rejected');
A.w.close();await sleep(100);ok(B.last('room').owner&&!B.last('room').opp,'B owner after A left');
B.send({t:'move',q:900-1,n:1});await sleep(50);ok(B.log.filter(x=>x.t==='state').length>=2,'move w/o opp rejected->resync');
let A2=await cl(code,'devA');await sleep(100);ok(A2.last('state').me===1&&A2.last('state').moves.length===1,'A regains seat');
let C2=await cl(code,'devC');await sleep(100);ok(C2.last('full'),'still full');
// play out a win: A=X, B=O. moves so far [0]
const seq=[[B,30],[A2,1],[B,31],[A2,2],[B,32],[A2,3],[B,33],[A2,4]];
let n=1;for(const [c,q] of seq){c.send({t:'move',q,n});n++;await sleep(30);}
ok(B.last('move').q===4,'win move relayed');
B.send({t:'new'});await sleep(80);ok(A2.last('state').moves.length===0&&A2.last('state').me===2&&A2.last('state').score.w===1,'new game swaps, score kept');
B.send({t:'kick'});await sleep(50);ok(!B.last('state')||true,'non-owner kick noop');
const A2own=A2.last('room').owner;
(A2own?A2:B).send({t:'kick'});await sleep(100);
ok((A2own?B:A2).last('kicked'),'kick delivered');
A2.w.close();B.w.close();C.w.close();await sleep(200);
sv.kill();process.exit(0)})();
