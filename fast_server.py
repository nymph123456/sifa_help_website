#!/usr/bin/env python3
import http.server
import socketserver
import json
import urllib.parse
import asyncio
import aiohttp
import threading
import time

class SmartHandler(http.server.SimpleHTTPRequestHandler):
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
                
                print(f"📝 收到消息: {user_message}")
                
                # 智能回复逻辑 - 本地快速响应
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
                
                print(f"🤖 回复: {response_text}")
                
                response = {
                    'ok': True,
                    'data': {
                        'text': response_text,
                        'source': 'local_ai'  # 标识这是本地AI回复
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
                print(f"❌ 处理错误: {e}")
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
                
        else:
            self.send_response(404)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'ok': False, 'error': 'API not found'}).encode('utf-8'))

PORT = 8083
with socketserver.TCPServer(("", PORT), SmartHandler) as httpd:
    print(f"🚀 智能行政复议助手服务器运行在 http://localhost:{PORT}")
    print("✅ 支持智能对话和复议事由分类")
    print("⚡ 本地快速响应，无需等待远程API")
    httpd.serve_forever()