'use strict';
const {complete}=require('../utils/ai');
// Intentionally prints no headers, configuration values or raw provider errors.
complete([{role:'user',content:'Ответь одним словом: работает.'}],{max_tokens:150,temperature:0})
  .then(answer=>console.log('Gemini подключён. Ответ: '+answer))
  .catch(error=>{console.error(error.message);process.exitCode=1;});
