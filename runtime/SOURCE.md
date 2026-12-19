# Node.js 24.24.0 · Windows x64

`node.exe` 和 `LICENSE.txt` 來自 [Node.js 官方 Windows x64 ZIP](https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip)。兩個檔案保留原始位元內容，授權檔原名為 `LICENSE`。執行檔的 Windows 數位簽章已驗證，發行者為 OpenJS Foundation。

## 核對檔案

[官方 SHA-256 清單](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt) 提供 ZIP 和 `win-x64/node.exe` 的雜湊值。

| 檔案 | SHA-256 |
| --- | --- |
| `node-v24.24.0-win-x64.zip` | `97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc` |
| `node.exe` | `48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e` |
| `LICENSE.txt` | `64baf6633cdbe45fcb8c0cabcb9c278b325b1ff1f828b51481d4e4e2b4c8c7c6` |

在 `meeting-notes` 目錄內可用 PowerShell 核對。

```powershell
Get-FileHash -LiteralPath .\runtime\node.exe -Algorithm SHA256
Get-AuthenticodeSignature -LiteralPath .\runtime\node.exe
```

本程式只使用 Node.js 內建模組。免安裝包不含 npm、開發工具或 Codex。此版本不會自行下載或更新執行檔。請定期取得經驗證的新版，更新前停止服務並另外備份 `data`。
