'use strict';
const domain=require('../public/lab-domain');
function installLabRoutes(app,{db,requireAuth}){
  if(!db.prepare('PRAGMA table_info(lab_progress)').all().some(c=>c.name==='revision'))db.exec('ALTER TABLE lab_progress ADD COLUMN revision INTEGER NOT NULL DEFAULT 0');
  function progress(row,id){let state;try{state=domain.normalize(id,JSON.parse(row?.state||'null'));}catch{state=domain.initial(id);}return{lab:id,state,completed:!!row?.completed,revision:row?.revision||0,updated_at:row?.updated_at||null};}
  app.get('/api/labs/progress',requireAuth('student','teacher'),(req,res)=>{
    try{res.json(db.prepare('SELECT * FROM lab_progress WHERE user_id=?').all(req.user.id).filter(row=>domain.ids.includes(row.lab)).map(row=>progress(row,row.lab)));}
    catch{res.status(500).json({error:'Не удалось загрузить практику. Локальная копия остаётся на устройстве.'});}
  });
  app.put('/api/labs/:id/progress',requireAuth('student','teacher'),(req,res)=>{
    const id=req.params.id;if(!domain.ids.includes(id))return res.status(404).json({error:'Лаборатория не найдена'});
    try{
      const state=domain.validate(id,req.body.state),revision=req.body.revision;
      if(revision!==undefined&&(!Number.isSafeInteger(revision)||revision<0))return res.status(400).json({error:'Некорректная версия практики'});
      const outcome=db.transaction(()=>{
        const row=db.prepare('SELECT * FROM lab_progress WHERE user_id=? AND lab=?').get(req.user.id,id),current=progress(row,id);
        // A retry after a lost response succeeds if the canonical state already matches.
        if(row&&JSON.stringify(current.state)===JSON.stringify(state))return{status:200,body:current};
        if(revision!==undefined&&revision!==current.revision)return{status:409,body:{error:'Практика изменена на другом устройстве',progress:current}};
        const completed=current.completed||domain.result(id,state).completed,next=current.revision+1;
        db.prepare('INSERT INTO lab_progress(user_id,lab,state,completed,revision) VALUES(?,?,?,?,?) ON CONFLICT(user_id,lab) DO UPDATE SET state=excluded.state,completed=MAX(lab_progress.completed,excluded.completed),revision=excluded.revision,updated_at=CURRENT_TIMESTAMP').run(req.user.id,id,JSON.stringify(state),completed?1:0,next);
        return{status:200,body:{lab:id,state,completed,revision:next}};
      })();res.status(outcome.status).json(outcome.body);
    }catch(error){res.status(error.status||500).json({error:error.status?error.message:'Не удалось сохранить практику. Повторите отправку.'});}
  });
}
module.exports={installLabRoutes};
