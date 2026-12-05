const token=sessionStorage.getItem('token');
const $=s=>document.querySelector(s);
const api=async(url,options={})=>{const r=await fetch(url,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{}) ,...(options.headers||{})}});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||'Ошибка сервера');return data};
const notice=(message,bad=false)=>{const n=$('#notice');n.hidden=false;n.textContent=message;n.className='notice '+(bad?'bad':'ok')};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const roleHomes={student:'/student.html',teacher:'/teacher.html',admin:'/admin.html',operator:'/operator.html'};
let activeUser=null;
$('#dashboardLink').onclick=()=>location.assign(roleHomes[activeUser?.role]||'/');
$('#logoutCertificates').onclick=()=>{sessionStorage.removeItem('token');location.assign('/')};
function setPortalNav(user){
  activeUser=user;
  $('#sidebarRole').textContent=user?.role==='teacher'?'Преподаватель':user?.role==='student'?'Студент':user?.role==='admin'?'Администратор':'Пользователь';
}

async function currentUser(){if(!token)return null;for(const url of ['/api/profile','/api/auth/me','/api/me']){try{return await api(url)}catch{}}return null}
async function imageFromFile(file){if(file.size>8*1024*1024)throw new Error('Файл больше 8 МБ');if(file.type==='application/pdf'){const pdfjs=await import('/vendor/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker.min.mjs';const pdf=await pdfjs.getDocument({data:await file.arrayBuffer()}).promise;const page=await pdf.getPage(1),vp=page.getViewport({scale:2});const canvas=document.createElement('canvas');canvas.width=vp.width;canvas.height=vp.height;await page.render({canvasContext:canvas.getContext('2d'),viewport:vp}).promise;return canvas.toDataURL('image/jpeg',.9)}return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)})}
async function teacher(){
  $('#teacher').hidden=false;
  const courses=await api('/api/certificate/teacher/courses');
  $('#teacherCourse').innerHTML=courses.map(c=>`<option value="${c.id}">${esc(c.title)}</option>`).join('');
  async function loadStudents(){
    const cid=$('#teacherCourse').value;
    if(!cid){$('#students').innerHTML='<p class="muted">Сначала создайте курс.</p>';return}
    const rows=await api('/api/certificate/teacher/students?playlist_id='+cid);
    $('#students').innerHTML=rows.map(s=>`<div class="student-row"><div><b>${esc(s.full_name||s.username)}</b><div class="muted">Прогресс: ${s.completed}/${s.total}</div></div>${s.certificate_id?`<span class="pill done">Выдан ${esc(s.serial_number)}</span>`:`<button class="issue" data-id="${s.id}" ${!s.is_complete?'disabled':''}>${s.is_complete?'Выдать сертификат':'Курс не завершён'}</button>`}</div>`).join('')||'<p class="muted">В назначенных группах нет студентов.</p>';
  }
  $('#teacherCourse').onchange=loadStudents;
  $('#students').onclick=async e=>{
    const b=e.target.closest('.issue');if(!b)return;
    try{
      await api('/api/certificates/issue',{method:'POST',body:JSON.stringify({student_id:Number(b.dataset.id),playlist_id:Number($('#teacherCourse').value)})});
      notice('Именной сертификат выдан');
      await loadStudents();
    }catch(err){notice(err.message,true)}
  };
  await loadStudents();
}
async function student(){
  $('#student').hidden=false;const rows=await api('/api/certificates/mine');
  $('#studentList').innerHTML=rows.map(c=>`<article class="card course"><div><h3>${esc(c.title)}</h3><p class="muted">Прогресс: ${c.completed}/${c.total}${c.revoked_at?' · сертификат отозван':''}</p></div>${c.id&&!c.revoked_at?`<button class="download" data-id="${c.id}">Скачать PDF</button>`:`<button class="claim" data-id="${c.playlist_id}" ${!c.is_complete?'disabled':''}>${c.is_complete?'Получить сертификат':'Завершите курс'}</button>`}</article>`).join('')||'<p>Назначенных курсов пока нет.</p>';
  $('#studentList').onclick=async e=>{const claim=e.target.closest('.claim'),download=e.target.closest('.download');try{if(claim){await api('/api/certificates/claim/'+claim.dataset.id,{method:'POST'});notice('Сертификат сформирован');return student()}if(download)return makePdf(Number(download.dataset.id))}catch(err){notice(err.message,true)}};
}
function dataUrlBytes(data){const raw=atob(data.split(',')[1]);return Uint8Array.from(raw,c=>c.charCodeAt(0))}
function pdfWithJpeg(jpeg,width,height){const enc=new TextEncoder(),parts=[],offsets=[0];let length=0;const add=x=>{const b=typeof x==='string'?enc.encode(x):x;parts.push(b);length+=b.length};add('%PDF-1.4\n');const obj=(n,s)=>{offsets[n]=length;add(`${n} 0 obj\n${s}\nendobj\n`)};obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');obj(3,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);offsets[4]=length;add(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);add(jpeg);add('\nendstream\nendobj\n');const stream=`q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`;obj(5,`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);const xref=length;add('xref\n0 6\n0000000000 65535 f \n');for(let i=1;i<=5;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');add(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);const out=new Uint8Array(length);let p=0;for(const b of parts){out.set(b,p);p+=b.length}return out}
function fittedLines(ctx,value,pos,width,height){
  const maxWidth=width*(pos.maxWidth||70)/100;
  const minSize=pos.minSize||10;
  const maxLines=pos.maxLines||1;
  let size=pos.size||18;
  const words=String(value||'').trim().split(/\s+/);
  const build=()=>{
    ctx.font=`700 ${Math.round(size*width/1000)}px "Plus Jakarta Sans",Inter,Arial,sans-serif`;
    if(maxLines===1)return [words.join(' ')];
    const lines=[];let line='';
    for(const word of words){
      const test=line?`${line} ${word}`:word;
      if(line&&ctx.measureText(test).width>maxWidth&&lines.length<maxLines-1){lines.push(line);line=word}else line=test;
    }
    if(line)lines.push(line);
    return lines;
  };
  let lines=build();
  while(size>minSize&&(lines.some(line=>ctx.measureText(line).width>maxWidth)||lines.length>maxLines)){size--;lines=build()}
  return {lines:lines.slice(0,maxLines),size};
}
function drawFitted(ctx,value,pos,width,height,color='#f7d77e',weight='700'){
  const {lines,size}=fittedLines(ctx,value,pos,width,height);
  const px=Math.round(size*width/1000);
  const lineHeight=px*1.18;
  const centerY=height*pos.y/100;
  ctx.save();
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;
  ctx.font=`${weight} ${px}px "Plus Jakarta Sans",Inter,Arial,sans-serif`;
  lines.forEach((line,index)=>ctx.fillText(line,width*pos.x/100,centerY+(index-(lines.length-1)/2)*lineHeight));
  ctx.restore();
}
async function makePdf(id){
  notice('Формирую PDF…');
  const c=await api(`/api/certificates/${id}/render-data`);
  if(!c.image_data)throw new Error('Фон сертификата недоступен');
  const img=new Image();
  await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=c.image_data});
  const canvas=document.createElement('canvas');
  canvas.width=1672;canvas.height=941;
  const x=canvas.getContext('2d');
  x.drawImage(img,0,0,canvas.width,canvas.height);
  const f=JSON.parse(c.fields_json||'{}');
  drawFitted(x,c.student_name,f.name||{x:50,y:50,size:38,maxWidth:62,minSize:16},canvas.width,canvas.height,'#112445','800');
  drawFitted(x,`Курс: «${c.course_title}»`,f.course||{x:50,y:66,size:22,maxWidth:64,minSize:13,maxLines:2},canvas.width,canvas.height,'#f7d77e','700');
  drawFitted(x,c.teacher_name,f.teacher||{x:38,y:84.8,size:15,maxWidth:20,minSize:9},canvas.width,canvas.height,'#f7d77e','600');
  drawFitted(x,new Date(c.issued_at).toLocaleDateString('ru-RU'),f.date||{x:68,y:84.8,size:15,maxWidth:16,minSize:11},canvas.width,canvas.height,'#f7d77e','600');
  drawFitted(x,c.serial_number,f.serial||{x:50,y:94,size:10,maxWidth:38,minSize:8},canvas.width,canvas.height,'#d6b866','600');
  const q=document.createElement('div');q.style.position='fixed';q.style.left='-9999px';document.body.append(q);
  new QRCode(q,{text:c.verify_url,width:320,height:320,correctLevel:QRCode.CorrectLevel.M});
  await new Promise(r=>setTimeout(r,40));
  const qi=q.querySelector('canvas,img'),p=f.qr||{x:90.2,y:78.5,size:8.6},size=canvas.width*p.size/100;
  x.fillStyle='#fff';x.fillRect(canvas.width*p.x/100-size/2-5,canvas.height*p.y/100-size/2-5,size+10,size+10);
  x.drawImage(qi,canvas.width*p.x/100-size/2,canvas.height*p.y/100-size/2,size,size);q.remove();
  const jpg=canvas.toDataURL('image/jpeg',.95),pdf=pdfWithJpeg(dataUrlBytes(jpg),canvas.width,canvas.height),a=document.createElement('a');
  const pdfUrl=URL.createObjectURL(new Blob([pdf],{type:'application/pdf'}));
  a.href=pdfUrl;a.download=`certificate-${c.serial_number}.pdf`;a.style.display='none';
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(pdfUrl),60000);notice('PDF готов и скачан');
}
async function verify(serial,code){$('#verify').hidden=false;try{const c=await api(`/api/certificates/verify/${encodeURIComponent(serial)}?code=${encodeURIComponent(code)}`);$('#verifyResult').innerHTML=`<h3 class="${c.valid?'ok':'bad'}">${c.valid?'✓ Сертификат действителен':'✕ Сертификат отозван'}</h3><p><b>Получатель:</b> ${esc(c.student_name)}</p><p><b>Курс:</b> ${esc(c.course_title)}</p><p><b>Серийный номер:</b> ${esc(c.serial_number)}</p><p><b>Дата выдачи:</b> ${new Date(c.issued_at).toLocaleDateString('ru-RU')}</p><p><b>Преподаватель:</b> ${esc(c.teacher_name||'—')}</p>`}catch(err){$('#verifyResult').innerHTML=`<h3 class="bad">✕ ${esc(err.message)}</h3>`}}
const params=new URLSearchParams(location.search);if(params.get('verify'))verify(params.get('verify'),params.get('code')||'');else currentUser().then(u=>{const user=u?.user||u;if(!user)throw new Error('Войдите в систему');setPortalNav(user);return user.role==='teacher'?teacher():user.role==='student'?student():teacher()}).catch(e=>notice(e.message,true));
