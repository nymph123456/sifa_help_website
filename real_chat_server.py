#!/usr/bin/env python3
import http.server
import socketserver
import json
import urllib.parse
import requests
import os
import re

class RealChatHandler(http.server.SimpleHTTPRequestHandler):
    # ... 其他方法保持不变 ...
    
    def call_aliyun_api(self, messages):
        """调用阿里云DashScope API - 优化版本"""
        try:
            api_key = os.environ.get('ALIYUN_API_KEY', '')
            api_url = "https://dashscope.aliyuncs.com/api/v1/services/aigc/text-generation/generation"
            
            if not api_key:
                return self.get_smart_fallback(messages[-1]['content'] if messages else '')
            
            # 🔥 关键修复：增强系统提示词
            enhanced_messages = self.enhance_messages(messages)
            
            request_data = {
                "model": "qwen-turbo",  # 可以尝试 qwen-plus 或 qwen-max
                "input": {
                    "messages": enhanced_messages
                },
                "parameters": {
                    "temperature": 0.3,  # 🔥 降低随机性，提高确定性
                    "top_p": 0.8,
                    "max_tokens": 2000,
                    "repetition_penalty": 1.1,  # 🔥 防止重复
                    "seed": 42  # 🔥 固定随机种子，保证输出稳定
                }
            }
            
            headers = {
                'Authorization': f'Bearer {api_key}',
                'Content-Type': 'application/json'
            }
            
            print("🔄 正在调用阿里云API...")
            print(f"📝 请求消息数: {len(enhanced_messages)}")
            
            response = requests.post(api_url, json=request_data, headers=headers, timeout=30)
            
            if response.status_code == 200:
                result = response.json()
                print(f"✅ API响应: {result}")
                
                if 'output' in result and 'choices' in result['output'] and len(result['output']['choices']) > 0:
                    response_text = result['output']['choices'][0]['message']['content']
                    print(f"💬 模型回复: {response_text}")
                    return response_text
                else:
                    print("❌ API返回格式异常")
                    return self.get_smart_fallback(messages[-1]['content'] if messages else '')
            else:
                print(f"❌ API调用失败: {response.status_code} - {response.text}")
                return self.get_smart_fallback(messages[-1]['content'] if messages else '')
                
        except Exception as e:
            print(f"❌ API调用异常: {e}")
            return self.get_smart_fallback(messages[-1]['content'] if messages else '')
    
    def enhance_messages(self, messages):
        """增强消息提示词，让模型更专业"""
        if not messages:
            return messages
            
        # 如果是第一个用户消息，添加强化的系统提示词
        if len(messages) == 1 or (len(messages) > 1 and messages[0]["role"] != "system"):
            system_prompt = {
                "role": "system",
                "content": """你是一名专业的行政复议律师，具有丰富的行政法律实务经验。请遵循以下要求：

1. **专业性**：回答要专业、准确，引用相关法律条文（如《行政复议法》、《行政诉讼法》）
2. **实用性**：提供具体可行的建议和操作步骤
3. **结构化**：回答要有条理，适当分点说明
4. **亲和力**：语气要专业但亲切，让用户感到被理解和支持
5. **针对性**：针对用户的具体问题给出精准建议

**禁止行为**：
- 不要使用"可能"、"大概"等模糊词汇
- 不要给出笼统的建议
- 不要偏离行政复议主题
- 不要重复用户的问题

请基于用户的具体情况，提供专业的法律分析和具体的操作指导。"""
            }
            return [system_prompt] + messages
        else:
            return messages
    
    def classify_review_cause(self, facts):
        """优化版的复议事由分类"""
        try:
            # 🔥 更专业的分类提示词
            classification_prompt = f"""
请作为资深行政复议律师，对以下案件事实进行专业分析：

【案件事实】
{facts}

【分析要求】
请严格按照以下结构回答：

一、复议事由分类
[明确具体的分类名称，从常见类型中选择]

二、法律依据分析
1. 适用的主要法律条文
2. 法律要件分析
3. 与本案的匹配度

三、复议可行性评估
- 优势因素：[列出2-3个有利点]
- 风险提示：[列出1-2个潜在风险]
- 成功概率：[估算并说明理由]

四、具体行动建议
1. 必备证据清单
2. 申请书重点内容
3. 时效性提醒
4. 后续程序说明

【常见分类参考】
- 行政处罚类纠纷
- 行政强制类纠纷  
- 行政许可类纠纷
- 行政不作为纠纷
- 行政征收征用纠纷
- 政府信息公开纠纷
- 其他具体行政行为纠纷

请确保分析专业、具体、可操作。
"""
            
            messages = [
                {"role": "user", "content": classification_prompt}
            ]
            
            classification_text = self.call_aliyun_api(messages)
            
            # 优化结果解析
            result = self.parse_classification_result_v2(classification_text)
            
            return result
            
        except Exception as e:
            print(f"❌ 分类分析失败: {e}")
            return {
                'cause': '待进一步分析',
                'confidence': 0.3,
                'details': '由于分析过程中出现技术问题，建议人工审核案件事实。',
                'reason': '系统分析异常',
                'advice': '请提供更详细的案件信息，或咨询专业律师。',
                'risk_factors': ['信息不完整', '需要专业判断']
            }
    
    def parse_classification_result_v2(self, text):
        """优化版的结果解析"""
        try:
            # 使用正则表达式提取结构化信息
            cause_match = re.search(r'[一二]、?\s*复议事由分类[：:]?\s*([^\n]+)', text)
            cause = cause_match.group(1).strip() if cause_match else "行政争议"
            
            # 提取法律依据
            law_section = re.search(r'二[、.]?\s*法律依据分析([\s\S]*?)三[、.]', text)
            law_analysis = law_section.group(1).strip() if law_section else text[:500]
            
            # 提取行动建议
            advice_section = re.search(r'四[、.]?\s*具体行动建议([\s\S]*?)$', text)
            advice = advice_section.group(1).strip() if advice_section else "请准备完整证据材料并及时提交复议申请。"
            
            # 置信度评估
            confidence = 0.7
            if len(text) > 200 and '法律依据' in text and '建议' in text:
                confidence = 0.85
            
            return {
                'cause': cause,
                'confidence': confidence,
                'details': law_analysis,
                'reason': f"基于《行政复议法》及相关法规分析，属于{cause}",
                'advice': advice,
                'full_analysis': text  # 保留完整分析供参考
            }
            
        except Exception as e:
            print(f"❌ 解析分类结果失败: {e}")
            return {
                'cause': '行政争议',
                'confidence': 0.5,
                'details': text,
                'reason': '专业法律分析',
                'advice': '建议结合具体案情咨询专业律师。'
            }

    # ... 其他方法保持不变 ...

# 启动服务器
PORT = 8088
with socketserver.TCPServer(("", PORT), RealChatHandler) as httpd:
    print(f"🚀 优化版大模型对话服务器运行在 http://localhost:{PORT}")
    print("✅ 增强的系统提示词")
    print("✅ 优化的API参数配置") 
    print("✅ 结构化输出解析")
    httpd.serve_forever()