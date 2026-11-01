'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const mammoth = require('mammoth');

// Use the maintained PDF.js parser already used by the portal's reader.
// Bound both pages and output; scans/legacy DOC remain for teacher review.
async function extractDocumentText(file, maxChars = 8000) {
  return (await extractDocumentPages(file,50,maxChars)).map(p=>p.text).join('\n').slice(0,maxChars);
}
async function extractDocumentPages(file, maxPages = 50, maxChars = 120000) {
  const ext = path.extname(file).toLowerCase();
  if (['.txt','.md'].includes(ext)) return [{page:null,text:(await fs.readFile(file,'utf8')).slice(0,maxChars)}];
  if (ext === '.docx') return [{page:null,text:(await mammoth.extractRawText({path:file})).value.slice(0,maxChars)}];
  if (ext !== '.pdf') return [];
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({data:new Uint8Array(await fs.readFile(file)),useSystemFonts:true,isEvalSupported:false});
  try {
    const doc = await task.promise;
    let size = 0;const pages=[];
    for (let pageNumber=1;pageNumber<=Math.min(doc.numPages,maxPages)&&size<maxChars;pageNumber++) {
      let text='';
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      for (const item of content.items) if ('str' in item) {
        text += item.str + (item.hasEOL ? '\n' : ' ');
        if (size+text.length >= maxChars) break;
      }
      text=text.slice(0,maxChars-size).trim();pages.push({page:pageNumber,text});size+=text.length;page.cleanup();
    }
    return pages;
  } finally { await task.destroy(); }
}
module.exports = {extractDocumentText,extractDocumentPages};
