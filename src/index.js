import express from 'express'
import bodyParser from 'body-parser'
import config from './config.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { registerCaseTools } from './mcp/tools/caseTools.js'

const app = express()
app.use(express.json())
app.use(express.static('public'))

const server = new McpServer({ name: 'aliyun-judicial-mcp', version: '0.1.0' })
registerCaseTools(server)

const transport = new StreamableHTTPServerTransport({ app, path: '/mcp' })
await server.connect(transport)

app.post('/mcp/session', async (req, res) => {
  const sessionId = req.query.session || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  res.json({ sessionId, url: '/mcp' })
})

app.get('/api/ping', (_req, res) => {
  res.json({ ok: true })
})

app.post('/api/aliyun/judicial', async (req, res) => {
  try {
    const { payload, tool, facts, claims, metadata, options } = req.body || {}
    const text = payload || [facts, claims].filter(Boolean).join('\n')
    const parseObj = () => {
      try { return typeof payload === 'string' ? JSON.parse(payload) : (payload || {}) } catch { return {} }
    }
    const localForTool = t => {
      const p = parseObj()
      if (t === 'admin_review_question_engine') {
        const questions = [
          '请提供申请人身份信息与联系方式',
          '作出具体行政行为的机关名称是什么？文书送达时间多久？',
          '请明确复议请求（撤销/变更/确认违法/责令履职等）',
          '是否已尝试行政申诉或其他救济？是否超过60日？',
          '关键证据有哪些？形式为何？有无决定书、回执、录音文字稿？'
        ]
        const answers = p.answers || {}
        const keyPoints = Object.entries(answers).map(([k, v]) => `${k}: ${v}`)
        const summary = `${p.currentSummary || ''}\n${keyPoints.join('\n')}`.trim()
        return { questions, keyPoints, summary, reason: '本地模拟（未配置阿里云），依据复议要素生成' }
      }
      if (t === 'admin_review_classify') {
        const s = String(text)
        let inScope = false, cause = '其他'
        if (/行政处罚|罚单|罚款|拘留/.test(s)) { inScope = true; cause = '不服行政处罚决定' }
        else if (/行政许可|许可决定|资质|执照/.test(s)) { inScope = true; cause = '不服行政许可决定' }
        else if (/不作为|未履行|长期不回复/.test(s)) { inScope = true; cause = '行政不作为' }
        else if (/行政强制|强制措施/.test(s)) { inScope = true; cause = '不服行政强制措施' }
        return { inScope, cause, reason: '本地模拟（未配置阿里云），依据受案范围初判', confidence: inScope ? 0.7 : 0.4 }
      }
      if (t === 'admin_review_materials_guide') {
        const cause = p.cause || '不服行政处罚'
        const applicantType = p.applicantType || '个人'
        const requiredMaterials = ['行政复议申请书', applicantType === '个人' ? '居民身份证明' : '主体资格证明/营业执照复印件', '证据材料清单及复印件']
        if (/行政处罚/.test(cause)) requiredMaterials.push('行政处罚决定书复印件')
        if (/许可/.test(cause)) requiredMaterials.push('行政许可决定或不予许可决定复印件')
        if (/不作为/.test(cause)) requiredMaterials.push('履职申请及收件凭证/沟通记录')
        const templates = [
          '申请书结构：标题、申请人信息、被申请人、复议请求、事实与理由、证据目录',
          '证据提交规范：录音需附文字稿，图片清晰可辨并标注来源',
          '复议请求示例：请求撤销××机关作出之××决定（文号：××）'
        ]
        return { requiredMaterials, templates, reason: '本地模拟材料清单与模板要点' }
      }
      if (t === 'admin_review_materials_audit') {
        const requiredList = p.requiredList || []
        const uploadedList = p.uploadedList || []
        const applicationElements = p.applicationElements || { applicantInfo: true, respondent: true, request: true, factsAndReasons: true, evidenceCatalog: true }
        const missing = requiredList.filter(x => !uploadedList.includes(x))
        const formatIssues = []
        const consistencyIssues = []
        const suggestions = []
        if (!applicationElements.applicantInfo) suggestions.push('补充申请人信息（姓名/主体、地址、联系方式）')
        if (!applicationElements.respondent) suggestions.push('明确被申请人名称，与决定书落款机关一致')
        if (!applicationElements.request) suggestions.push('明确复议请求，并用编号分条')
        if (!applicationElements.factsAndReasons) suggestions.push('补充事实与理由，按时间顺序陈述并引用法律依据')
        if (!applicationElements.evidenceCatalog) suggestions.push('补充证据目录及复印件清单')
        missing.forEach(m => suggestions.push(`补充材料：${m}`))
        const pass = missing.length === 0 && suggestions.length === 0 && formatIssues.length === 0 && consistencyIssues.length === 0
        return { pass, missing, formatIssues, consistencyIssues, suggestions, reason: pass ? '材料完整、要素齐备且规范' : '存在材料缺失或要素不全，需补正' }
      }
      if (t === 'admin_review_eligibility') {
        const days = Number(p.daysSinceDecision || 0)
        const issues = []
        const guidance = []
        if (!p.idProvided) issues.push('未提供身份证明/主体资格证明')
        if (days > 60) issues.push('超过法定申请期限60日')
        if (!p.decisionAgency) issues.push('未明确被申请人（作出具体行政行为的机关）')
        if (!p.intendedAgency) guidance.push('请确认拟向何机关提出复议：通常为上一级行政机关或法律规定的复议机关')
        const pass = issues.length === 0
        return { pass, issues, guidance, reason: pass ? '满足基本形式、时效与主体要求' : '存在形式或时效缺陷，需补充或更正' }
      }
      if (t === 'admin_review_template_precheck') {
        const txt = (p.templateText || '')
        const suggestions = []
        if (!/事实和理由/.test(txt)) suggestions.push('补充“事实与理由”段并条理化陈述具体行政行为、事实与法律依据')
        if (!/复议请求|请求事项|请求撤销/.test(txt)) suggestions.push('明确“复议请求”，如“请求撤销××行政处罚决定（文号：××）”')
        if (!/被申请人|行政机关/.test(txt)) suggestions.push('明确被申请人名称，与决定书落款机关一致')
        if (!/证据|附件|证据材料/.test(txt)) suggestions.push('列示证据目录（决定书、收件回执、录音文字稿等）与附件清单')
        const ok = suggestions.length === 0
        return { ok, suggestions, reason: ok ? '模板结构完整且要素齐备' : '模板要素不全，建议按复议申请要素完善' }
      }
      if (t === 'admin_review_advice') {
        const missing = p.missing || []
        const advice = []
        if (missing.includes('身份')) advice.push('补充身份证明或企业营业执照复印件')
        if (missing.includes('证据')) advice.push('提交证据目录及复印件，录音类附文字稿并注明来源')
        advice.push('规范行政复议申请书格式：标题、申请人信息、被申请人、复议请求、事实与理由、证据目录')
        const guidance = []
        const cause = p.cause || ''
        if (/行政处罚/.test(cause)) guidance.push('通常向作出处罚决定机关的上一级行政机关申请复议')
        else if (/行政许可/.test(cause)) guidance.push('向许可决定机关的上一级行政机关申请复议')
        else if (/不作为/.test(cause)) guidance.push('向负有法定职责的机关的上一级行政机关申请复议，必要时保留行政诉讼通道')
        else guidance.push('依据《行政复议法》相关管辖规则选择有权复议机关')
        return { advice, guidance, reason: '本地模拟建议与指引' }
      }
      if (t === 'admin_review_pre_audit_report') {
        const inScope = !!p.inScope
        const eligibilityPass = !!p.eligibilityPass
        const materialsPass = !!p.materialsPass
        const issues = p.issues || []
        const guidance = p.guidance || []
        let conclusion = '预审通过'
        const details = []
        const nextActions = []
        if (!inScope) { conclusion = '不予受理建议'; details.push('不属于行政复议受案范围'); nextActions.push('考虑行政诉讼或其他救济渠道') }
        else if (!eligibilityPass) { conclusion = '不予受理建议'; details.push('申请不满足时效/主体/被申请人明确要求'); nextActions.push('依据《行政复议法》补正或改向其他渠道') }
        else if (!materialsPass) { conclusion = '需补充材料'; details.push(...issues); nextActions.push('按指引补齐材料后重新提交预审') }
        if (guidance.length) nextActions.push(...guidance)
        return { conclusion, details, nextActions, reason: '本地模拟预审意见书' }
      }
      return { text: 'unsupported tool' }
    }
    if (!config.aliyun.endpoint || !config.aliyun.apiKey) {
      const data = localForTool(tool || 'admin_review_classify')
      res.json({ ok: true, reason: '本地模拟（未配置阿里云）', data })
      return
    }
    const prompts = {
      admin_review_classify: '你是行政复议预审员。请根据事实与诉求，判断是否属于行政复议受案范围，并给出案由。只输出JSON：{"inScope":bool,"cause":"案由","reason":"理由","confidence":0-1}。',
      admin_review_eligibility: '你是行政复议资格审查助手。根据输入生成JSON：{"pass":bool,"issues":[],"guidance":[],"reason":""}，中文输出，严格JSON。',
      admin_review_template_precheck: '你是行政复议申请书模板预审助手。根据输入文本生成JSON：{"ok":bool,"suggestions":[],"reason":""}，中文输出，严格JSON。',
      admin_review_advice: '你是行政复议顾问。根据案由与缺失项生成JSON：{"advice":[],"guidance":[],"reason":""}，中文输出，严格JSON。',
      admin_review_question_engine: '你是行政复议问答助手。根据已有摘要与回答生成JSON：{"questions":[],"keyPoints":[],"summary":"","reason":""}，中文输出，严格JSON。',
      admin_review_materials_guide: '你是行政复议材料清单助手。根据案由与申请人类型生成JSON：{"requiredMaterials":[],"templates":[],"reason":""}，中文输出，严格JSON。',
      admin_review_materials_audit: '你是行政复议材料预审助手。根据输入生成JSON：{"pass":bool,"missing":[],"formatIssues":[],"consistencyIssues":[],"suggestions":[],"reason":""}，中文输出，严格JSON。',
      admin_review_pre_audit_report: '你是行政复议预审意见书助手。根据输入生成JSON：{"conclusion":"","details":[],"nextActions":[],"reason":""}，中文输出，严格JSON。'
    }
  const system = prompts[tool || 'admin_review_classify']
  const r = await fetch(config.aliyun.endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'authorization': `Bearer ${config.aliyun.apiKey}` },
    body: JSON.stringify({ model: 'qwen-turbo', messages: [{ role: 'system', content: system }, { role: 'user', content: text }], temperature: 0.2 })
  })
  let jr, content
  try { jr = await r.json() } catch { jr = { raw: await r.text().catch(() => '') } }
  content = jr?.choices?.[0]?.message?.content || jr?.output_text || jr?.raw || ''
  let data
  try { data = JSON.parse(content) } catch { data = { text: content } }
  const t = tool || 'admin_review_classify'
  let fallback = false
  if (t === 'admin_review_question_engine') fallback = !(data && Array.isArray(data.questions) && data.questions.length)
  else if (t === 'admin_review_classify') fallback = !(data && typeof data.inScope === 'boolean')
  else if (t === 'admin_review_eligibility') fallback = !(data && typeof data.pass === 'boolean')
  else if (t === 'admin_review_template_precheck') fallback = !(data && typeof data.ok === 'boolean')
  else if (t === 'admin_review_advice') fallback = !(data && Array.isArray(data.advice))
  else if (t === 'admin_review_materials_guide') fallback = !(data && Array.isArray(data.requiredMaterials))
  else if (t === 'admin_review_materials_audit') fallback = !(data && typeof data.pass === 'boolean')
  else if (t === 'admin_review_pre_audit_report') fallback = !(data && typeof data.conclusion === 'string')
  if (fallback) data = localForTool(t)
  res.json({ ok: true, reason: '远端响应', data })
  } catch (e) {
    res.status(500).json({ ok: false, reason: '调用远端失败', error: String(e) })
  }
})

app.post('/api/aliyun/chat', async (req, res) => {
  try {
    const { messages, model } = req.body || {}
    if (!config.aliyun.endpoint || !config.aliyun.apiKey) {
      const last = messages?.slice(-1)?.[0]?.content || ''
      const reply = last.includes('不想告诉') ? '可暂不提供个人隐私信息，但需至少提供联系方式以便沟通办理。' : '请继续描述具体情况（机关、时间、请求、证据），我将为你生成材料与预审意见。'
      res.json({ ok: true, data: { text: reply } })
      return
    }
    const r = await fetch(config.aliyun.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'authorization': `Bearer ${config.aliyun.apiKey}` },
      body: JSON.stringify({ model: model || 'qwen-turbo', messages, temperature: 0.2 })
    })
    let jr
    try { jr = await r.json() } catch { jr = { raw: await r.text().catch(() => '') } }
    const text = jr?.choices?.[0]?.message?.content || jr?.output_text || jr?.raw || ''
    res.json({ ok: true, data: { text } })
  } catch (e) {
    res.status(500).json({ ok: false, reason: '聊天调用失败', error: String(e) })
  }
})

app.listen(config.server.port, () => {
  console.log(`Server listening on http://localhost:${config.server.port}`)
})