<div align="center">

# dsh-acp-a2a

**DeepSeek Harness को Zed (ACP stdio) और मल्टी-एजेंट नेटवर्क (A2A v1.0.1) से जोड़ें — ज़ीरो डिपेंडेंसी, DNS-आधारित SSRF सुरक्षा और Fail-Closed कॉन्स्टेंट-टाइम ऑथ के साथ।**

वर्तमान संस्करण `v0.1.3` · `DSH ^0.4.1-alpha.1` · `Node ^24.22.3 || >=26.13.1` · `Zero Runtime Deps` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · **हिन्दी** · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> संगतता: DSH `^0.4.1-alpha.1` (डिफ़ॉल्ट PTC मोड संरेखित) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · शून्य तृतीय-पक्ष रनटाइम निर्भरताएँ
<!-- /automd:compat -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-acp-a2a-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-acp-a2a-flow-light.svg">
  <img alt="dsh-acp-a2a ACP + A2A v1.0.1 ड्यूल-प्रोटोकॉल आर्किटेक्चर" src="docs/assets/dsh-acp-a2a-flow-light.svg" width="100%">
</picture>

## `dsh-acp-a2a` क्यों?

Zed जैसे **ACP एडिटर** से DSH चलाने या बाहरी **A2A v1.0.1 एजेंट्स** के साथ स्ट्रीमिंग टास्क साझा करने के लिए कस्टम ब्रिज लिखने में SSE इंजेक्शन, DNS-रीबाइंडिंग SSRF और प्लेनटेक्स्ट टोकन लीक का खतरा रहता है।

| चुनौती | मैन्युअल ब्रिज स्क्रिप्ट | `dsh-acp-a2a` के साथ |
| :--- | :--- | :--- |
| **एडिटर और एजेंट इंटरऑप** | ACP stdio और A2A HTTP अलग-अलग मेंटेन करें | **एक पैकेज में दोनों**: ACP NDJSON ब्रिज + A2A v1.0.1 सर्वर व क्लाइंट |
| **आउटबाउंड SSRF जोखिम** | रिमोट AgentCard फेच में प्राइवेट IP रीडायरेक्ट/DNS रीबाइंडिंग | `assertSafeOutboundUrlWithDns` + `redirect: 'error'` प्राइवेट IP व मेटाडेटा ब्लॉक करता है |
| **इनबाउंड ऑथ और प्लेनटेक्स्ट की** | कॉन्फ़िग में हार्डकोड टोकन या खाली सीक्रेट बायपास | केवल `${credential:REF}` (`dsh-keyseam` द्वारा), `timingSafeEqual` + Fail-Closed |
| **असीमित टास्क मेमोरी** | स्ट्रीमिंग इवेंट व हिस्ट्री अनियंत्रित बढ़ती हैं | `transitions`/`history`/`artifacts` 200 तक सीमित; ओवरसाइज़ बॉडी पर तुरंत `413` |

## 3 चरणों में शुरुआत

### 1. इंस्टॉल करें

```bash
dsh plugin --profile <name> add dsh-acp-a2a
```

### 2. `cordis.patch.yml` में क्रेडेंशियल रेफ़रेंस और अलाउलिस्ट कॉन्फ़िगर करें

```yaml
- insert:
    - id: perrylink-acp-a2a
      name: dsh-acp-a2a
      config:
        agentName: DeepSeek Harness
        bindHost: 127.0.0.1
        bindPort: 0
        authCredentialRef: "${credential:a2a-shared-secret}"
        authMode: either
        allowedHosts: []
```

### 3. पहला अनुरोध सत्यापित करें

A2A HTTP सर्वर शुरू होने के बाद AgentCard जांचें:

```bash
curl -s http://127.0.0.1:<port>/.well-known/agent-card.json
```

उदाहरण प्रतिक्रिया (संक्षिप्त):

```json
{
  "name": "DeepSeek Harness",
  "protocolVersion": "1.0",
  "capabilities": { "streaming": true, "pushNotifications": false }
}
```

## मुख्य क्षमताएँ और एक्सपोर्ट्स

- **A2A v1.0.1 द्वि-दिशात्मक रनटाइम (`dsh-acp-a2a/a2a`)**: `GET /.well-known/agent-card.json`, `A2A-Version: 1.0`, `SendMessage`, `GetTask`, `CancelTask`, `SendStreamingMessage` (`\r`/`\n` सैनिटाइज़्ड SSE) और `TASK_STATE_INPUT_REQUIRED` रिकवरी।
- **ACP (Zed) stdio JSON-RPC ब्रिज (`dsh-acp-a2a/acp`)**: `initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/update`, `AbortController` रद्दीकरण और `session.commands.skill` (`dsh-skill-graft` के साथ)।
- **ज़ीरो-डिपेंडेंसी सिक्योरिटी कोर (`dsh-acp-a2a/security`)**: `assertSafeOutboundUrlWithDns` (हेक्स IPv4-mapped IPv6 सहित), `${credential:REF}` सत्यापन और कॉन्स्टेंट-टाइम Bearer / HMAC-SHA256।

| एक्सपोर्ट पाथ | विवरण |
| :--- | :--- |
| `dsh-acp-a2a` | `ctx.provide('acpA2a', service)` रजिस्टर करने वाला Cordis प्लगइन एंट्री पॉइंट |
| `dsh-acp-a2a/a2a` | A2A v1.0.1 सर्वर, क्लाइंट, बाउंडेड टास्क स्टोर और SSE यूटिलिटीज़ |
| `dsh-acp-a2a/acp` | ACP stdio NDJSON सेशन ब्रिज और स्किल कमांड अनाउंसर |
| `dsh-acp-a2a/security` | एसिंक DNS SSRF गार्ड, क्रेडेंशियल रेफ़ वैलिडेटर और कॉन्स्टेंट-टाइम ऑथ |

## कॉन्फ़िगरेशन

| कुंजी | प्रकार | डिफ़ॉल्ट | विवरण |
| :--- | :--- | :--- | :--- |
| `agentName` | `string` | `'DeepSeek Harness'` | AgentCard में प्रदर्शित एजेंट का नाम |
| `agentUrl` | `string` | स्वतः निर्मित | AgentCard में घोषित बेस URL |
| `bindHost` | `string` | `'127.0.0.1'` | A2A HTTP सर्वर बाइंड होस्ट (डिफ़ॉल्ट केवल लूपबैक) |
| `bindPort` | `number` | `0` | लिसनिंग पोर्ट (`0` = OS द्वारा स्वचालित पोर्ट) |
| `allowLoopbackOutbound` | `boolean` | `false` | लोकल टेस्टिंग हेतु `A2AClient` को लूपबैक की अनुमति |
| `allowedHosts` | `string[]` | `[]` | वैकल्पिक आउटबाउंड होस्ट अलाउलिस्ट |
| `authCredentialRef` | `string` | `undefined` | इनबाउंड ऑथ रेफ़रेंस (केवल `${credential:REF}`, प्लेनटेक्स्ट अस्वीकृत) |
| `authMode` | `'bearer' \| 'hmac' \| 'either'` | `'either'` | स्वीकृत इनबाउंड ऑथ मोड |

## सुरक्षा सीमाएँ

1. **DNS-आधारित आउटबाउंड SSRF गार्ड**: हर `A2AClient` डिस्कवरी और RPC पर `assertSafeOutboundUrlWithDns` व `redirect: 'error'` लागू होता है, जो प्राइवेट IPv4/IPv6, हेक्स `::ffff:xxxx:xxxx`, `169.254.169.254` और गैर-HTTPS को ब्लॉक करता है।
2. **Fail-Closed इनबाउंड ऑथ**: `authCredentialRef` या `policy.required === true` होने पर खाली सीक्रेट या अमान्य सिग्नेचर `crypto.timingSafeEqual` से अस्वीकृत होते हैं।
3. **शून्य प्लेनटेक्स्ट सीक्रेट्स**: कॉन्फ़िग केवल `${credential:REF}` स्वीकार करता है और `dsh-keyseam` से हाइड्रेट करता है।
4. **DoS और SSE इंजेक्शन सुरक्षा**: `transitions`/`history`/`artifacts` 200 तक सीमित; ओवरसाइज़ बॉडी पर `413`; SSE फ़ील्ड्स से `\r`/`\n` हटाया जाता है।

## FAQ और विकास

**कॉन्फ़िग में सीधे प्लेनटेक्स्ट Bearer टोकन क्यों नहीं लिख सकते?**
`cordis.patch.yml` या Git में लीक रोकने के लिए। इसे `dsh-keyseam` में सहेजें और `${credential:REF}` उपयोग करें।

**क्या डिफ़ॉल्ट रूप से कोई पब्लिक पोर्ट खुलता है?**
नहीं। `bindHost` डिफ़ॉल्ट रूप से `127.0.0.1` है।

**विकास और सत्यापन**:

```bash
npm test
node scripts/check-readme-sync.mjs
```

[Apache-2.0](LICENSE) लाइसेंस के अंतर्गत प्रकाशित।
