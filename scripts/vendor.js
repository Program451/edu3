'use strict';
// Copy pinned npm browser builds. Run after npm ci; no build toolchain required.
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),dest=path.join(root,'public/vendor');
fs.mkdirSync(path.join(dest,'fonts'),{recursive:true});
const copies={
 'dompurify/dist/purify.min.js':'purify.min.js',
 'mammoth/mammoth.browser.min.js':'mammoth.browser.min.js',
 'xlsx/dist/xlsx.full.min.js':'xlsx.full.min.js',
 'qrcodejs/qrcode.min.js':'qrcode.min.js',
 'epubjs/dist/epub.min.js':'epub.min.js',
 'jszip/dist/jszip.min.js':'jszip.min.js',
 'pdfjs-dist/build/pdf.min.mjs':'pdf.min.mjs',
 'pdfjs-dist/build/pdf.worker.min.mjs':'pdf.worker.min.mjs',
 '@fontsource-variable/inter/files/inter-cyrillic-wght-normal.woff2':'fonts/inter-cyrillic-wght-normal.woff2',
 '@fontsource-variable/inter/files/inter-cyrillic-ext-wght-normal.woff2':'fonts/inter-cyrillic-ext-wght-normal.woff2',
 '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2':'fonts/inter-latin-wght-normal.woff2',
 '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2':'fonts/plus-jakarta-sans-latin-wght-normal.woff2'
};
for(const [from,to] of Object.entries(copies))fs.copyFileSync(path.join(root,'node_modules',from),path.join(dest,to));
fs.cpSync(path.join(root,'node_modules/pdfjs-dist/cmaps'),path.join(dest,'cmaps'),{recursive:true});
fs.cpSync(path.join(root,'node_modules/pdfjs-dist/standard_fonts'),path.join(dest,'standard_fonts'),{recursive:true});
console.log('Browser dependencies copied.');

fs.cpSync(path.join(root,'node_modules/pdfjs-dist/wasm'),path.join(dest,'wasm'),{recursive:true});
const licenses=path.join(dest,'licenses');fs.mkdirSync(licenses,{recursive:true});
for(const pkg of ['dompurify','mammoth','xlsx','qrcodejs','epubjs','jszip','pdfjs-dist','@fontsource-variable/inter','@fontsource-variable/plus-jakarta-sans']){
  const dir=path.join(root,'node_modules',pkg);
  for(const file of fs.readdirSync(dir).filter(f=>/^(license|licence|ofl|notice)/i.test(f))){
    if(fs.statSync(path.join(dir,file)).isFile())fs.copyFileSync(path.join(dir,file),path.join(licenses,pkg.replaceAll('/','-')+'-'+file));
  }
}
