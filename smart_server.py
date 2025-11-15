#!/usr/bin/env python3
import http.server
import socketserver
import json
import urllib.parse
import random

class TestHandler(http.server.SimpleHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
        
    def do_POST(self):
        if self.path == '/api/aliyun/chat':
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            
            try:
                data = json.loads(post_data.decode('utf-8'))
                messages = data.get('messages', [])
                user_message = messages[-1]['content'] if messages else ''
                
                print(f"收到消息: {user_message}")
                
                # 智能回复逻辑
                if '你好' in user_message or '您好' in user_message:
                    response_text = '您好！我是行政复议智能助手，很高兴为您服务。请告诉我您要复议的具体情况，比如是哪个行政机关作出的决定、您对什么决定不服、您的具体诉求等，我会帮您分析需要准备的材料和流程。'
                elif '被申请人' in user_message or '机关' in user_message:
                    response_text = '好的，已记录被申请人信息。请继续告诉我具体行政行为的相关情况，比如何时收到决定书、决定的具体内容等。'
                elif '送达' in user_message or '时间' in user_message:
                    response_text = '收到时间信息。现在请明确您的复议请求，比如是希望撤销该决定、变更决定内容，还是确认该决定违法等。'
                elif '请求' in user_message or '诉求' in user_message:
                    response_text = '了解您的诉求。请补充相关证据材料，比如是否有行政处罚决定书、是否已缴纳罚款、是否有相关证明材料等。'
                elif '证据' in user_message or '材料' in user_message:
                    response_text = '好的，证据材料很重要。请问您是否已超过复议期限（通常为60日）？是否已尝试过其他救济途径？这些信息有助于我为您制定合适的复议策略。'
                elif '？' in user_message or '什么' in user_message or '怎么' in user_message:
                    response_text = '我理解您的疑问。行政复议是公民、法人或其他组织认为行政机关的具体行政行为侵犯其合法权益时，向上一级行政机关申请重新审查的法律救济途径。请告诉我您的具体情况，我会详细为您解答。'
                elif user_message == '？' or user_message == '？？？' or user_message == '什么东西':
                    response_text = '抱歉让您感到困惑。我是专门帮助您处理行政复议的AI助手。请直接告诉我您遇到的问题，比如"我对工商局的处罚决定不服"，我会为您提供专业的指导和建议。'
                else:
                    # 通用智能回复
                    if len(user_message) < 5:
                        response_text = '我理解您的输入。请更详细地描述您的情况，比如行政机关名称、具体行政行为、您的请求等，这样我才能为您提供更准确的帮助。'
                    else:
                        response_text = f'我已了解您的情况：{user_message[:20]}... 。基于您提供的信息，建议您继续补充相关细节，我会帮您整理复议申请所需的材料和步骤。'
                
                print(f"回复: {response_text}")
                
                response = {
                    'ok': True,
                    'data': {
                        'text': response_text
                    }
                }
                
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
                self.send_header('Access-Control-Allow-Headers', 'Content-Type')
                self.end_headers()
                self.wfile.write(json.dumps(response).encode('utf-8'))
                
            except Exception as e:
                print(f"处理错误: {e}")
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': False, 'error': str(e)}).encode('utf-8'))
                
        elif self.path == '/api/aliyun/admin_review_cause_classifier':
            # 复议事由分类
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            
            try:
                data = json.loads(post_data.decode('utf-8'))
                facts = data.get('facts', '')
                
                # 模拟分类结果
                result = {
                    'ok': True,
                    'data': {
                        'cause': '不服行政处罚决定',
                        'confidence': 0.85,
                        'details': '基于您提供的事实，这是一起对行政处罚决定不服的复议案件。'
                    }
                }
                
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps(result).encode('utf-8'))
                
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': False, 'error': str(e)}).encode('utf-8'))
                
        elif self.path == '/api/aliyun/admin_review_question_engine':
            # 问题生成引擎
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            
            try:
                data = json.loads(post_data.decode('utf-8'))
                
                result = {
                    'ok': True,
                    'questions': [
                        '请提供申请人身份信息与联系方式',
                        '作出具体行政行为的机关名称是什么？文书送达时间多久？',
                        '请明确复议请求（撤销/变更/确认违法/责令履职等）',
                        '是否已尝试行政申诉或其他救济？是否超过60日？',
                        '关键证据有哪些？形式为何？有无决定书、回执、录音文字稿？'
                    ],
                    'summary': '正在收集复议申请信息',
                    'keyPoints': ['申请人信息', '被申请人信息', '复议请求', '事实依据']
                }
                
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps(result).encode('utf-8'))
                
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': False, 'error': str(e)}).encode('utf-8'))
                
        elif self.path == '/api/aliyun/admin_review_advice':
            # 复议建议
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            
            try:
                data = json.loads(post_data.decode('utf-8'))
                
                result = {
                    'ok': True,
                    'data': {
                        'advice': '根据您提供的信息，建议准备以下材料：1. 复议申请书；2. 身份证明；3. 原行政行为决定书；4. 相关证据材料；5. 送达回证等。'
                    }
                }
                
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps(result).encode('utf-8'))
                
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': False, 'error': str(e)}).encode('utf-8'))
                
        elif self.path == '/api/aliyun/admin_review_materials_guide':
            # 材料清单指导
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            
            try:
                data = json.loads(post_data.decode('utf-8'))
                
                result = {
                    'ok': True,
                    'data': {
                        'materials': [
                            '行政复议申请书（原件）',
                            '申请人身份证明材料',
                            '被申请人作出的具体行政行为文书',
                            '相关证据材料',
                            '送达回证或邮寄凭证',
                            '授权委托书（如委托代理）'
                        ]
                    }
                }
                
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps(result).encode('utf-8'))
                
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': False, 'error': str(e)}).encode('utf-8'))
                
        elif self.path == '/api/aliyun/admin_review_pre_audit':
            # 智能预审
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            
            try:
                data = json.loads(post_data.decode('utf-8'))
                
                result = {
                    'ok': True,
                    'data': {
                        'preAuditOpinion': '经初步审查，您的复议申请基本符合受理条件。建议在正式提交前补充完整相关证据材料，确保申请事项明确具体。'
                    }
                }
                
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps(result).encode('utf-8'))
                
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': False, 'error': str(e)}).encode('utf-8'))
                
        else:
            self.send_response(404)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'ok': False, 'error': 'API not found'}).encode('utf-8'))

PORT = 8082
with socketserver.TCPServer(("", PORT), TestHandler) as httpd:
    print(f"🚀 智能行政复议助手测试服务器运行在 http://localhost:{PORT}")
    print("✅ 支持智能对话和复议事由分类")
    httpd.serve_forever()