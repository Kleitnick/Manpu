# Сборка для других систем

Сначала `npm ci`, нужен Node.js 24. Тесты запускает `npm test`.

**macOS.** `npm run pack:mac`, нужен Python 3.11 или новее. Команда скачает Electron и соберёт архивы для Apple Silicon и Intel. Запуск на Mac проверяется в GitHub Actions.

**Веб-версия.** `npm run mobile`. Содержимое `release/mobile` нужно выложить на хостинг с HTTPS.

**Android.** `npm run apk`. Нужны JDK 17, Android SDK Platform 35, Build Tools 35.0.0 и переменная `ANDROID_HOME`. При первой сборке в `.work/android-signing` появится ключ подписи. Сохраните его и не публикуйте: без него нельзя выпустить обновление поверх установленной версии.

Публиковать свои сборки можно только с разрешения автора, см. [LICENSE](../LICENSE).
