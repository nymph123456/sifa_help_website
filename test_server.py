#!/usr/bin/env python3
import http.server
import socketserver
import json
import urllib.parse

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
                
                # 模拟大模型回复
                if '你好' in user_message:
                    response_text = '你好！我是行政复议助手，请告诉我您要复议的具体情况，比如被申请人、具体行政行为、您的请求等。'
                elif '被申请人' in user_message:
                    response_text = '好的，已记录被申请人信息。请继续告诉我具体行政行为的送达时间。'
                elif '送达' in user_message:
                    response_text = '收到送达时间信息。现在请明确您的复议请求（撤销/变更/确认违法/责令履职等）。'
                else:
                    response_text = '我理解您的信息。请继续补充更多细节，我会帮您整理复议材料。'
                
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
                self.send_response(500)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': False, 'error': str(e)}).encode('utf-8'))
        else:
            self.send_response(404)
            self.end_headers()

PORT = 8081
with socketserver.TCPServer(("", PORT), TestHandler) as httpd:
    print(f"Test server running at http://localhost:{PORT}")
    httpd.serve_forever()