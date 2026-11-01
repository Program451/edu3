 'use strict';
const { verifySession } = require('./session');
function requireAuth(...roles) {
  return (req,res,next) => {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) return res.status(401).json({error:'Войдите в систему'});
    try {
      req.user = verifySession(header.slice(7));
    } catch { return res.status(401).json({error:'Сессия завершена. Войдите снова.'}); }
    if (roles.length && !roles.includes(req.user.role)) return res.status(403).json({error:'Недостаточно прав'});
    res.set('Cache-Control','no-store');
    next();
  };
}
module.exports={requireAuth};
