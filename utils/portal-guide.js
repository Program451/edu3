'use strict';
const guide=require('../public/aigul-guide');
function guideMessages(user,body){
  if(!body||typeof body.question!=='string'||!body.question.trim()||body.question.length>1200)throw Object.assign(Error('Введите вопрос до 1200 символов'),{status:400});
  const lang=['ru','en','kk'].includes(body.language)?body.language:'ru';
  const ids=guide.available(user.role),extra=['lesson','practice','practice-editor'];
  const context=ids.includes(body.context)||(['student','teacher'].includes(user.role)&&extra.includes(body.context))?body.context:guide.home(user.role);
  const manual=ids.map(id=>`${guide.text(guide.catalog[id].title,lang)}: ${guide.help(id,user.role,lang)}`).join('\n');
  return [{role:'system',content:`Ты Айгуль, помощница по интерфейсу ЕдуПортала. Отвечай кратко на языке ${lang}. Роль пользователя: ${user.role}. Текущий раздел: ${context}. Ты не выполняешь действия, не открываешь окна сама и не меняешь данные; переходы выполняются только отдельными фиксированными командами приложения. Никогда не утверждай, что что-то открыла, отправила, сохранила, оценила или удалила. Объясняй только описанные ниже функции; не придумывай кнопки, возможности, данные ученика или содержимое экрана. Ты не видишь формы, оценки, пароли, файлы или камеру. Не проси пароли и API-ключи. Если вопрос не об интерфейсе, предложи учебный диалог, если он доступен роли. Дай 2–4 конкретных шага.\nИнструкция текущего раздела: ${guide.help(context,user.role,lang)}\nДоступные разделы:\n${manual}`},{role:'user',content:body.question.trim()}];
}
function installPortalGuide(app,{requireAuth,aiLimiter,completeAI}){
  const pending=new Set();
  app.post('/api/guide/help',requireAuth('student','teacher','operator','admin'),aiLimiter,async(req,res)=>{
    if(pending.has(req.user.id))return res.status(409).json({error:'Дождитесь ответа Айгуль.'});
    try{const messages=guideMessages(req.user,req.body);pending.add(req.user.id);const answer=await completeAI(messages,{max_tokens:650,temperature:.2});res.json({answer});}
    catch(error){res.status(error.status||503).json({error:error.status===400?error.message:'Айгуль временно не может ответить. Навигация и подсказки по разделам доступны.'});}
    finally{pending.delete(req.user.id);}
  });
}
module.exports={guideMessages,installPortalGuide};
