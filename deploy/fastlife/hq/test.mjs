import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {createHQ,route} from './server.mjs'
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
 const db=temporaryDb(t)
 let mode='normal',calls=[]
 const request=async(url,opt)=>{
 assert.ok(url.startsWith('http://127.0.0.1:11434/api/'))
 if(url.endsWith('tags'))return Response.json({models:mode==='missing'?[]:[{name:'qwen3:4b'}]})
 calls.push(JSON.parse(opt.body))
 if(mode==='wait')await wait(3000,null,{signal:opt.signal})
 if(mode==='error')return new Response('',{status:500})
 const chunks=['{"message":{"content":"Ét','ape"}}\n','{"message":{"content":" valide"},"done":true}']
 if(mode==='short')chunks.pop()
 return new Response(new ReadableStream({start(c){for(const x of chunks)c.enqueue(new TextEncoder().encode(x));c.close()}}))
 }
 const start=()=>startHQ(t,db,request)
 let api=await start()
 const state=async()=> (await (await api('/state')).json()).job
 async function end(status){for(let i=0;i<100;i++){if((await state()).status!=='running')break;await wait(10)}assert.equal((await state()).status,status)}
 assert.equal((await api('/state',null,'bad')).status,401)
 assert.equal((await api('/mission',{q:' '})).status,400)
 assert.equal((await api('/mission',{q:'application'})).status,202)
 await end('done');assert.equal(calls.length,5);assert.match(calls[1].messages[1].content,/Étape valide/)
 assert.equal((await state()).steps.length,5)
 api=await start();await end('done')
 mode='wait';await api('/mission',{q:'test'});assert.equal((await api('/mission',{q:'test'})).status,409)
 await api('/stop',{});await end('cancelled')
 for(mode of ['missing','short','error']){await api('/mission',{q:'test'});await end('error')}
})

function temporaryDb(t){
 const dir=mkdtempSync(tmpdir()+'/fl-')
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 return dir+'/missions.json'
}
async function startHQ(t,db,request){
 const s=createHQ({token:'key',db,html:'HQ',request})
 await new Promise(r=>s.listen(0,'127.0.0.1',r))
 t.after(()=>{if(s.listening)s.close()})
 const api=(url,data,token='key')=>fetch('http://127.0.0.1:'+s.address().port+url,{
  method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,headers:{authorization:'Bearer '+token}
 })
 api.close=()=>new Promise(resolve=>s.close(resolve))
 api.state=async()=> (await api('/state')).json()
 api.finished=async status=>{
  await t.waitFor(async()=>assert.notEqual((await api.state()).job.status,'running'))
  const {job}=await api.state()
  assert.equal(job.status,status,job.error)
  return job
 }
 return api
}
function ollama(chat){
 return async(url,opt)=>{
  if(url.endsWith('/tags'))return Response.json({models:[{name:'qwen3:4b'}]})
  const [system,user]=JSON.parse(opt.body).messages
  return chat(system.content,user.content,opt.signal)
 }
}
function reply(content){return Response.json({message:{content},done:true})}

for(const status of ['done','error','cancelled']){
 test('spécialistes en parallèle — '+status,async t=>{
  const calls=[]
  const request=ollama((system,prompt,signal)=>{
   const call={system,prompt,signal}
   calls.push(call)
   if(calls.length===1)return reply('plan-001')
   if(calls.length>3)return reply('revue-004')
   return new Promise((resolve,reject)=>{
    call.release=resolve
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true})
   })
  })
  const api=await startHQ(t,temporaryDb(t),request)
  assert.equal((await api('/mission',{q:'application'})).status,202)
  await t.waitFor(()=>assert.equal(calls.length,3))
  const [master,coder,dev]=calls
  assert.match(master.system,/MASTER BOT/)
  assert.match(coder.system,/CODER BOT/)
  assert.match(dev.system,/DEV BOT/)
  assert.match(coder.prompt,/plan-001/)
  assert.equal(coder.prompt,dev.prompt)
  if(status==='done'){
   dev.release(reply('service-003'))
   await t.waitFor(async()=>assert.ok((await api.state()).job.steps[2].end))
   assert.equal(calls.length,3)
   coder.release(reply('code-002'))
   const job=await api.finished(status)
   assert.deepEqual(job.steps.map(s=>s.id),[0,1,2,3,0])
   assert.equal(calls.length,5)
   assert.match(calls[3].system,/TEST BOT/)
   assert.match(calls[4].system,/MASTER BOT/)
   for(const call of calls.slice(3)){
    assert.match(call.prompt,/code-002/)
    assert.match(call.prompt,/service-003/)
   }
   assert.match(calls[4].prompt,/revue-004/)
   return
  }
  if(status==='error')dev.release(new Response('',{status:503}))
  else assert.equal((await api('/stop',{})).status,200)
  const job=await api.finished(status)
  assert.equal(calls.length,3)
  assert.ok(coder.signal.aborted)
  if(status==='cancelled')assert.ok(dev.signal.aborted)
  else assert.match(job.error,/503/)
 })
}

test('journal par mission et historique au-delà de vingt missions après redémarrage',async t=>{
 const db=temporaryDb(t)
 const dir=db+'.journal'
 const gate=Promise.withResolvers()
 const request=ollama(()=>gate.promise.then(()=>reply('réponse')))
 const api=await startHQ(t,db,request)
 assert.equal((await api('/mission',{q:'première',id:0})).status,202)
 const {job}=await api.state()
 const file=dir+'/'+job.start+'.jsonl'
 const before=readFileSync(file,'utf8')
 assert.ok(before.length>0)
 gate.resolve()
 const first=await api.finished('done')
 for(let i=1;i<=20;i++){
  assert.equal((await api('/mission',{q:'suite '+i,id:0})).status,202)
  await api.finished('done')
 }
 await api.close()
 assert.equal(readdirSync(dir).length,21)
 const after=readFileSync(file,'utf8')
 assert.ok(after.startsWith(before))
 const records=after.trim().split('\n').map(line=>JSON.parse(line))
 assert.equal(records[0].job.status,'running')
 assert.deepEqual(records.at(-1).job,first)
 for(const record of records){
  assert.equal(record.job.start,first.start)
  assert.equal(new Date(record.utc).toISOString(),record.utc)
 }
 const restarted=await startHQ(t,db,request)
 const {list}=await restarted.state()
 assert.equal(list.length,20)
 assert.ok(list.every(item=>item.start!==first.start))
 const newestPage='/archives?before='+(list[0].start+1)
 assert.deepEqual(await (await restarted(newestPage)).json(),list)
 const cursor='/archives?before='+list[0].start
 assert.equal((await restarted(cursor,null,'bad')).status,401)
 const oldest={q:first.q,status:first.status,start:first.start}
 assert.deepEqual(await (await restarted(cursor)).json(),[...list.slice(1),oldest])
 assert.deepEqual(await (await restarted('/archives?before='+list.at(-1).start)).json(),[oldest])
 assert.deepEqual(await (await restarted('/archives?before='+first.start)).json(),[])
 const path='/history/'+first.start
 assert.equal((await restarted(path,null,'bad')).status,401)
 assert.deepEqual(await (await restarted(path)).json(),first)
})
