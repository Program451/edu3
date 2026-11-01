# Зависимости и материалы

Версии npm-зависимостей зафиксированы в `package-lock.json`. Их лицензии сохраняются в соответствующих пакетах `node_modules`; при подготовке браузерных сборок копии основных лицензий помещаются в `public/vendor/licenses`.

| Компонент | Источник / лицензия |
| --- | --- |
| A-Frame 1.8.0 | [A-Frame](https://github.com/aframevr/aframe), MIT; файл `public/vendor/AFRAME-LICENSE.txt` |
| PDF.js | [Mozilla PDF.js](https://github.com/mozilla/pdf.js), Apache-2.0; дополнительные лицензии декодеров находятся в `vendor/wasm` |
| DOMPurify | [DOMPurify](https://github.com/cure53/DOMPurify), Apache-2.0 или MPL-2.0 |
| Mammoth | [Mammoth](https://github.com/mwilliamson/mammoth.js), BSD-2-Clause |
| SheetJS CE 0.20.3 | [Официальный дистрибутив](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/), Apache-2.0 |
| epub.js / JSZip | Лицензии соответствующих npm-пакетов |
| QRCode.js | MIT, пакет `qrcodejs` |
| Inter / Plus Jakarta Sans | SIL Open Font License, пакеты Fontsource |

`public/models/cute_robot.glb` сохранён из предоставленного пользователем архива как исходный материал и больше не используется интерфейсом. Его авторская лицензия в архиве не указана; общая лицензия проекта не распространяется на эту модель. Новый помощник в `public/aigul-avatar.js` создан для этого проекта из стандартных геометрических примитивов Three.js, входящего в A-Frame. Он работает без исходного GLB.

Демонстрационный PDF и короткое видео с тестовым изображением в `demo/` созданы для этого проекта; они не содержат реальных учебных работ или персональных данных. Макеты Google Stitch использованы как направление дизайна. Общая лицензия на исходный пользовательский проект не назначалась автоматически.
