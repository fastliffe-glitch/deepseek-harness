import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {createHQ,route,missionBatches,MAX_PROMPT_CHARS} from './server.mjs'
import {setTimeout as wait} from 'node:timers/promises'
test('rôles et routage',()=>{
 for(let i=1;i<=9;i++)assert.deepEqual(route('',i),[0,i,0])
 assert.deepEqual(route('boutique'),[0,6,7,9,0])
 assert.deepEqual(route('application'),[0,1,2,3,0])
 assert.deepEqual(route('audit'),[0,4,5,0])
 assert.deepEqual(route('trading'),[0,7,8,0])
 new Function(readFileSync(new URL('index.html',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0])
})
test('HTTP local, flux, historique, annulation et refus',async t=>{
 const db=mkdtempSync(tmpdir()+'/fl-')+'/missions.json'
 let mode='normal',calls=[]
 const request=async(url,opt)=>{
 assert.ok(url.startsWith('http://127.0.0.1:11434/api/'))
 if(url.endsWith('tags'))return Response.json({models:mode==='missing'?[]:[{name:'qwen2.5-coder:3b'}]})
 calls.push(JSON.parse(opt.body))
 if(mode==='wait')await wait(3000,null,{signal:opt.signal})
 if(mode==='error')return new Response('',{status:500})
 const chunks=['{"message":{"content":"Ét','ape"}}\n','{"message":{"content":" valide"},"done":true}']
 if(mode==='short')chunks.pop()
 return new Response(new ReadableStream({start(c){for(const x of chunks)c.enqueue(new TextEncoder().encode(x));c.close()}}))
 }
 async function start(){
 const s=createHQ({token:'key',db,html:'HQ',request})
 await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>s.close())
 return (url,data,token='key')=>fetch('http://127.0.0.1:'+s.address().port+url,{method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,headers:{authorization:'Bearer '+token}})
 }
 let api=await start()
 const state=async()=> (await (await api('/state')).json()).job
 async function end(status){for(let i=0;i<100;i++){if((await state()).status!=='running')break;await wait(10)}assert.equal((await state()).status,status)}
 assert.equal((await api('/state',null,'bad')).status,401)
 assert.equal((await (await api('/manifest.webmanifest')).json()).display,'standalone')
 assert.match(await (await api('/icon.svg')).text(),/<svg/)
 assert.equal((await api('/mission',{q:' '})).status,400)
 assert.equal((await api('/mission',{q:'application'})).status,202)
 await end('done');assert.equal(calls.length,5);assert.match(calls[1].messages[1].content,/Étape valide/)
 assert.equal((await state()).steps.length,5)
 api=await start();await end('done')
 mode='wait';await api('/mission',{q:'test'});assert.equal((await api('/mission',{q:'test'})).status,409)
 await api('/stop',{});await end('cancelled')
 for(mode of ['missing','short','error']){await api('/mission',{q:'test'});await end('error')}
})

test('planification respecte les dépendances',()=>{
 assert.deepEqual(missionBatches(route('application')),[[0],[1],[2,3],[0]])
 assert.deepEqual(missionBatches(route('boutique')),[[0],[6,7],[9],[0]])
 assert.deepEqual(missionBatches(route('trading')),[[0],[7],[8],[0]])
 assert.deepEqual(missionBatches(route('',0)),[[0]])
})
test('contributions concurrentes, synthèse après jointure, historique complet',async t=>{
 const db=mkdtempSync(tmpdir()+'/fl-parallel-')+'/missions.json'
 let active=0,peak=0,calls=[],mode='normal'
 const request=async(url,opt)=>{
 if(url.endsWith('tags'))return Response.json({models:[{name:'qwen2.5-coder:3b'}]})
 const body=JSON.parse(opt.body),who=body.messages[0].content
 calls.push(body);active++;peak=Math.max(peak,active)
 try {
 if(mode==='fail'&&who.includes('DEV BOT'))throw Error('dev failure')
 await wait(who.includes('TEST BOT')?35:8,null,{signal:opt.signal})
 return new Response(JSON.stringify({message:{content:who.match(/Tu es (?:uniquement )?(.*?) de FASTLIFE/)[1]},done:true})+'\n')
 }finally{active--}
 }
 const s=createHQ({token:'key',db,html:'HQ',request})
 await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>s.close())
 const api=(url,data)=>fetch('http://127.0.0.1:'+s.address().port+url,{method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,headers:{authorization:'Bearer key'}})
 const state=async()=>await (await api('/state')).json()
 const finish=async(status)=>{for(let i=0;i<200;i++){const d=await state();if(d.job.status!=='running'){assert.equal(d.job.status,status);return d}await wait(5)}assert.fail('mission timed out')}
 await api('/mission',{q:'application'})
 const done=await finish('done')
 const file=await api('/report/'+done.job.start);assert.equal(file.status,200);assert.match(await file.text(),/BOT.*Rapport|Rapport de mission/);assert.match(file.headers.get('Content-Disposition'),/attachment/);assert.equal((await fetch('http://127.0.0.1:'+s.address().port+'/report/'+done.job.start)).status,401);assert.equal((await api('/report/1')).status,404)
 assert.equal(peak,2);assert.equal(done.job.steps.length,5)
 assert.match(calls[2].messages[1].content,/CODER BOT/)
 assert.doesNotMatch(calls[3].messages[1].content,/DEV BOT : DEV BOT/)
 assert.match(calls[4].messages[1].content,/DEV BOT : DEV BOT/)
 assert.match(calls[4].messages[1].content,/TEST BOT : TEST BOT/);assert.match(calls[2].messages[1].content,/UNIQUEMENT comme DEV BOT/)
 mode='fail';await api('/mission',{q:'application'})
 const failed=await finish('error');assert.equal(active,0);assert.ok(failed.job.steps.every(x=>x.end))
 mode='normal'
 for(let i=0;i<21;i++){assert.equal((await api('/mission',{q:'test '+i,id:0})).status,202);await finish('done')}
 assert.equal((await state()).list.length,23)
 assert.equal(JSON.parse(readFileSync(db,'utf8')).length,23)
})

test('accès Tailscale propriétaire et protection des mutations',async t=>{
 const db=mkdtempSync(tmpdir()+'/fl-owner-')+'/missions.json'
 const s=createHQ({html:'HQ',db,token:'secret',tailnetLogin:'owner@example.test',tailnetHost:'hq.example.test',request:async()=>Response.json({models:[]})})
 await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>s.close())
 const base='http://127.0.0.1:'+s.address().port
 const who={'tailscale-user-login':'owner@example.test'}
 assert.equal((await fetch(base+'/state')).status,401)
 assert.equal((await fetch(base+'/state',{headers:{'tailscale-user-login':'other@example.test'}})).status,401)
 assert.equal((await fetch(base+'/state',{headers:who})).status,200)
 assert.equal((await fetch(base+'/state',{headers:{authorization:'Bearer secret'}})).status,200)
 assert.equal((await fetch(base+'/stop',{method:'POST',headers:{...who,origin:'https://other.example.test','Content-Type':'application/json'},body:'{}'})).status,403)
 assert.equal((await fetch(base+'/stop',{method:'POST',headers:{...who,origin:'https://hq.example.test','Content-Type':'application/json'},body:'{}'})).status,200)
})

test('prompt long intact, limite explicite et choix de longueur de réponse',async t=>{
 const db=mkdtempSync(tmpdir()+'/fl-prompt-')+'/missions.json'
 let calls=[]
 const request=async(url,opt)=>{
 if(url.endsWith('tags'))return Response.json({models:[{name:'qwen2.5-coder:3b'}]})
 calls.push(JSON.parse(opt.body))
 return new Response(JSON.stringify({message:{content:'Réponse'},done:true})+'\n')
 }
 const s=createHQ({token:'key',db,html:'HQ',request})
 await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>s.close())
 const api=(url,data)=>fetch('http://127.0.0.1:'+s.address().port+url,{method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,headers:{authorization:'Bearer key'}})
 const q='Début du prompt\n'+'X'.repeat(MAX_PROMPT_CHARS-22)+'\nFIN!'
 assert.ok(q.length>10000&&q.length<=MAX_PROMPT_CHARS)
 const r=await api('/mission',{q,id:0,detail:'deep'});assert.equal(r.status,202)
 let state;for(let i=0;i<100;i++){state=await (await api('/state')).json();if(state.job.status!=='running')break;await wait(10)}
 assert.equal(state.job.status,'done');assert.equal(state.job.q,q);assert.equal(state.job.detail,'deep');assert.equal(state.maxPromptChars,16000)
 assert.ok(calls[0].messages[1].content.includes(q));assert.equal(calls[0].options.num_predict,1200)
 const bad=await api('/mission',{q:'a'.repeat(MAX_PROMPT_CHARS+1),id:0});assert.equal(bad.status,413);assert.match((await bad.json()).error,/16000/)
 assert.equal((await api('/mission',{q:'test',detail:'bad'})).status,400)
 assert.equal((await api('/mission',{q:'test',id:900})).status,400)
 assert.equal(JSON.parse(readFileSync(db,'utf8'))[0].q,q)
})
