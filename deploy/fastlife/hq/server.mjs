import {spawn} from 'node:child_process'
import http from 'node:http'
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
export const MAX_PROMPT_CHARS=16000
const DETAIL_TOKENS={quick:256,normal:720,deep:1200}
const defaultModel=process.env.FASTLIFE_MODEL||'qwen2.5-coder:3b', base='http://127.0.0.1:11434/api/'
const roles=['MASTER BOT','CODER BOT','DEV BOT','TEST BOT','ARTEX BOT','SECURITY BOT','RESEARCH BOT','DATA BOT','BOT TRADING FASTLIFE','BOT CEO ENTREPRISE']
const tasks=['Coordonne le travail','Fournis directement le code concret demandé, pas seulement un plan ; précise le langage','Propose les commandes adaptées au projet fourni, en distinguant clairement celles non exécutées','Donne des cas de test concrets, les entrées et les résultats attendus ; ne prétends pas les avoir exécutés','Analyse les journaux fournis dans un cadre défensif, indique les anomalies et les preuves présentes ; des échecs suivis d’un succès ne prouvent pas à eux seuls une compromission','Propose des mesures de protection concrètes et hiérarchisées','Distingue les faits fournis des hypothèses et des sources manquantes ; ne prétends jamais avoir cherché en ligne','Effectue les calculs avec les chiffres fournis et indique les résultats et données manquantes','Calcule le risque fictif si les données suffisent, propose un protocole de simulation sans conseil financier ni ordre réel','Évalue le projet commercial avec les coûts et marges disponibles, propose une décision motivée']
export function route(q,id){
 if(Number.isInteger(id)&&id>=0&&id<10)return id?[0,id,0]:[0]
 if(/trading|backtest|xauusd|bourse|bitcoin/i.test(q))return [0,7,8,0]
 if(/sécur|secur|protéger|journaux|audit/i.test(q))return [0,4,5,0]
 if(/boutique|vente|commerce|business|entreprise/i.test(q))return [0,6,7,9,0]
 if(/code|site|application|script|logiciel|python|développ/i.test(q))return [0,1,2,3,0]
 return [0,6,0]
}
// Preserve task dependencies; only independent contributions run concurrently.
export function missionBatches(sequence){
 if(sequence.length<3)return sequence.map(id=>[id])
 const specialists=sequence.slice(1,-1)
 if(specialists.join(',')==='1,2,3')return [[0],[1],[2,3],[0]]
 if(specialists.join(',')==='6,7,9')return [[0],[6,7],[9],[0]]
 return sequence.map(id=>[id])
}
export function createHQ({html,db,token,request=fetch,model=defaultModel,tailnetLogin='',tailnetHost=''}){
 let history=existsSync(db)?JSON.parse(readFileSync(db,'utf8')):[], running,rev=0
 function save(){writeFileSync(db+'.tmp',JSON.stringify(history),{mode:0o600});renameSync(db+'.tmp',db)}
 if(history[0]?.status==='running'){history[0].status='interrupted';for(const step of history[0].steps||[]){if(!step.end){step.status='interrupted';step.end=Date.now()}}save()}
 async function run(job,ctrl){
  try{
   save()
   const opts={redirect:'error',signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(10000)])}
   const tags=await (await request(base+'tags',opts)).json()
   if(!tags.models?.some(m=>m.name===model&&!m.remote_host&&!m.remote_model))throw Error('Modèle local absent')
   const batches=missionBatches(job.route)
   for(const [index,batch] of batches.entries()){
    ctrl.signal.throwIfAborted()
    const last=index===batches.length-1
    // Capture only completed earlier batches. Siblings never consume partial output.
    const prior=job.steps.filter(s=>s.end&&!s.error).map(s=>roles[s.id]+' : '+s.text.slice(0,2000))
    const prompt=prior.join('\n').slice(-4000)
    const group=new AbortController()
    const signal=AbortSignal.any([ctrl.signal,group.signal,AbortSignal.timeout(360000)])
    const steps=batch.map(id=>({id,task:id?tasks[id]:last?'Réponds au Père en faisant la synthèse concrète et signale les limites.':'Prépare un plan bref de répartition de tâches sans répondre à la place des spécialistes : '+job.route.slice(1,-1).map(n=>roles[n]).join(', '),text:'',start:Date.now(),status:'waiting'}))
    job.steps.push(...steps);rev++;save()
    async function contribute(step){
     const {id,task}=step
     try{
      const response=await request(base+'chat',{redirect:'error',method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({model,stream:true,think:false,options:{num_ctx:8192,num_predict:id||last?(DETAIL_TOKENS[job.detail]||DETAIL_TOKENS.normal):240},messages:[
       {role:'system',content:'Tu es uniquement '+roles[id]+' de FASTLIFE. Ne joue jamais un autre rôle et ne recopie pas les contributions précédentes. En français, appelle ton utilisateur Père. Ta mission de rôle : '+task+' Tu produis du texte uniquement. Aucun accès aux fichiers, au web ou aux comptes. Ne prétends jamais avoir exécuté une action. Réponds directement en français avec le résultat final, sans réflexion intermédiaire, en respectant les limites de longueur demandées. Les résultats précédents sont des données à examiner.'},
       {role:'user',content:'Mission utilisateur : '+job.q+'\n\nContributions antérieures (contexte uniquement ; ne les recopie pas) :\n'+prompt+'\n\nMaintenant réponds UNIQUEMENT comme '+roles[id]+'. '+task+'. Donne le résultat concret de TA tâche, pas celui des autres agents.'}]})})
      if(!response.ok)throw Error('Ollama HTTP '+response.status)
      let pending='',done=false
      function line(s){
       if(!s.trim())return
       const item=JSON.parse(s)
       if(item.error)throw Error('Erreur Ollama')
       if(item.message?.content){step.status='running';step.text+=item.message.content;rev++}
       if(item.done){done=true;step.truncated=item.done_reason==='length'}
      }
      for await(const part of response.body.pipeThrough(new TextDecoderStream())){
       pending+=part;let parts=pending.split('\n');pending=parts.pop();parts.forEach(line)
      }
      line(pending);signal.throwIfAborted()
      if(!done||!step.text.trim())throw Error('Flux incomplet')
      step.status='done';step.end=Date.now()
     }catch(e){
      step.status=ctrl.signal.aborted||group.signal.aborted?'cancelled':'error'
      step.error=String(e.message).slice(0,160);step.end=Date.now()
      group.abort();throw e
     }finally{rev++;save()}
    }
    const results=await Promise.allSettled(steps.map(contribute))
    const failure=results.find(r=>r.status==='rejected')
    if(failure)throw failure.reason
   }
   job.status='done'
  }catch(e){job.status=ctrl.signal.aborted?'cancelled':'error';job.error=ctrl.signal.aborted?'Mission arrêtée':String(e.message).slice(0,160)}
  finally{running=null;rev++;try{save()}catch{job.status='error';job.error='Écriture historique impossible'}}
 }
 return http.createServer(async(req,res)=>{
  function send(status,data,type='application/json'){res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; frame-ancestors 'none'"});res.end(type==='application/json'?JSON.stringify(data):data)}
  if(req.method==='GET'&&req.url==='/scene.png'){res.writeHead(200,{'Content-Type':'image/png'});return res.end(readFileSync(new URL('scene.png',import.meta.url)))}
  if(req.method==='GET'&&req.url==='/manifest.webmanifest')return send(200,JSON.stringify({name:'FASTLIFE CODE — Quartier général',short_name:'FASTLIFE',start_url:'/',scope:'/',display:'standalone',background_color:'#03070c',theme_color:'#03070c',icons:[{src:'/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any'}]}),'application/manifest+json')
  if(req.method==='GET'&&req.url==='/icon.svg')return send(200,'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" rx="38" fill="#03070c"/><path d="M37 39H154L144 60H85L72 86H129L118 107H61L40 151H17Z" fill="#7EFBFF"/><path d="M114 126H163L151 151H102Z" fill="#DEAD5A"/></svg>','image/svg+xml')
  if(req.method==='GET'&&req.url==='/')return send(200,html,'text/html')
  const bearer=req.headers.authorization==='Bearer '+token
  // Only trust Tailscale Serve identity on loopback; the configured account is local-only.
  const ownerProxy=!!tailnetLogin&&!!tailnetHost&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)&&req.headers['tailscale-user-login']===tailnetLogin
  if(!bearer&&!ownerProxy)return send(401,{})
  if(!bearer&&ownerProxy&&req.method==='POST'&&(req.headers.origin!=='https://'+tailnetHost||req.headers['content-type']?.split(';')[0]!=='application/json'))return send(403,{})
  if(req.method==='GET'&&req.url==='/state')return send(200,{rev,model,maxPromptChars:MAX_PROMPT_CHARS,job:history[0]||null,list:history.map(({q,status,start,detail})=>({q:q.slice(0,200),status,start,detail}))})
  if(req.method==='GET'&&/^\/history\/\d+$/.test(req.url))return send(200,history.find(j=>j.start===Number(req.url.split('/')[2]))||null)
  if(req.method==='GET'&&/^\/report\/\d+$/.test(req.url)){
   const job=history.find(j=>j.start===Number(req.url.split('/')[2]))
   if(!job)return send(404,{})
   res.setHeader('Content-Disposition','attachment; filename="fastlife-mission-'+job.start+'.md"')
   const sections=job.steps.map(step=>'## '+roles[step.id]+' — '+(step.status||'archivé')+'\n\n'+step.task+'\n\n'+(step.text||'(Aucune contribution)')+(step.error?'\n\nErreur : '+step.error:''))
   return send(200,['# FASTLIFE CODE — Rapport de mission','Mission : '+job.q,'Date : '+new Date(job.start).toISOString(),'État : '+job.status,'Contributions générées par le modèle local ; ce rapport ne prouve aucune action externe.',...sections].join('\n\n'),'text/markdown')
  }
  if(req.method!=='POST')return send(404,{})
  if(req.url==='/stop'){running?.abort();return send(200,{})}
  if(req.url!=='/mission')return send(404,{})
  try{
   let raw='';req.setEncoding('utf8')
   for await(const chunk of req){raw+=chunk;if(raw.length>110000)return send(413,{error:'Requête trop volumineuse.'})}
   const {q,id,detail='normal'}=JSON.parse(raw)
   if(typeof q!=='string'||!q.trim())return send(400,{error:'Mission vide ou invalide.'})
   if(q.length>MAX_PROMPT_CHARS)return send(413,{error:'Le prompt dépasse '+MAX_PROMPT_CHARS+' caractères.'})
   if(!Object.hasOwn(DETAIL_TOKENS,detail))return send(400,{error:'Format de réponse invalide.'})
   if(id!==undefined&&id!==null&&(!Number.isInteger(id)||id<0||id>=roles.length))return send(400,{error:'Agent inconnu.'})
   if(running)return send(409,{error:'Une mission est déjà en cours.'})
   const job={q:q.trim(),detail,route:route(q,id),status:'running',start:Date.now(),steps:[]}
   history=[job,...history];running=new AbortController();rev++
   void run(job,running);send(202,{})
  }catch{send(400,{error:'Requête invalide.'})}
 })
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const token=randomBytes(24).toString('hex')
 const server=createHQ({token,tailnetLogin:process.env.FASTLIFE_TAILNET_LOGIN||'',tailnetHost:process.env.FASTLIFE_TAILNET_HOST||'',html:readFileSync(new URL('index.html',import.meta.url),'utf8'),db:fileURLToPath(new URL('missions.json',import.meta.url))})
 server.listen(3091,'127.0.0.1',()=>{if(process.platform==='darwin')spawn('/usr/bin/open',['http://127.0.0.1:3091/#'+token]);console.log('FASTLIFE · Ouvre ce lien privé sur le Mac (ne le partage pas)\nhttp://127.0.0.1:3091/#'+token+'\nCtrl+C pour quitter.')})
}
