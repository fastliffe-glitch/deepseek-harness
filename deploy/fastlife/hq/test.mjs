import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync} from 'node:fs'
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
 const db=mkdtempSync(tmpdir()+'/fl-')+'/missions.json'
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
 async function start(){
 const s=createHQ({token:'key',db,html:'HQ',request})
 await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>s.close())
 return (url,data,token='key')=>fetch('http://127.0.0.1:'+s.address().port+url,{method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,headers:{authorization:'Bearer '+token}})
 }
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
