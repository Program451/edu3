'use strict';
// A small text-only renderer: model output never becomes executable HTML.
const EduAIText = {
  render(target, text) {
    target.replaceChildren(); target.classList.add('ai-rich-text');
    for (const line of String(text).split('\n')) {
      if (!line.trim()) continue;
      const heading = /^#{1,4}\s+/.test(line);
      const el = document.createElement(heading ? 'h3' : 'p');
      const clean = line.replace(/^#{1,4}\s+/,'').replace(/^\s*[-*]\s+/,'• ');
      for (const part of clean.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)) {
        if (part.startsWith('**') && part.endsWith('**')) { const strong = document.createElement('strong'); strong.textContent = part.slice(2,-2); el.append(strong); }
        else if (part.startsWith('`') && part.endsWith('`')) { const code = document.createElement('code'); code.textContent = part.slice(1,-1); el.append(code); }
        else el.append(document.createTextNode(part));
      }
      target.append(el);
    }
  }
};
if (typeof module !== 'undefined') module.exports = {EduAIText};
