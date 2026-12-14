'use strict';
const $login=id=>document.getElementById(id);
const rolePages={admin:'admin.html',operator:'operator.html',teacher:'teacher.html',student:'student.html'};
async function loginRequest(url, options = {}) {
  let response;
  try { response = await fetch(url, {...options, signal: AbortSignal.timeout(20000)}); }
  catch (error) {
    throw new Error(error.name === 'TimeoutError' || error.name === 'AbortError'
      ? 'Сервер не ответил вовремя. Повторите попытку.'
      : 'Нет связи с сервером. Проверьте, что портал запущен, и повторите попытку.');
  }
  let data;
  try { data = await response.json(); }
  catch { throw new Error('Сервер временно недоступен. Повторите попытку позже.'); }
  return {response, data};
}
function eduLoginTarget(role){const next=new URLSearchParams(location.search||'').get('next');return ['student','teacher'].includes(role)&&typeof next==='string'&&!/[\u0000-\u001f\\]/.test(next)&&/^\/?(?:vr|vr-classroom|ar-pc|labs|practice)\.html(?:[?#][^\r\n]*)?$/.test(next)?next:rolePages[role]||'index.html';}
async function verifyExistingLogin(){const token=sessionStorage.getItem('token');if(!token)return;try{const {response:r,data:u}=await loginRequest('/api/me',{headers:{Authorization:'Bearer '+token}});if(r.ok&&rolePages[u.role]){sessionStorage.setItem('user',JSON.stringify({id:u.id,username:u.username,full_name:u.full_name,role:u.role}));location.replace(eduLoginTarget(u.role));}else if(r.status===401){sessionStorage.removeItem('token');sessionStorage.removeItem('user');}}catch{}}
verifyExistingLogin();
$login('loginForm').onsubmit=async e=>{e.preventDefault();const button=$login('loginBtn');if(button.disabled)return;button.disabled=true;$login('loginError').hidden=true;try{const {response:r,data}=await loginRequest('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:$login('username').value.trim(),password:$login('password').value})});if(!r.ok)throw new Error(data.error||'Не удалось войти');sessionStorage.setItem('token',data.token);sessionStorage.setItem('user',JSON.stringify({id:data.id,username:data.username,full_name:data.full_name,role:data.role}));location.assign(eduLoginTarget(data.role));}catch(e){$login('loginError').textContent=e.message;$login('loginError').hidden=false;}finally{button.disabled=false;}};
$login('togglePassword').onclick=()=>{const show=$login('password').type==='password';$login('password').type=show?'text':'password';$login('togglePassword').textContent=show?'Скрыть':'Показать';$login('togglePassword').setAttribute('aria-label',show?'Скрыть пароль':'Показать пароль');};
$login('forgotOpen').onclick=()=>{$login('resetUsername').value=$login('username').value;$login('resetStatus').textContent='';$login('resetSubmit').disabled=false;$login('forgotDialog').showModal();};$login('resetClose').onclick=()=>$login('forgotDialog').close();
$login('resetForm').onsubmit=async e=>{e.preventDefault();if($login('resetSubmit').disabled)return;$login('resetSubmit').disabled=true;try{const {response:r,data}=await loginRequest('/api/password-reset-request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:$login('resetUsername').value.trim()})});if(!r.ok)throw new Error(data.error||'Не удалось отправить');$login('resetStatus').textContent=data.message;}catch(e){$login('resetStatus').textContent=e.message;$login('resetSubmit').disabled=false;}};
$login('phoneOpen').onclick=async()=>{$login('phoneDialog').showModal();try{const r=await fetch('/api/settings/public-url');const data=await r.json();const url=new URL(data.url||location.origin);if(!['http:','https:'].includes(url.protocol))throw new Error('Адрес портала не настроен');$login('qrCodeBox').replaceChildren();new QRCode($login('qrCodeBox'),{text:url.href,width:200,height:200,colorDark:'#14213a',correctLevel:QRCode.CorrectLevel.M});$login('phoneStatus').textContent=['localhost','127.0.0.1'].includes(url.hostname)?'Для телефона администратору нужно указать сетевой или публичный HTTPS-адрес в настройках портала.':url.href;}catch(e){$login('phoneStatus').textContent=e.message;}};$login('phoneClose').onclick=()=>$login('phoneDialog').close();
