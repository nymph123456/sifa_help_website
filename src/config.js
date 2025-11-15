export default {
  aliyun: {
    endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKey: 'sk-db7b815071294817a83ef864c8f058cf'
  },
  server: {
    port: parseInt(process.env.PORT || '3000', 10)
  }
}