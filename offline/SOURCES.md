# 裝置端辨識元件與授權

下列檔案隨程式交付，由同一台會議伺服器提供。執行時無須從第三方網站下載引擎或模型。

## V1.4 增強模式

- [X-ASR](https://github.com/Gilgamesh-J/X-ASR) 的 480 ms 串流中英標點模型，由 [k2-fsa/sherpa-onnx](https://k2-fsa.github.io/sherpa/onnx/x-asr/index.html) 轉為 ONNX。[X-ASR 授權](X-ASR-LICENSE.txt) 及 [sherpa-onnx 授權](Sherpa-LICENSE.txt) 為 Apache 2.0。保留 [發行封裝檔](https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-x-asr-480ms-streaming-zipformer-transducer-zh-en-punct-int8-2026-06-05.tar.bz2) 內未修改的 encoder.int8.onnx、decoder.onnx、joiner.int8.onnx、tokens.txt。封裝的 SHA-256 為 `fa5f63d618e5a01526e275a358bb7772e403f84808a4769fba52cffd8160bf74`。模型來源為 https://github.com/Gilgamesh-J/X-ASR/tree/main 。本專案的 features.mjs、x-worker.mjs 在瀏覽器實作濾波、特徵擷取、串流解碼與切段，模型介面參考發行包 test_onnx.py（Copyright 2026 Xiaomi Corp., Fangjun Kuang）。
- [Microsoft ONNX Runtime Web 1.22.0](https://github.com/microsoft/onnxruntime/tree/v1.22.0/js/web) 取自 [npm 發行包](https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.22.0.tgz)，保留 ort.wasm.bundle.min.mjs、ort-wasm-simd-threaded.mjs、ort-wasm-simd-threaded.wasm。[MIT 授權](ORT-LICENSE.txt) 和 [第三方聲明](ORT-Notices.txt) 隨附。
- [pinyin-pro 3.29.5](https://github.com/zh-lx/pinyin-pro) 為 zh-lx 提供的 [MIT 授權](Pinyin-LICENSE.txt) 字典。pinyin.mjs 為離線產生的字音索引，依序對 U+3400 到 U+9FFF 每一個字查詢該套件的 pinyin 函式，開啟 multiple 選項，使用 array 和無聲調形式。未收錄的字仍可依原字或共用別名匹配。
- speech.mjs 的標點規則依使用者本次提供的 idea-voice.js 調整，用於逐段語音。未附帶原始壓縮檔、錄音或其他應用程式。

## 輕量模式與通用繁體轉換

- [Vosk API](https://github.com/alphacep/vosk-api) 和 [Vosk Mandarin model](https://alphacephei.com/vosk/models) 由 Alpha Cephei 與貢獻者提供，採用 [Apache License 2.0](Apache-2.0.txt)。[vosk-model-small-cn-0.22.zip](https://alphacephei.com/vosk/models/vosk-model-small-cn-0.22.zip) 的 SHA-256 為 `3af8b0e7e0f835ae9d414ce5df580237a3cfb08d586c9fbbb0f7ff29ad5b14ba`。保留模型原始檔案和 README，將最上層目錄更名為 model 並重封裝成 cn-022.tar.gz，SHA-256 為 `b087efe088cda2ce922d0bbee5c7ee25cd3899c89bc71da9ca5de8a8c6de4aff`。
- [vosk-browser 0.0.8](https://github.com/ccoreilly/vosk-browser) 由 Ciaran O’Reilly 與貢獻者提供，採用 [Apache License 2.0](Apache-2.0.txt)。vosk-worker.js 取自 [npm 發行檔](https://registry.npmjs.org/vosk-browser/-/vosk-browser-0.0.8.tgz) 的 dist/vosk.js 內嵌 Worker，含 Vosk WebAssembly。2026-12-17 修改為同源獨立 Worker，以靜態函式取代執行時生成的 Emscripten 呼叫包裝，移除音訊訊息的除錯序列化。原有程式碼聲明保留於檔內。
- [opencc-js 1.4.2](https://github.com/nk2028/opencc-js) 由 The nk2028 Project 提供。cn2t.mjs 取自 [npm 發行檔](https://registry.npmjs.org/opencc-js/-/opencc-js-1.4.2.tgz) 的 dist/esm/cn2t.js，僅變更副檔名。請保留 [MIT 授權](OpenCC-LICENSE.txt)、[第三方聲明](OpenCC-NOTICES.md) 及 [Apache License 2.0](Apache-2.0.txt)。

替換模型時請使用新的檔名，同步更新伺服器允許清單及 device.mjs，避免瀏覽器沿用先前快取。請連同授權文件保存或散布本資料夾。
