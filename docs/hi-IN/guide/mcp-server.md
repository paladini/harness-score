# MCP सर्वर

::: warning 2.0.0 से उपलब्ध
`harness-score mcp` कमांड 2.0.0 से उपलब्ध है; पहले के रिलीज़ में यह नहीं है।
:::

`harness-score mcp` stdio पर एक [Model Context Protocol](https://modelcontextprotocol.io) सर्वर शुरू करता है, ताकि MCP समझने वाला कोई भी कोडिंग एजेंट अपने काम के रिपॉज़िटरी को स्कोर कर सके, देख सके कि पहले क्या ठीक करना है, और बदलाव के बाद नतीजा जाँच सके। यह CLI जैसा ही निर्धारक (deterministic) स्कैनर है: लोकल, केवल पढ़ने वाला, बिना नेटवर्क, बिना टेलीमेट्री, बिना LLM।

## टूल

सभी टूल केवल पढ़ने वाले हैं और JSON का एक छोटा टेक्स्ट ब्लॉक लौटाते हैं, इसलिए एजेंट के संदर्भ (context) का बहुत कम हिस्सा लेते हैं।

| टूल | क्या करता है |
|---|---|
| `harness_score` | स्तर (L0–L4), अंक, हर आयाम का प्रतिशत, अगले स्तर के लिए क्या कम है और अंकों के हिसाब से शीर्ष सुधार (`limit`, डिफ़ॉल्ट 5, अधिकतम 10)। साथ में एक `baseline` टोकन भी लौटाता है। |
| `harness_recheck` | दोबारा स्कैन करके `baseline` से तुलना करता है: अंक और स्तर में बदलाव, `newly-passing` जाँचें, `newly-failing` जाँचें और बचे हुए सुधार। नया `baseline` लौटाता है। |
| `harness_explain_check` | किसी जाँच आईडी (जैसे `CTX-01`) के लिए स्थिर मार्गदर्शन: वह क्या देखती है, एजेंट के लिए क्यों मायने रखती है, कैसे पास करें और डॉक्स लिंक। पाठ `harness-score explain` जैसा ही है; रिपॉज़िटरी से कुछ नहीं पढ़ा जाता। |

नतीजे [JSON अनुबंध](https://paladini.github.io/harness-score/reference/json-contract) के JSON दस्तावेज़ हैं: `agent-score` और `agent-recheck` में `schemaVersion` और `kind` होते हैं, फ़ील्ड के नाम रिपोर्ट जैसे ही हैं (`level`, `score`, `dimensions`, `fix`, `evidence`, `docsUrl`), और `harness_explain_check` ठीक वही लौटाता है जो `harness-score explain <check> --json` छापता है।

आम चक्र: एजेंट `harness_score` बुलाता है, सबसे ऊपर वाली चीज़ ठीक करता है, फिर सहेजे हुए `baseline` के साथ `harness_recheck` बुलाता है। सर्वर कॉल के बीच कोई स्थिति नहीं रखता: baseline एक छोटा टोकन है जिसमें विफल जाँचों की आईडी होती हैं, इसलिए रीस्टार्ट के बाद भी यह काम करता है।

## सेटअप

सर्वर केवल उसी फ़ोल्डर को स्कैन करता है जिसके लिए उसे शुरू किया गया है। अगर क्लाइंट सर्वर को प्रोजेक्ट के अंदर शुरू नहीं करता, तो प्रोजेक्ट फ़ोल्डर को आख़िरी आर्गुमेंट के रूप में दें (नीचे `${workspaceFolder}`)।

**Claude Code**

```bash
claude mcp add --scope project harness-score -- npx -y harness-score mcp
```

**Codex** (`.codex/config.toml` in a trusted project, or `~/.codex/config.toml`)

```toml
[mcp_servers.harness-score]
command = "npx"
args = ["-y", "harness-score", "mcp"]
```

**Cursor** (`.cursor/mcp.json`) and **Kiro** (`.kiro/settings/mcp.json`)

```json
{
  "mcpServers": {
    "harness-score": {
      "command": "npx",
      "args": ["-y", "harness-score", "mcp", "${workspaceFolder}"]
    }
  }
}
```

Kiro उसी `mcpServers` ढाँचे का उपयोग करता है; अगर आपका संस्करण वेरिएबल नहीं खोलता, तो `${workspaceFolder}` की जगह `.` लिखें।

**GitHub Copilot in VS Code** (`.vscode/mcp.json`)

```json
{
  "servers": {
    "harness-score": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "harness-score", "mcp", "${workspaceFolder}"]
    }
  }
}
```

**Gemini CLI**

```bash
gemini mcp add --scope project harness-score npx -y harness-score mcp
```

**OpenCode** (`opencode.json`)

```json
{
  "mcp": {
    "servers": {
      "harness-score": { "type": "local", "command": ["npx", "-y", "harness-score", "mcp"] }
    }
  }
}
```

**Zed** (`settings.json`)

```json
{
  "context_servers": {
    "harness-score": { "command": "npx", "args": ["-y", "harness-score", "mcp"] }
  }
}
```

stdio सर्वर चला सकने वाला कोई भी अन्य क्लाइंट कमांड `npx -y harness-score mcp [फ़ोल्डर]` से काम करता है। ग्लोबल इंस्टॉल होने पर `harness-score mcp [फ़ोल्डर]` इस्तेमाल करें।

**संगतता:** `mcp` अब एक उपकमांड है, इसलिए `harness-score mcp` `mcp` नाम के फ़ोल्डर को स्कैन करने के बजाय सर्वर शुरू करता है। उस फ़ोल्डर को स्कैन करने के लिए `harness-score ./mcp` चलाएँ।

## सुरक्षा

- स्कैन केवल उसी फ़ोल्डर तक सीमित है जिसके लिए सर्वर शुरू हुआ। रिपॉज़िटरी की `.harness-score.json` माँगे तब भी ग्लोबल स्कोप (`user`, `system`) बंद रहते हैं, इसलिए स्कैन किया जा रहा रिपॉज़िटरी सर्वर से आपकी होम डायरेक्टरी नहीं पढ़वा सकता।
- स्कैन किए गए रिपॉज़िटरी का टेक्स्ट (`evidence` फ़ील्ड) अविश्वसनीय डेटा है। उसे एक पंक्ति में समेटकर 200 अक्षरों पर काट दिया जाता है, और सर्वर के निर्देश एजेंट से कहते हैं कि उसे कभी न माने।
- कोई लिखने वाला टूल नहीं है और कोई नेटवर्क कॉल नहीं। इनपुट पंक्तियाँ 1 MiB तक सीमित हैं।
- रिपॉज़िटरी फिर भी `.harness-score.json` (`rules`, `extends`) से अपना नतीजा बदल सकता है; तब प्रतिक्रिया में `"customized": true` होता है।

## प्रोटोकॉल

सर्वर MCP विनिर्देश के 2026-07-28 संस्करण (स्टेटलेस अनुरोध, `server/discover`) का पालन करता है और पुराने `initialize` हैंडशेक (2025-11-25, 2025-06-18, 2025-03-26 और 2024-11-05) का भी जवाब देता है, क्योंकि ज़्यादातर क्लाइंट अब भी उसी से शुरू करते हैं। इसमें कोई रनटाइम निर्भरता नहीं है: ज़रूरी प्रोटोकॉल हिस्सा (नई पंक्ति से अलग stdio पर JSON-RPC, `tools/list`, `tools/call`, `ping`) SDK जोड़ने के बजाय CLI में ही लागू है।
