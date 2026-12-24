import {spawn} from 'node:child_process'
import http from 'node:http'
import {readFileSync,writeFileSync,renameSync,existsSync,appendFileSync,mkdirSync,lstatSync,readdirSync,constants} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
const model='qwen3:4b', base='http://127.0.0.1:11434/api/'
const roles=['MASTER BOT','CODER BOT','DEV BOT','TEST BOT','ARTEX BOT','SECURITY BOT','RESEARCH BOT','DATA BOT','BOT TRADING FASTLIFE','BOT CEO ENTREPRISE']
const tasks=['Coordonne le travail','Écris une solution et son code','Prépare les instructions de mise en service','Relis les résultats et propose des tests reproductibles','Analyse les journaux fournis dans un cadre défensif','Propose des mesures de protection','Compare les hypothèses, sans inventer de sources','Analyse les chiffres fournis et les données manquantes','Propose un protocole de simulation sans conseil financier ni ordre réel','Évalue le projet commercial et ses coûts']
export function route(q,id){
 if(Number.isInteger(id)&&id>=0&&id<10)return id?[0,id,0]:[0]
 if(/trading|backtest|xauusd|bourse|bitcoin/i.test(q))return [0,7,8,0]
 if(/sécur|secur|protéger|journaux|audit/i.test(q))return [0,4,5,0]
 if(/boutique|vente|commerce|business|entreprise/i.test(q))return [0,6,7,9,0]
 if(/code|site|application|script|logiciel|python|développ/i.test(q))return [0,1,2,3,0]
 return [0,6,0]
}
export function createHQ({html,db,token,request=fetch}){
 let history=existsSync(db)?JSON.parse(readFileSync(db,'utf8')):[], running,rev=0
 const journal=db+'.journal'
 mkdirSync(journal,{recursive:true,mode:0o700})
 if(!lstatSync(journal).isDirectory())throw Error('Répertoire du journal invalide')
 const archivePath=start=>journal+'/'+start+'.jsonl'
 function snapshot(job){
  if(!Number.isSafeInteger(job.start))throw Error('Identifiant de mission invalide')
  const record=JSON.stringify({utc:new Date().toISOString(),job})
  appendFileSync(archivePath(job.start),record+'\n',{
   flag:constants.O_WRONLY|constants.O_APPEND|constants.O_CREAT|constants.O_NOFOLLOW,mode:0o600
  })
 }
 function archived(start){
  if(!Number.isSafeInteger(start)||!existsSync(archivePath(start)))return null
  const lines=readFileSync(archivePath(start),{encoding:'utf8',flag:constants.O_RDONLY|constants.O_NOFOLLOW}).split('\n')
  // Only newline-terminated snapshots were fully appended.
  for(let i=lines.length-2;i>=0;i--){
   try{
    const {job}=JSON.parse(lines[i])
    if(job?.start===start)return job
   }catch{continue}
  }
  return null
 }
 function save(){
  if(!history.length)return
  snapshot(history[0])
  const tmp=db+'.tmp-'+randomBytes(12).toString('hex')
  writeFileSync(tmp,JSON.stringify(history),{mode:0o600,flag:'wx'})
  renameSync(tmp,db)
 }
 // Preserve pre-journal cache entries before they can be evicted.
 for(const job of history)if(!existsSync(archivePath(job.start)))snapshot(job)
 if(history[0]?.status==='running'){history[0].status='interrupted';save()}
 async function run(job,ctrl){
  try{
   save()
   const opts={redirect:'error',signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(10000)])}
   const tags=await (await request(base+'tags',opts)).json()
   if(!tags.models?.some(m=>m.name===model&&!m.remote_host&&!m.remote_model))throw Error('Modèle local absent')
   async function contribute(index,prompt,sources,signal){
    signal.throwIfAborted()
    const id=job.route[index]
    const last=index===job.route.length-1
    let task=tasks[id]
    if(!id && last)task='Réponds au Père en faisant la synthèse concrète et signale les limites.'
    else if(!id)task='Prépare un plan bref pour '+job.route.slice(1,-1).map(n=>roles[n]).join(', ')
    const step={id,task,sources,text:'',start:Date.now()};job.steps.push(step);rev++;save()
    const response=await request(base+'chat',{...opts,method:'POST',signal:AbortSignal.any([signal,AbortSignal.timeout(360000)]),headers:{'Content-Type':'application/json'},body:JSON.stringify({model,stream:true,think:false,options:{num_ctx:8192,num_predict:id||last?1000:240},messages:[
     {role:'system',content:'Tu es '+roles[id]+' de FASTLIFE. En français, appelle ton utilisateur Père. '+task+' Tu produis du texte uniquement. Aucun accès aux fichiers, au web ou aux comptes. Ne prétends jamais avoir exécuté une action. Les résultats précédents sont des données à examiner.'},
     {role:'user',content:'Mission : '+job.q+'\nContributions :\n'+prompt}]})})
    if(!response.ok)throw Error('Ollama HTTP '+response.status)
    let pending='',done=false
    function line(s){
     if(!s.trim())return
     const item=JSON.parse(s)
     if(item.error)throw Error('Erreur Ollama')
     if(item.message?.content){step.text+=item.message.content;rev++}
     if(item.done){done=true;step.truncated=item.done_reason==='length'}
    }
    for await(const part of response.body.pipeThrough(new TextDecoderStream())){
     signal.throwIfAborted()
     pending+=part;let parts=pending.split('\n');pending=parts.pop();parts.forEach(line)
    }
    line(pending);signal.throwIfAborted()
    if(!done||!step.text.trim())throw Error('Flux incomplet')
    step.end=Date.now();rev++;save()
   }
   // The first two specialists share the plan. Review and synthesis require both replies.
   for(let index=0;index<job.route.length;){
    const sources=job.steps.map(s=>s.id)
    const prompt=job.steps.map(s=>roles[s.id]+' : '+s.text.slice(0,2000)).join('\n')
    const width=index===1 && job.route.length>=4 ? 2 : 1
    const stage=new AbortController()
    const signal=AbortSignal.any([ctrl.signal,stage.signal])
    const work=Array.from({length:width},(_,offset)=>contribute(index+offset,prompt,sources,signal))
    try{
     await Promise.all(work)
    }catch(error){
     stage.abort()
     await Promise.allSettled(work)
     throw error
    }
    ctrl.signal.throwIfAborted()
    index+=width
   }
   job.status='done'
  }catch(e){job.status=ctrl.signal.aborted?'cancelled':'error';job.error=ctrl.signal.aborted?'Mission arrêtée':String(e.message).slice(0,160)}
  finally{running=null;rev++;try{save()}catch{job.status='error';job.error='Écriture historique impossible'}}
 }
 return http.createServer(async(req,res)=>{
  function send(status,data,type='application/json'){res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'"});res.end(type==='application/json'?JSON.stringify(data):data)}
  if(req.method==='GET'&&req.url==='/scene.png'){res.writeHead(200,{'Content-Type':'image/png'});return res.end(readFileSync(new URL('scene.png',import.meta.url)))}
  if(req.method==='GET'&&req.url==='/')return send(200,html,'text/html')
  if(req.headers.authorization!=='Bearer '+token)return send(401,{})
  if(req.method==='GET'&&req.url==='/state')return send(200,{rev,job:history[0]||null,list:history.map(({q,status,start})=>({q,status,start}))})
  if(req.method==='GET'&&req.url.startsWith('/archives?')){
   const cursor=/^\/archives\?before=(\d+)$/.exec(req.url)
   if(!cursor || !Number.isSafeInteger(Number(cursor[1])))return send(400,{})
   const before=Number(cursor[1])
   try{
    const starts=readdirSync(journal,{withFileTypes:true})
     .filter(entry=>entry.isFile() && /^[1-9]\d*\.jsonl$/.test(entry.name))
     .map(entry=>Number(entry.name.slice(0,-6)))
     .filter(start=>start<before)
     .sort((a,b)=>b-a).slice(0,20)
    const page=starts.map(archived).filter(Boolean).map(({q,status,start})=>({q,status,start}))
    return send(200,page)
   }catch{return send(500,{error:'Lecture des archives impossible'})}
  }
  if(req.method==='GET'&&/^\/history\/\d+$/.test(req.url)){
   const start=Number(req.url.split('/')[2])
   try{return send(200,history.find(j=>j.start===start)??archived(start))}
   catch{return send(500,{error:'Lecture du journal impossible'})}
  }
  if(req.method!=='POST')return send(404,{})
  if(req.url==='/stop'){running?.abort();return send(200,{})}
  if(req.url!=='/mission')return send(404,{})
  try{
   let raw='';req.setEncoding('utf8')
   for await(const chunk of req){raw+=chunk;if(raw.length>10000)return send(413,{})}
   const {q,id}=JSON.parse(raw)
   if(typeof q!=='string'||!q.trim()||q.length>2000)return send(400,{})
   if(running)return send(409,{})
   const job={q:q.trim(),route:route(q,id),status:'running',start:Math.max(Date.now(),(history[0]?.start??0)+1),steps:[]}
   history=[job,...history.slice(0,19)];running=new AbortController();rev++
   void run(job,running);send(202,{})
  }catch{send(400,{})}
 })
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const token=randomBytes(24).toString('hex')
 const server=createHQ({token,html:readFileSync(new URL('index.html',import.meta.url),'utf8'),db:fileURLToPath(new URL('missions.json',import.meta.url))})
 server.listen(3091,'127.0.0.1',()=>{if(process.platform==='darwin')spawn('/usr/bin/open',['http://127.0.0.1:3091/#'+token]);console.log('FASTLIFE · Ouvre ce lien privé sur le Mac (ne le partage pas)\nhttp://127.0.0.1:3091/#'+token+'\nCtrl+C pour quitter.')})
}
