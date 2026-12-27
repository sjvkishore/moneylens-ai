// Public web application ID only. Never use a secret here.
export let clientId=''
export function checkId(input){
 return /^\d{5,25}-[a-zA-Z0-9_-]{6,128}\.apps\.googleusercontent\.com$/.test(input)
}
export function clearGoogle(){clientId=''}
export async function configure(input){
 if(!checkId(input))throw Error('Enter the web client ID ending in .apps.googleusercontent.com. Do not enter any secret.')
 if(!globalThis.google?.accounts?.oauth2){
  await new Promise((resolve,reject)=>{
   const s=document.createElement('script')
   const fail=()=>{s.remove();reject(Error('Google Identity Services could not load here. Check browser permissions or use manual import.'))}
   const timer=setTimeout(fail,15000)
   s.onload=()=>{clearTimeout(timer);globalThis.google?.accounts?.oauth2?resolve():fail()}
   s.onerror=()=>{clearTimeout(timer);fail()}
   s.src='https://accounts.google.com/gsi/client';document.head.append(s)
  })
 }
 clientId=input
}
const gmail='https://www.googleapis.com/auth/gmail.readonly'
export function initGoogle(){
 if(!clientId)return
 const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';document.head.append(s)
}
export async function connect(mail=false){
 if(!globalThis.google?.accounts?.oauth2)throw Error('Google sign-in is unavailable. Check the OAuth setup or use a file.')
 const scope=mail?gmail:'openid email profile'
 const token=await new Promise((resolve,reject)=>{
  const fail=()=>reject(Error('Google access was cancelled or unavailable. Check the registered site and test account.'))
  google.accounts.oauth2.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,error_callback:fail,callback:r=>r.access_token&&google.accounts.oauth2.hasGrantedAllScopes(r,...scope.split(' '))?resolve(r.access_token):fail()}).requestAccessToken()
 })
 return async path=>{
  const url=mail?'https://gmail.googleapis.com/gmail/v1/users/me/messages'+path:'https://openidconnect.googleapis.com/v1/userinfo'
  const res=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store'})
  if(!res.ok)throw Error('Google could not retrieve this item. Check permissions or reconnect.')
  return res.json()
 }
}
export async function findMail(get,months,filter,pageToken=''){
 const q='newer_than:'+months+'m has:attachment filename:pdf '+filter
 const r=await get('?'+new URLSearchParams({q,maxResults:'10',...(pageToken?{pageToken}:{})}))
 const items=[]
 for(const {id} of r.messages||[]){
  const msg=await get('/'+id+'?format=full')
  function read(part){
    if(/\.pdf$/i.test(part.filename)&&part.body?.size<=10485760)
     items.push({name:part.filename,date:new Date(+msg.internalDate).toLocaleDateString('en-IN'),load:async()=>{
      let data=part.body.data
      if(!data)data=(await get('/'+id+'/attachments/'+part.body.attachmentId)).data
      return Uint8Array.from(atob(data.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
     }})
    for(const p of part.parts||[])read(p)
  }
  read(msg.payload)
 }
 return {items,next:r.nextPageToken}
}
