import { z } from 'zod'
import config from '../../config.js'
const callAliyun = async (system, user) => {
  if (!config.aliyun.endpoint || !config.aliyun.apiKey) return null
  const r = await fetch(config.aliyun.endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'authorization': `Bearer ${config.aliyun.apiKey}` },
    body: JSON.stringify({ model: 'qwen-turbo', messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: 0.2 })
  })
  const jr = await r.json().catch(async () => ({ raw: await r.text().catch(() => '') }))
  const content = jr?.choices?.[0]?.message?.content || jr?.output_text || ''
  try { return JSON.parse(content) } catch { return null }
}

export const registerCaseTools = server => {
  server.registerTool(
    'admin_review_classify',
    {
      title: '行政复议案由分类',
      description: '依据用户事由与诉求，初步判定是否属于行政复议范围及案由，并给出理由',
      inputSchema: {
        facts: z.string(),
        claims: z.string()
      },
      outputSchema: {
        inScope: z.boolean(),
        cause: z.string(),
        reason: z.string(),
        confidence: z.number()
      }
    },
    async ({ facts, claims }) => {
      const text = `${facts}\n${claims}`
      let local = { inScope: false, cause: '其他', reason: '', confidence: 0.5 }
      if (/行政处罚|罚单|罚款|拘留/.test(text)) { local = { inScope: true, cause: '不服行政处罚决定', reason: '本地规则初判', confidence: 0.7 } }
      else if (/行政许可|许可决定|资质|执照/.test(text)) { local = { inScope: true, cause: '不服行政许可决定', reason: '本地规则初判', confidence: 0.7 } }
      else if (/行政不作为|长期不回复|未履行/.test(text)) { local = { inScope: true, cause: '行政不作为', reason: '本地规则初判', confidence: 0.7 } }
      else if (/行政强制|强制措施/.test(text)) { local = { inScope: true, cause: '不服行政强制措施', reason: '本地规则初判', confidence: 0.7 } }

      // 远端校准（若已配置）
      if (config.aliyun.endpoint && config.aliyun.apiKey) {
        try {
          const r = await fetch(config.aliyun.endpoint, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'authorization': `Bearer ${config.aliyun.apiKey}` },
            body: JSON.stringify({
              model: 'qwen-turbo',
              messages: [
                { role: 'system', content: '你是行政复议预审员。请根据事实与诉求，判断是否属于行政复议受案范围，并给出案由。只输出JSON：{"inScope":bool,"cause":"案由","reason":"理由","confidence":0-1}。' },
                { role: 'user', content: text }
              ],
              temperature: 0.2
            })
          })
          const jr = await r.json().catch(async () => ({ raw: await r.text().catch(() => '') }))
          let remote = null
          const content = jr?.choices?.[0]?.message?.content || jr?.output_text || ''
          try { remote = JSON.parse(content) } catch { remote = null }
          const output = {
            inScope: (remote && typeof remote.inScope === 'boolean') ? remote.inScope : local.inScope,
            cause: (remote && typeof remote.cause === 'string') ? remote.cause : local.cause,
            reason: (remote && remote.reason ? `远端：${remote.reason}` : '') || `本地：${local.reason || '依据受案范围初判'}`,
            confidence: (remote && typeof remote.confidence === 'number') ? remote.confidence : local.confidence
          }
          return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
        } catch (e) {
          const output = { ...local, reason: `本地：${local.reason || '依据受案范围初判'}；远端调用失败，使用回退` }
          return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
        }
      }

      const output = { ...local, reason: `本地：${local.reason || '依据受案范围初判'}` }
      return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
    }
  )

  server.registerTool(
    'admin_review_eligibility',
    {
      title: '行政复议资格与时效管辖审查',
      description: '检查申请人资格、60日时效、被申请人是否明确以及管辖机关，并给出理由',
      inputSchema: {
        applicantType: z.enum(['个人','法人','其他组织']),
        idProvided: z.boolean(),
        daysSinceDecision: z.number().optional(),
        decisionAgency: z.string().optional(),
        intendedAgency: z.string().optional()
      },
      outputSchema: {
        pass: z.boolean(),
        issues: z.array(z.string()),
        guidance: z.array(z.string()),
        reason: z.string()
      }
    },
    async ({ applicantType, idProvided, daysSinceDecision, decisionAgency, intendedAgency }) => {
      const remote = await callAliyun('你是行政复议资格审查助手。生成JSON：{"pass":bool,"issues":[],"guidance":[],"reason":""}。', JSON.stringify({ applicantType, idProvided, daysSinceDecision, decisionAgency, intendedAgency }))
      if (remote && typeof remote.pass === 'boolean') {
        const output = { pass: remote.pass, issues: remote.issues || [], guidance: remote.guidance || [], reason: remote.reason || '' }
        return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
      }
      const issues = []
      const guidance = []
      if (!idProvided) issues.push('未提供身份证明/主体资格证明')
      if (typeof daysSinceDecision === 'number' && daysSinceDecision > 60) issues.push('超过法定申请期限60日')
      if (!decisionAgency) issues.push('未明确被申请人（作出具体行政行为的机关）')
      if (!intendedAgency) guidance.push('请确认拟向何机关提出复议：通常为上一级行政机关或法律规定的复议机关')
      const pass = issues.length === 0
      const reason = pass ? '满足基本形式、时效与主体要求' : '存在形式或时效缺陷，需补充或更正'
      const output = { pass, issues, guidance, reason }
      return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
    }
  )

  server.registerTool(
    'admin_review_template_precheck',
    {
      title: '行政复议申请书模板预审与细化',
      description: '对行政复议申请书（文本/Word提取）进行要素核对与细化建议输出',
      inputSchema: {
        templateText: z.string(),
        caseType: z.string().optional()
      },
      outputSchema: {
        ok: z.boolean(),
        suggestions: z.array(z.string()),
        reason: z.string()
      }
    },
    async ({ templateText, caseType }) => {
      const remote = await callAliyun('你是行政复议申请书模板预审助手。生成JSON：{"ok":bool,"suggestions":[],"reason":""}。', templateText + '\n案由:' + (caseType || ''))
      if (remote && typeof remote.ok === 'boolean') {
        const output = { ok: remote.ok, suggestions: remote.suggestions || [], reason: remote.reason || '' }
        return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
      }
      const suggestions = []
      if (!/事实和理由/.test(templateText)) suggestions.push('补充“事实与理由”段并条理化陈述具体行政行为、事实与法律依据')
      if (!/复议请求|请求事项|请求撤销/.test(templateText)) suggestions.push('明确“复议请求”，如“请求撤销××行政处罚决定（文号：××）”')
      if (!/被申请人|行政机关/.test(templateText)) suggestions.push('明确被申请人名称，与决定书落款机关一致')
      if (!/证据|附件|证据材料/.test(templateText)) suggestions.push('列示证据目录（决定书、收件回执、录音文字稿等）与附件清单')
      const ok = suggestions.length === 0
      const reason = ok ? '模板结构完整且要素齐备' : '模板要素不全，建议按复议申请要素完善'
      const output = { ok, suggestions, reason }
      return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
    }
  )

  server.registerTool(
    'admin_review_advice',
    {
      title: '行政复议材料与指引建议',
      description: '提供补交材料、格式规范建议与复议机关指引，并说明理由',
      inputSchema: {
        cause: z.string(),
        missing: z.array(z.string()).optional(),
        decisionAgency: z.string().optional()
      },
      outputSchema: {
        advice: z.array(z.string()),
        guidance: z.array(z.string()),
        reason: z.string()
      }
    },
    async ({ cause, decisionAgency, missing = [] }) => {
      const remote = await callAliyun('你是行政复议顾问。生成JSON：{"advice":[],"guidance":[],"reason":""}。', JSON.stringify({ cause, decisionAgency, missing }))
      if (remote && Array.isArray(remote.advice)) {
        const output = { advice: remote.advice || [], guidance: remote.guidance || [], reason: remote.reason || '' }
        return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
      }
      const advice = []
      if (missing.includes('身份')) advice.push('补充身份证明或企业营业执照复印件')
      if (missing.includes('证据')) advice.push('提交证据目录及复印件，录音类附文字稿并注明来源')
      advice.push('规范行政复议申请书格式：标题、申请人信息、被申请人、复议请求、事实与理由、证据目录')
      const guidance = []
      if (/行政处罚/.test(cause)) guidance.push('通常向作出处罚决定机关的上一级行政机关申请复议')
      else if (/行政许可/.test(cause)) guidance.push('向许可决定机关的上一级行政机关申请复议')
      else if (/不作为/.test(cause)) guidance.push('向负有法定职责的机关的上一级行政机关申请复议，必要时保留行政诉讼通道')
      else guidance.push('依据《行政复议法》相关管辖规则选择有权复议机关')
      const reason = '依据行政复议常见实践与管辖规则作出建议与指引'
      const output = { advice, guidance, reason }
      return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
    }
  )

  server.registerTool(
    'admin_review_question_engine',
    {
      title: '行政复议信息提问与关键摘要',
      description: '围绕行政复议要素提问并提取关键信息，输出总结与理由',
      inputSchema: {
        currentSummary: z.string().optional(),
        answers: z.record(z.string(), z.string()).optional()
      },
      outputSchema: {
        questions: z.array(z.string()),
        keyPoints: z.array(z.string()),
        summary: z.string(),
        reason: z.string()
      }
    },
    async ({ currentSummary = '', answers = {} }) => {
      const remote = await callAliyun('你是行政复议问答助手。生成JSON：{"questions":[],"keyPoints":[],"summary":"","reason":""}。', JSON.stringify({ currentSummary, answers }))
      if (remote && Array.isArray(remote.questions)) {
        const output = { questions: remote.questions || [], keyPoints: remote.keyPoints || [], summary: remote.summary || '', reason: remote.reason || '' }
        return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
      }
      const questions = [
        '请提供申请人身份信息与联系方式',
        '作出具体行政行为的机关名称是什么？文书送达时间多久？',
        '请明确复议请求（撤销/变更/确认违法/责令履职等）',
        '是否已尝试行政申诉或其他救济？是否超过60日？',
        '关键证据有哪些？形式为何？有无决定书、回执、录音文字稿？'
      ]
      const keyPoints = Object.entries(answers).map(([k, v]) => `${k}: ${v}`)
      const summary = `${currentSummary}\n${keyPoints.join('\n')}`.trim()
      const reason = '依据行政复议基本要素进行信息采集与关键点归纳'
      const output = { questions, keyPoints, summary, reason }
      return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
    }
  )

  server.registerTool(
    'admin_review_materials_guide',
    {
      title: '行政复议材料清单与模板指引',
      description: '根据案由与申请人类型生成材料清单与模板要点',
      inputSchema: {
        cause: z.string(),
        applicantType: z.enum(['个人','法人','其他组织'])
      },
      outputSchema: {
        requiredMaterials: z.array(z.string()),
        templates: z.array(z.string()),
        reason: z.string()
      }
    },
    async ({ cause, applicantType }) => {
      const remote = await callAliyun('你是行政复议材料清单助手。生成JSON：{"requiredMaterials":[],"templates":[],"reason":""}。', JSON.stringify({ cause, applicantType }))
      if (remote && Array.isArray(remote.requiredMaterials)) {
        const output = { requiredMaterials: remote.requiredMaterials || [], templates: remote.templates || [], reason: remote.reason || '' }
        return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
      }
      const requiredMaterials = []
      requiredMaterials.push('行政复议申请书')
      requiredMaterials.push(applicantType === '个人' ? '居民身份证明' : '主体资格证明/营业执照复印件')
      if (/行政处罚/.test(cause)) requiredMaterials.push('行政处罚决定书复印件')
      if (/许可/.test(cause)) requiredMaterials.push('行政许可决定或不予许可决定复印件')
      if (/不作为/.test(cause)) requiredMaterials.push('履职申请及收件凭证/沟通记录')
      requiredMaterials.push('证据材料清单及复印件')
      const templates = [
        '申请书结构：标题、申请人信息、被申请人、复议请求、事实与理由、证据目录',
        '证据提交规范：录音需附文字稿，图片清晰可辨并标注来源',
        '复议请求示例：请求撤销××机关作出之××决定（文号：××）'
      ]
      const reason = '依据申请人类型与案由生成材料要点与模板指引'
      const output = { requiredMaterials, templates, reason }
      return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
    }
  )

  server.registerTool(
    'admin_review_materials_audit',
    {
      title: '行政复议材料智能预审',
      description: '审查材料完整性、要素与格式规范、关键信息一致性并输出补正建议',
      inputSchema: {
        requiredList: z.array(z.string()),
        uploadedList: z.array(z.string()),
        applicationElements: z.object({
          applicantInfo: z.boolean(),
          respondent: z.boolean(),
          request: z.boolean(),
          factsAndReasons: z.boolean(),
          evidenceCatalog: z.boolean()
        }),
        files: z.array(z.object({ name: z.string(), type: z.string(), qualityScore: z.number().optional() })).optional(),
        decisionAgencyInText: z.string().optional(),
        decisionAgencyInEvidence: z.string().optional()
      },
      outputSchema: {
        pass: z.boolean(),
        missing: z.array(z.string()),
        formatIssues: z.array(z.string()),
        consistencyIssues: z.array(z.string()),
        suggestions: z.array(z.string()),
        reason: z.string()
      }
    },
    async ({ requiredList, uploadedList, applicationElements, files = [], decisionAgencyInText, decisionAgencyInEvidence }) => {
      const remote = await callAliyun('你是行政复议材料预审助手。生成JSON：{"pass":bool,"missing":[],"formatIssues":[],"consistencyIssues":[],"suggestions":[],"reason":""}。', JSON.stringify({ requiredList, uploadedList, applicationElements, files, decisionAgencyInText, decisionAgencyInEvidence }))
      if (remote && typeof remote.pass === 'boolean') {
        const output = { pass: remote.pass, missing: remote.missing || [], formatIssues: remote.formatIssues || [], consistencyIssues: remote.consistencyIssues || [], suggestions: remote.suggestions || [], reason: remote.reason || '' }
        return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
      }
      const missing = requiredList.filter(x => !uploadedList.includes(x))
      const formatIssues = []
      const consistencyIssues = []
      const suggestions = []
      if (!applicationElements.applicantInfo) suggestions.push('补充申请人信息（姓名/主体、地址、联系方式）')
      if (!applicationElements.respondent) suggestions.push('明确被申请人名称，与决定书落款机关一致')
      if (!applicationElements.request) suggestions.push('明确复议请求，并用编号分条')
      if (!applicationElements.factsAndReasons) suggestions.push('补充事实与理由，按时间顺序陈述并引用法律依据')
      if (!applicationElements.evidenceCatalog) suggestions.push('补充证据目录及复印件清单')
      files.forEach(f => {
        if (!/^pdf|jpg|jpeg|png$/i.test(f.type)) formatIssues.push(`不支持的文件格式：${f.type}`)
        if (typeof f.qualityScore === 'number' && f.qualityScore < 0.6) formatIssues.push(`文件清晰度较低：${f.name}`)
      })
      if (decisionAgencyInText && decisionAgencyInEvidence && decisionAgencyInText !== decisionAgencyInEvidence) {
        consistencyIssues.push('申请书被申请人名称与证据文书落款机关不一致')
        suggestions.push('请核对并统一被申请人名称，以证据文书为准')
      }
      missing.forEach(m => suggestions.push(`补充材料：${m}`))
      const pass = missing.length === 0 && suggestions.length === 0 && formatIssues.length === 0 && consistencyIssues.length === 0
      const reason = pass ? '材料完整、要素齐备且规范' : '存在材料缺失/要素不全/格式或一致性问题，需补正'
      const output = { pass, missing, formatIssues, consistencyIssues, suggestions, reason }
      return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
    }
  )

  server.registerTool(
    'admin_review_pre_audit_report',
    {
      title: '行政复议申请预审意见书生成',
      description: '根据资格时效管辖与材料审查结果生成结论与后续指引',
      inputSchema: {
        inScope: z.boolean(),
        eligibilityPass: z.boolean(),
        materialsPass: z.boolean(),
        issues: z.array(z.string()).optional(),
        guidance: z.array(z.string()).optional()
      },
      outputSchema: {
        conclusion: z.string(),
        details: z.array(z.string()),
        nextActions: z.array(z.string()),
        reason: z.string()
      }
    },
    async ({ inScope, eligibilityPass, materialsPass, issues = [], guidance = [] }) => {
      const remote = await callAliyun('你是行政复议预审意见书助手。生成JSON：{"conclusion":"","details":[],"nextActions":[],"reason":""}。', JSON.stringify({ inScope, eligibilityPass, materialsPass, issues, guidance }))
      if (remote && typeof remote.conclusion === 'string') {
        const output = { conclusion: remote.conclusion || '', details: remote.details || [], nextActions: remote.nextActions || [], reason: remote.reason || '' }
        return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
      }
      let conclusion = '预审通过'
      const details = []
      const nextActions = []
      if (!inScope) { conclusion = '不予受理建议'; details.push('不属于行政复议受案范围'); nextActions.push('考虑行政诉讼或其他救济渠道') }
      else if (!eligibilityPass) { conclusion = '不予受理建议'; details.push('申请不满足时效/主体/被申请人明确要求'); nextActions.push('依据《行政复议法》补正或改向其他渠道') }
      else if (!materialsPass) { conclusion = '需补充材料'; details.push(...issues); nextActions.push('按指引补齐材料后重新提交预审') }
      if (guidance.length) nextActions.push(...guidance)
      const reason = '依据受案范围、资格时效管辖与材料审查结果形成结论与指引'
      const output = { conclusion, details, nextActions, reason }
      return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
    }
  )

  server.registerTool(
    'aliyun_judicial_model',
    {
      title: '远端司法模型调用',
      description: '调用阿里云司法模型进行专业判断（占位，待接入API）',
      inputSchema: {
        payload: z.string(),
        options: z.record(z.string(), z.any()).optional()
      },
      outputSchema: {
        ok: z.boolean(),
        reason: z.string(),
        data: z.record(z.any()).optional()
      }
    },
    async ({ payload }) => {
      const ok = false
      const reason = config.aliyun.endpoint ? '已配置endpoint，待实现具体API调用' : '未配置阿里云endpoint，需设置ALIYUN_JUDICIAL_ENDPOINT'
      const output = { ok, reason, data: { endpointConfigured: !!config.aliyun.endpoint, preview: payload.slice(0, 100) } }
      return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
    }
  )
}